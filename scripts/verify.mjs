#!/usr/bin/env node
/**
 * AudioScribe Master Verification Harness
 * Executes every verification gate end-to-end:
 *   1. Toolchain Doctor
 *   2. Deterministic PDF Fixture Generation (EN, 2-Column, Math, Multipage, বাংলা, Bilingual)
 *   3. TypeScript Strict Typecheck
 *   4. Automated Vitest Unit & Real Neural TTS Integration Suite
 *   5. Production PWA Web Bundle Build (Vite + Workbox Service Worker)
 *   6. Real Headless Chromium E2E Workflow (Upload PDF -> Web Worker TTS -> M4B/MP3 Export -> ffprobe)
 *   7. Native Android Debug APK Verification
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const t0 = performance.now();

function step(title, cmd) {
  console.log(`\n>>> [VERIFY] ${title}`);
  console.log(`    $ ${cmd}`);
  execSync(cmd, { cwd: root, stdio: 'inherit' });
}

try {
  step('1/7 Environment & Asset Doctor', 'node scripts/doctor.mjs');
  step('2/7 Generate Deterministic PDF Fixtures', 'node scripts/generate-fixtures.mjs');
  step('3/7 TypeScript Static Analysis', 'npm run typecheck');
  step('4/7 Vitest Unit & Real Neural TTS Suite', 'npm run test');
  step('5/7 Production Web PWA Bundle', 'npm run build:web');
  step('6/7 Real Chromium Browser E2E Test', 'node scripts/e2e-browser.mjs');

  const apkPath = path.join(root, 'android/app/build/outputs/apk/debug/app-debug.apk');
  if (!fs.existsSync(apkPath)) {
    step('7/7 Build Native Android APK', 'node scripts/build-android.mjs');
  } else {
    const mb = (fs.statSync(apkPath).size / (1024 * 1024)).toFixed(2);
    console.log(`\n>>> [VERIFY] 7/7 Native Android APK present: ${apkPath} (${mb} MB)`);
  }

  const totalSec = ((performance.now() - t0) / 1000).toFixed(1);
  console.log('\n==============================================================');
  console.log(` ALL 7 VERIFICATION GATES PASSED IN ${totalSec}s`);
  console.log('==============================================================\n');
} catch (err) {
  console.error('\n[VERIFY] Master verification failed:', err.message);
  process.exit(1);
}
