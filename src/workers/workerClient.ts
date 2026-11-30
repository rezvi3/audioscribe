/**
 * Main-Thread Typed RPC Client for the AudioScribe Background Worker
 */

import { Book, LanguageCode, ModelStatus, PipelineJob, SpeechChunk } from '../core/types';
import { PipelineInputOptions } from '../core/pipeline';

type PendingRequest = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  resolve: (val: any) => void;
  reject: (err: Error) => void;
};

class PipelineWorkerClient {
  private worker: Worker | null = null;
  private reqCounter = 0;
  private pending = new Map<string, PendingRequest>();

  private jobListeners = new Set<(job: PipelineJob, book?: Book) => void>();
  private chunkListeners = new Set<(chunk: SpeechChunk, book: Book) => void>();
  private modelProgressListeners = new Set<
    (modelId: string, progress: number, statusText: string) => void
  >();
  private exportProgressListeners = new Set<
    (format: 'm4b' | 'mp3', progress: number, detail: string) => void
  >();

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./pipeline.worker.ts', import.meta.url), {
        type: 'module'
      });

      this.worker.addEventListener('message', (ev: MessageEvent) => {
        const msg = ev.data;
        if (!msg) return;

        if (msg.type === 'RESPONSE' && msg.reqId) {
          const entry = this.pending.get(msg.reqId);
          if (entry) {
            this.pending.delete(msg.reqId);
            if (msg.ok) entry.resolve(msg.payload);
            else entry.reject(new Error(msg.error || 'Worker request failed'));
          }
          return;
        }

        if (msg.type === 'JOB_UPDATE') {
          for (const cb of this.jobListeners) cb(msg.job, msg.book);
        } else if (msg.type === 'CHUNK_READY') {
          for (const cb of this.chunkListeners) cb(msg.chunk, msg.book);
        } else if (msg.type === 'MODEL_PROGRESS') {
          for (const cb of this.modelProgressListeners) {
            cb(msg.modelId, msg.progress, msg.statusText);
          }
        } else if (msg.type === 'EXPORT_PROGRESS') {
          for (const cb of this.exportProgressListeners) {
            cb(msg.format, msg.progress, msg.detail);
          }
        }
      });

      this.worker.addEventListener('error', err => {
        console.error('[WorkerClient] Uncaught worker error:', err);
      });
    }
    return this.worker;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private call<T = any>(type: string, params: Record<string, unknown> = {}): Promise<T> {
    const worker = this.ensureWorker();
    const reqId = `req-${++this.reqCounter}-${Date.now()}`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(reqId, { resolve, reject });
      worker.postMessage({ ...params, type, reqId });
    });
  }

  onJobUpdate(cb: (job: PipelineJob, book?: Book) => void): () => void {
    this.jobListeners.add(cb);
    return () => this.jobListeners.delete(cb);
  }

  onChunkReady(cb: (chunk: SpeechChunk, book: Book) => void): () => void {
    this.chunkListeners.add(cb);
    return () => this.chunkListeners.delete(cb);
  }

  onModelProgress(cb: (modelId: string, progress: number, statusText: string) => void): () => void {
    this.modelProgressListeners.add(cb);
    return () => this.modelProgressListeners.delete(cb);
  }

  onExportProgress(
    cb: (format: 'm4b' | 'mp3', progress: number, detail: string) => void
  ): () => void {
    this.exportProgressListeners.add(cb);
    return () => this.exportProgressListeners.delete(cb);
  }

  async runJob(jobId: string, options: PipelineInputOptions = {}): Promise<Book> {
    const res = await this.call<{ book: Book }>('RUN_JOB', { jobId, options });
    return res.book;
  }

  async pauseJob(jobId: string): Promise<void> {
    await this.call('PAUSE_JOB', { jobId });
  }

  async cancelJob(jobId: string): Promise<void> {
    await this.call('CANCEL_JOB', { jobId });
  }

  async getModelStatuses(): Promise<ModelStatus[]> {
    const res = await this.call<{ statuses: ModelStatus[] }>('GET_MODEL_STATUSES');
    return res.statuses;
  }

  async preloadModel(modelId: string): Promise<ModelStatus[]> {
    const res = await this.call<{ statuses: ModelStatus[] }>('PRELOAD_MODEL', { modelId });
    return res.statuses;
  }

  async previewVoice(
    text: string,
    language: LanguageCode,
    voiceId: string
  ): Promise<{ wavBuffer: ArrayBuffer; durationMs: number; rtf: number }> {
    return await this.call('PREVIEW_VOICE', { text, language, voiceId });
  }

  async exportM4b(bookId: string): Promise<{
    fileName: string;
    buffer: ArrayBuffer;
    durationSec: number;
    chapterCount: number;
  }> {
    return await this.call('EXPORT_M4B', { bookId });
  }

  async exportChapterMp3s(
    bookId: string,
    chapterIndex?: number
  ): Promise<{
    fileName: string;
    mimeType: string;
    buffer: ArrayBuffer;
    chapterCount?: number;
  }> {
    return await this.call('EXPORT_CHAPTER_MP3S', { bookId, chapterIndex });
  }
}

export const workerClient = new PipelineWorkerClient();
