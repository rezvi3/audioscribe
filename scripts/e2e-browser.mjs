#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Test for the Built Production PWA (`dist/`)
 * - Serves `dist/` locally AND intercepts HuggingFace model fetches using our
 *   local `.cache/` mirror so the real browser Web Worker runs Kokoro-82M + MMS-TTS
 *   at full local disk speed with zero flaky external downloads!
 * - Tests:
 *   1. App load & UI render without console/page errors
 *   2. Uploading `bilingual-guide.pdf` in the Import Modal
 *   3. Live 12-stage Web Worker execution (Kokoro-82M EN + MMS-TTS বাংলা)
 *   4. Progressive Listening banner -> Player view
 *   5. Downloading `.m4b` audiobook AND `.zip` of per-chapter `.mp3`s
 *   6. Verifying the downloaded `.m4b` via `ffprobe` (AAC stream + 2 chapter markers!)
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const distDir = path.join(root, 'dist');
const cacheDir = path.join(root, '.cache');
const fixturesDir = path.join(root, 'tests', 'fixtures');
const tmpDownloads = path.join(root, '.tmp', 'e2e-downloads');

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.onnx': 'application/octet-stream'
};

function startStaticServer(port = 0) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': '*'
        });
        res.end();
        return;
      }

      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

      // Stream cached HuggingFace models directly over HTTP (avoids 100MB CDP Fetch.fulfillRequest limit)
      if (urlPath.startsWith('/__models/')) {
        const rel = urlPath.slice('/__models/'.length);
        const modelFile = path.join(cacheDir, rel);
        if (fs.existsSync(modelFile) && fs.statSync(modelFile).isFile()) {
          const stat = fs.statSync(modelFile);
          const ext = path.extname(modelFile);
          res.writeHead(200, {
            'Content-Type': MIME_MAP[ext] || 'application/octet-stream',
            'Content-Length': String(stat.size),
            'Access-Control-Allow-Origin': '*'
          });
          if (req.method === 'HEAD') {
            res.end();
          } else {
            fs.createReadStream(modelFile).pipe(res);
          }
          return;
        }
        res.writeHead(404, { 'Access-Control-Allow-Origin': '*' });
        res.end('Not found');
        return;
      }

      let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }
      const ext = path.extname(filePath);
      res.writeHead(200, {
        'Content-Type': MIME_MAP[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*'
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function runBrowserE2E() {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html not found. Run `npm run build:web` before `npm run test:e2e`.');
  }

  fs.mkdirSync(tmpDownloads, { recursive: true });
  const { server, url } = await startStaticServer(0);
  console.log(`\n[E2E] Serving production PWA at ${url}`);

  const chromiumBin = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
  const browser = await chromium.launch({
    executablePath: chromiumBin,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required']
  });

  try {
    const context = await browser.newContext({
      acceptDownloads: true,
      serviceWorkers: 'block'
    });

    // Redirect HuggingFace model requests to our local streaming HTTP mirror
    await context.route('https://huggingface.co/**', async route => {
      const reqUrl = new URL(route.request().url());
      const m = reqUrl.pathname.match(/^\/([^/]+\/[^/]+)\/resolve\/[^/]+\/(.+)$/);
      if (m) {
        const repoId = m[1];
        const subPath = m[2];
        const localFile = path.join(cacheDir, repoId, subPath);
        if (fs.existsSync(localFile) && fs.statSync(localFile).isFile()) {
          await route.fulfill({
            status: 302,
            headers: {
              Location: `${url}/__models/${repoId}/${subPath}`,
              'Access-Control-Allow-Origin': '*'
            }
          });
          return;
        }
        if (fs.existsSync(path.join(cacheDir, repoId))) {
          await route.fulfill({
            status: 404,
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: 'Not Found'
          });
          return;
        }
      }
      await route.continue();
    });

    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="nav-import-btn"]', { timeout: 15_000 });
    console.log('[E2E] 1/5 App shell rendered cleanly.');

    // Open Import Modal and upload bilingual-guide.pdf
    await page.click('[data-testid="nav-import-btn"]');
    const bilingualPdf = path.join(fixturesDir, 'bilingual-guide.pdf');
    await page.setInputFiles('[data-testid="pdf-file-input"]', bilingualPdf);
    await page.click('[data-testid="import-submit-btn"]');
    console.log('[E2E] 2/5 Uploaded bilingual-guide.pdf (EN + বাংলা) and started Web Worker pipeline.');

    // Wait for Progressive Ready Banner
    await page.waitForSelector('[data-testid="progressive-ready-banner"]', { timeout: 150_000 });
    console.log('[E2E] 3/5 Progressive Listening Ready banner appeared on Chunk #1!');

    // Wait for 100% completion (note: 2nd parameter of Playwright waitForFunction is `arg`, 3rd is `options`)
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="pipeline-total-progress"]');
        return el && el.textContent?.trim() === '100%';
      },
      null,
      { timeout: 180_000 }
    );
    console.log('[E2E] 4/5 Full bilingual neural synthesis reached 100% in Web Worker.');

    // Navigate to Continuous Master Player & Export
    await page.click('[data-testid="open-player-from-pipeline-btn"]');
    await page.waitForSelector('[data-testid="export-m4b-btn"]', { timeout: 10_000 });
    await page.waitForFunction(
      () => document.body.innerText.includes('Continuous Master (Zero Buffering)'),
      null,
      { timeout: 10_000 }
    );

    // Trigger M4B download and inspect with ffprobe
    const [m4bDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 60_000 }),
      page.click('[data-testid="export-m4b-btn"]')
    ]);
    const savedM4b = path.join(tmpDownloads, m4bDownload.suggestedFilename());
    await m4bDownload.saveAs(savedM4b);

    const probeJson = JSON.parse(
      execFileSync(
        'ffprobe',
        ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_chapters', '-show_streams', savedM4b],
        { encoding: 'utf8' }
      )
    );

    if (probeJson.streams?.[0]?.codec_name !== 'aac') {
      throw new Error(`Expected AAC stream in M4B, got ${probeJson.streams?.[0]?.codec_name}`);
    }
    if ((probeJson.chapters?.length || 0) < 2) {
      throw new Error(`Expected >= 2 chapters in M4B, got ${probeJson.chapters?.length}`);
    }

    // Trigger MP3 ZIP download
    const [zipDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 60_000 }),
      page.click('[data-testid="export-mp3-zip-btn"]')
    ]);
    const savedZip = path.join(tmpDownloads, zipDownload.suggestedFilename());
    await zipDownload.saveAs(savedZip);
    const zipSize = fs.statSync(savedZip).size;
    if (zipSize < 2000) {
      throw new Error(`Downloaded MP3 ZIP unexpectedly small: ${zipSize} bytes`);
    }

    if (pageErrors.length > 0) {
      throw new Error(`Uncaught browser page errors: ${pageErrors.join('; ')}`);
    }

    console.log(
      `[E2E] 5/5 Verified browser-exported M4B (${probeJson.chapters.length} chapters, brand=${probeJson.format.tags.major_brand.trim()}) & MP3 ZIP (${(
        zipSize / 1024
      ).toFixed(1)} KB)!`
    );
    console.log('\n[E2E] SUCCESS — Real Browser PWA + Web Worker + Neural TTS + M4B/MP3 verified!\n');
  } finally {
    await browser.close();
    server.close();
  }
}

runBrowserE2E().catch(err => {
  console.error('\n[E2E] FAILED:', err);
  process.exit(1);
});
