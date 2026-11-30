#!/usr/bin/env node
/**
 * Stages local WebAssembly, PDF worker, AAC encoder worker, and Kokoro voice
 * embeddings into public/ so Vite dev, PWA build, and Android APK run offline
 * without external CDN dependencies for runtime binaries.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const wasmOut = path.join(root, 'public', 'wasm');
const voicesOut = path.join(root, 'public', 'voices');

fs.mkdirSync(wasmOut, { recursive: true });
fs.mkdirSync(voicesOut, { recursive: true });

let copiedCount = 0;

function copyIfExists(src, dest, transform) {
  if (!fs.existsSync(src)) return false;
  if (transform) {
    const content = fs.readFileSync(src, 'utf8');
    fs.writeFileSync(dest, transform(content));
  } else {
    fs.copyFileSync(src, dest);
  }
  copiedCount++;
  return true;
}

// 1. ONNX Runtime Web WASM binaries from @huggingface/transformers
const tfDist = path.join(root, 'node_modules', '@huggingface', 'transformers', 'dist');
if (fs.existsSync(tfDist)) {
  for (const file of fs.readdirSync(tfDist)) {
    if (file.startsWith('ort-wasm') && (file.endsWith('.wasm') || file.endsWith('.mjs'))) {
      copyIfExists(path.join(tfDist, file), path.join(wasmOut, file));
    }
  }
}

// 2. PDF.js worker
const pdfWorker = path.join(root, 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs');
copyIfExists(pdfWorker, path.join(wasmOut, 'pdf.worker.min.mjs'));

// 3. Mediabunny AAC WASM worker (patched with globalThis.self fallback for Node + WebWorker)
const aacWorker = path.join(
  root,
  'node_modules',
  '@mediabunny',
  'aac-encoder',
  'dist',
  'bundles',
  'mediabunny-aac-encoder.worker.js'
);
copyIfExists(
  aacWorker,
  path.join(wasmOut, 'aac-encoder.worker.js'),
  code => `globalThis.self ??= globalThis;\n${code}`
);
copyIfExists(
  aacWorker,
  path.join(wasmOut, 'aac-encoder.worker.cjs'),
  code => `globalThis.self ??= globalThis;\n${code}`
);

// 4. Curated Kokoro voice embeddings so voices load instantaneously offline
const curatedVoices = [
  'af_heart',
  'af_bella',
  'af_nicole',
  'am_michael',
  'am_fenrir',
  'bf_emma',
  'bm_george',
  'bm_fable'
];
const kokoroVoicesDir = path.join(root, 'node_modules', 'kokoro-js', 'voices');
if (fs.existsSync(kokoroVoicesDir)) {
  for (const v of curatedVoices) {
    copyIfExists(path.join(kokoroVoicesDir, `${v}.bin`), path.join(voicesOut, `${v}.bin`));
  }
}

console.log(`[stage-assets] Staged ${copiedCount} local runtime & voice assets into public/.`);
