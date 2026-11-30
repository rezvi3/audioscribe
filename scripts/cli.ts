#!/usr/bin/env tsx
/**
 * AudioScribe Headless CLI Pipeline
 * Usage:
 *   npm run cli -- <input.pdf|input.txt> [--out ./output-dir] [--voice af_heart] [--lang auto|en|bn]
 *
 * Converts any English, বাংলা, or bilingual PDF/text file into:
 *   - <book>.m4b (AAC audiobook with chapter markers)
 *   - chapters/01-<chapter>.mp3, 02-<chapter>.mp3, ...
 */

import fs from 'node:fs';
import path from 'node:path';
import { PipelineOrchestrator } from '../src/core/pipeline';
import { BilingualNeuralTTSEngine } from '../src/core/speech/ttsEngine';
import { storage } from '../src/core/storage';
import { exportBookChapterMp3s, exportBookM4b } from '../src/core/audio/exporter';
import { LanguageMode } from '../src/core/types';

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(
      'Usage: npm run cli -- <input.pdf|input.txt> [--out <dir>] [--voice af_heart] [--lang auto|en|bn]'
    );
    process.exit(0);
  }

  const inputPath = path.resolve(args[0]);
  if (!fs.existsSync(inputPath)) {
    console.error(`[CLI] Input file not found: ${inputPath}`);
    process.exit(1);
  }

  const getFlag = (flag: string, def: string) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
  };

  const outDir = path.resolve(getFlag('--out', './.tmp/cli-output'));
  const voice = getFlag('--voice', 'af_heart');
  const lang = getFlag('--lang', 'auto') as LanguageMode;
  fs.mkdirSync(path.join(outDir, 'chapters'), { recursive: true });

  console.log(`\n[AudioScribe CLI] Processing: ${inputPath}`);
  const isPdf = inputPath.toLowerCase().endsWith('.pdf');
  const rawBytes = fs.readFileSync(inputPath);

  const tts = new BilingualNeuralTTSEngine();
  const orchestrator = new PipelineOrchestrator(tts);
  const bookId = `cli-${Date.now()}`;
  const job = orchestrator.createJob(bookId);

  orchestrator.onChunkReady((chunk, book) => {
    console.log(
      `  ✓ Synthesized chunk ${chunk.index + 1}/${book.totalChunks} [${chunk.language.toUpperCase()}] (${(
        chunk.durationMs / 1000
      ).toFixed(1)}s)`
    );
  });

  const book = await orchestrator.executeJob(job, {
    fileName: path.basename(inputPath),
    languageMode: lang,
    englishVoiceId: voice,
    pdfData: isPdf ? new Uint8Array(rawBytes) : undefined,
    rawTextInput: isPdf ? undefined : rawBytes.toString('utf8')
  });

  console.log(`\n[AudioScribe CLI] Mastering M4B audiobook with ${book.chapters.length} chapter(s)...`);
  const m4b = await exportBookM4b(book, key => storage.getAudioChunk(key));
  const m4bPath = path.join(outDir, m4b.fileName);
  fs.writeFileSync(m4bPath, m4b.bytes);
  console.log(`  ✓ Wrote M4B: ${m4bPath} (${(m4b.bytes.byteLength / 1024).toFixed(1)} KB, ${m4b.durationSec}s)`);

  const mp3s = await exportBookChapterMp3s(book, key => storage.getAudioChunk(key));
  for (const ch of mp3s) {
    const p = path.join(outDir, 'chapters', ch.fileName);
    fs.writeFileSync(p, ch.bytes);
    console.log(`  ✓ Wrote Chapter MP3: ${p} (${ch.durationSec}s)`);
  }

  console.log('\n[AudioScribe CLI] Completed successfully!\n');
}

main().catch(err => {
  console.error('[AudioScribe CLI] Fatal error:', err);
  process.exit(1);
});
