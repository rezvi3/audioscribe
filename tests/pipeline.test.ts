import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PipelineOrchestrator } from '../src/core/pipeline';
import { TTSBackend, SynthesisOutput } from '../src/core/speech/ttsEngine';
import { encodeWav } from '../src/core/audio/wav';
import { storage } from '../src/core/storage';
import { ModelStatus } from '../src/core/types';

class CountingMockTTSBackend implements TTSBackend {
  public synthesizedCalls: string[] = [];

  async synthesize(
    speechText: string,
    options: { language: 'en' | 'bn'; voiceId?: string }
  ): Promise<SynthesisOutput> {
    this.synthesizedCalls.push(speechText);
    const samples = new Float32Array(12000);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = 0.2 * Math.sin((2 * Math.PI * 330 * i) / 24000);
    }
    return {
      wavBuffer: encodeWav(samples, 24000),
      samples,
      sampleRate: 24000,
      durationMs: 500,
      synthTimeMs: 5,
      rtf: 0.01,
      rmsEnergy: 0.14,
      language: options.language,
      voiceId: options.voiceId || 'af_heart'
    };
  }

  async preloadModel(): Promise<void> {}
  async getModelStatuses(): Promise<ModelStatus[]> {
    return [];
  }
}

describe('12-Stage Pipeline Orchestrator & Exact Checkpoint Resume', () => {
  const fixturesDir = path.resolve(import.meta.dirname, 'fixtures');

  beforeEach(async () => {
    await storage.clearAll();
  });

  it('executes all 12 stages and unlocks progressive playback immediately at Chunk #0', async () => {
    const backend = new CountingMockTTSBackend();
    const orchestrator = new PipelineOrchestrator(backend);
    const pdfBytes = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'normal-english.pdf')));

    const job = orchestrator.createJob('book-prog-1');
    let progressiveUnlockedOnChunkZero = false;

    orchestrator.onChunkReady((chunk, book) => {
      if (chunk.index === 0) {
        progressiveUnlockedOnChunkZero = book.isReadyForPlayback;
      }
    });

    const finished = await orchestrator.executeJob(job, {
      fileName: 'normal-english.pdf',
      pdfData: pdfBytes
    });

    expect(progressiveUnlockedOnChunkZero).toBe(true);
    expect(finished.isFullyGenerated).toBe(true);
    expect(finished.chapters.length).toBe(2);
    expect(finished.completedChunks).toBe(finished.totalChunks);
    expect(job.stages.every(s => s.status === 'completed')).toBe(true);
  });

  it('pauses mid-book and resumes from the exact unfinished chunk without re-synthesizing prior chunks', async () => {
    const backend = new CountingMockTTSBackend();
    const orchestrator = new PipelineOrchestrator(backend);
    const pdfBytes = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'multipage-book.pdf')));

    const job = orchestrator.createJob('book-resume-exact');

    // Request pause right after chunk #1 completes (so chunks 0 and 1 are saved)
    let pausedOnce = false;
    orchestrator.onChunkReady(chunk => {
      if (chunk.index === 1 && !pausedOnce) {
        pausedOnce = true;
        orchestrator.requestPause(job.id);
      }
    });

    const pausedBook = await orchestrator.executeJob(job, {
      fileName: 'multipage-book.pdf',
      pdfData: pdfBytes
    });

    const totalChunks = pausedBook.totalChunks;
    expect(totalChunks).toBeGreaterThanOrEqual(4);
    expect(pausedBook.completedChunks).toBe(2);
    expect(backend.synthesizedCalls.length).toBe(2);

    const savedJob = await storage.getJob(job.id);
    expect(savedJob?.status).toBe('paused');

    // Now resume without passing pdfBytes again — must restore from checkpoint & only synthesize remaining chunks!
    const resumedBook = await orchestrator.executeJob(savedJob!);
    expect(resumedBook.isFullyGenerated).toBe(true);
    expect(resumedBook.completedChunks).toBe(totalChunks);
    // Total calls across BOTH runs must equal totalChunks (zero duplicate work!)
    expect(backend.synthesizedCalls.length).toBe(totalChunks);
  });
});
