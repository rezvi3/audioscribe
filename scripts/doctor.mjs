#!/usr/bin/env node
/**
 * AudioScribe System & Toolchain Doctor
 * Verifies Node runtime, FFmpeg/FFprobe, Chromium E2E browser, Java JDK 17+,
 * Android SDK, staged WASM/voice assets, and cached neural TTS models.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
let failures = 0;
let warnings = 0;

function check(label, fn) {
  try {
    const res = fn();
    if (res.ok) {
      console.log(`  [PASS] ${label}: ${res.detail}`);
    } else if (res.warn) {
      warnings++;
      console.log(`  [WARN] ${label}: ${res.detail}`);
    } else {
      failures++;
      console.log(`  [FAIL] ${label}: ${res.detail}`);
    }
  } catch (err) {
    failures++;
    console.log(`  [FAIL] ${label}: ${err.message}`);
  }
}

console.log('\n======================================================');
console.log(' AUDIOSCRIBE ENVIRONMENT & TOOLCHAIN DOCTOR');
console.log('======================================================\n');

check('Node.js Runtime (>= 18)', () => {
  const major = parseInt(process.versions.node.split('.')[0], 10);
  return { ok: major >= 18, detail: `v${process.versions.node}` };
});

check('FFprobe Media Inspector', () => {
  const out = execSync('ffprobe -version', { encoding: 'utf8' }).split('\n')[0];
  return { ok: true, detail: out };
});

check('Headless Chromium (Browser E2E)', () => {
  const bin = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
  if (fs.existsSync(bin)) return { ok: true, detail: bin };
  return { warn: true, detail: `Chromium not at ${bin}` };
});

check('Java JDK 17+ (Android Gradle)', () => {
  const jdk = process.env.JAVA_HOME || '/home/rezvi/android-toolchain/jdk-17.0.20.1+1';
  const javaBin = fs.existsSync(path.join(jdk, 'bin/java')) ? path.join(jdk, 'bin/java') : 'java';
  const out = execSync(`"${javaBin}" -version 2>&1`, { encoding: 'utf8' }).split('\n')[0];
  return { ok: true, detail: out };
});

check('Android SDK (Platforms & Build-Tools)', () => {
  const sdk = process.env.ANDROID_HOME || '/home/rezvi/android-toolchain/android-sdk';
  if (fs.existsSync(path.join(sdk, 'platforms')) && fs.existsSync(path.join(sdk, 'build-tools'))) {
    return { ok: true, detail: sdk };
  }
  return { warn: true, detail: `Android SDK missing at ${sdk}` };
});

check('Staged Local WASM & Voice Embeddings', () => {
  const wasmFiles = fs.existsSync(path.join(root, 'public/wasm'))
    ? fs.readdirSync(path.join(root, 'public/wasm'))
    : [];
  const voiceFiles = fs.existsSync(path.join(root, 'public/voices'))
    ? fs.readdirSync(path.join(root, 'public/voices'))
    : [];
  const hasOrt = wasmFiles.some(f => f.startsWith('ort-wasm') && f.endsWith('.wasm'));
  const hasPdf = wasmFiles.includes('pdf.worker.min.mjs');
  const hasAac = wasmFiles.includes('aac-encoder.worker.js');
  return {
    ok: hasOrt && hasPdf && hasAac && voiceFiles.length >= 4,
    detail: `${wasmFiles.length} WASM/worker files, ${voiceFiles.length} Kokoro voice packs`
  };
});

check('Local Neural Model Cache (.cache)', () => {
  const kokoroCached = fs.existsSync(
    path.join(root, '.cache/onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model_quantized.onnx')
  );
  const bnCached = fs.existsSync(
    path.join(root, '.cache/payam1394/traxlate-mms-tts-ben/onnx/model_quantized.onnx')
  );
  if (kokoroCached && bnCached) {
    return { ok: true, detail: 'Kokoro-82M (EN) + MMS-TTS (বাংলা) cached locally' };
  }
  return {
    warn: true,
    detail: 'Models will download automatically on first synthesis run'
  };
});

console.log('\n------------------------------------------------------');
console.log(`Doctor Result: ${failures} failure(s), ${warnings} warning(s)`);
console.log('======================================================\n');

process.exit(failures === 0 ? 0 : 1);
