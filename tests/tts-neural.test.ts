import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BilingualNeuralTTSEngine } from '../src/core/speech/ttsEngine';
import { decodeWav } from '../src/core/audio/wav';
import { PipelineOrchestrator } from '../src/core/pipeline';
import { storage } from '../src/core/storage';
import { exportBookM4b } from '../src/core/audio/exporter';

describe('Real Neural TTS Synthesis (Kokoro-82M English + Meta MMS-TTS বাংলা)', () => {
  const engine = new BilingualNeuralTTSEngine();
  const fixturesDir = path.resolve(import.meta.dirname, 'fixtures');

  it('synthesizes real English neural speech via Kokoro-82M with genuine acoustic energy', async () => {
    const res = await engine.synthesize(
      'Stationary action governs classical and quantum dynamics.',
      { language: 'en', voiceId: 'af_heart' }
    );

    expect(res.sampleRate).toBe(24000);
    expect(res.durationMs).toBeGreaterThan(1500);
    expect(res.rmsEnergy).toBeGreaterThan(0.02);

    const decoded = decodeWav(res.wavBuffer);
    expect(decoded.sampleRate).toBe(24000);
    expect(decoded.samples.length).toBeGreaterThan(24000);
  });

  it('synthesizes real বাংলা neural speech via Meta MMS-TTS resampled to unified 24 kHz', async () => {
    const res = await engine.synthesize(
      'পদার্থবিজ্ঞানে শক্তির সংরক্ষণশীলতা একটি মৌলিক সূত্র.',
      { language: 'bn', voiceId: 'bn_mms' }
    );

    expect(res.sampleRate).toBe(24000);
    expect(res.durationMs).toBeGreaterThan(1500);
    expect(res.rmsEnergy).toBeGreaterThan(0.02);

    const decoded = decodeWav(res.wavBuffer);
    expect(decoded.sampleRate).toBe(24000);
    expect(decoded.samples.length).toBeGreaterThan(24000);
  });

  it('converts bilingual-guide.pdf end-to-end into a multi-chapter M4B audiobook', async () => {
    await storage.clearAll();
    const pdfBytes = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'bilingual-guide.pdf')));
    const orchestrator = new PipelineOrchestrator(engine);
    const job = orchestrator.createJob('bilingual-e2e-book');

    const book = await orchestrator.executeJob(job, {
      fileName: 'bilingual-guide.pdf',
      pdfData: pdfBytes,
      languageMode: 'auto'
    });

    expect(book.isFullyGenerated).toBe(true);
    expect(book.detectedLanguages).toContain('en');
    expect(book.detectedLanguages).toContain('bn');
    expect(book.chapters.length).toBe(2);

    const m4b = await exportBookM4b(book, k => storage.getAudioChunk(k));
    expect(m4b.chapterCount).toBe(2);
    expect(m4b.bytes.byteLength).toBeGreaterThan(15_000);
  });
});
