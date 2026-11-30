/// <reference lib="webworker" />
/**
 * Dedicated Background Web Worker for Heavy Neural TTS & M4B/MP3 Mastering
 * Keeps the main UI thread 100% responsive during multi-chapter synthesis and encoding.
 */

import { BilingualNeuralTTSEngine } from '../core/speech/ttsEngine';
import { PipelineOrchestrator } from '../core/pipeline';
import { storage } from '../core/storage';
import {
  bundleChapterMp3sAsZip,
  exportBookChapterMp3s,
  exportBookM4b
} from '../core/audio/exporter';
import { LanguageCode } from '../core/types';

declare const self: DedicatedWorkerGlobalScope;

const ttsEngine = new BilingualNeuralTTSEngine();
const orchestrator = new PipelineOrchestrator(ttsEngine);

orchestrator.onJobUpdate((job, book) => {
  self.postMessage({ type: 'JOB_UPDATE', job, book });
});

orchestrator.onChunkReady((chunk, book) => {
  self.postMessage({ type: 'CHUNK_READY', chunk, book });
});

self.addEventListener('message', async (event: MessageEvent) => {
  const msg = event.data;
  if (!msg || typeof msg.type !== 'string') return;
  const reqId: string | undefined = msg.reqId;

  try {
    switch (msg.type) {
      case 'RUN_JOB': {
        const job = await storage.getJob(msg.jobId);
        if (!job) throw new Error(`Job ${msg.jobId} not found in storage.`);
        const book = await orchestrator.executeJob(job, msg.options || {});
        self.postMessage({ type: 'RESPONSE', reqId, ok: true, payload: { book } });
        break;
      }

      case 'PAUSE_JOB': {
        orchestrator.requestPause(msg.jobId);
        self.postMessage({ type: 'RESPONSE', reqId, ok: true, payload: {} });
        break;
      }

      case 'CANCEL_JOB': {
        orchestrator.requestCancel(msg.jobId);
        self.postMessage({ type: 'RESPONSE', reqId, ok: true, payload: {} });
        break;
      }

      case 'GET_MODEL_STATUSES': {
        const statuses = await ttsEngine.getModelStatuses();
        self.postMessage({ type: 'RESPONSE', reqId, ok: true, payload: { statuses } });
        break;
      }

      case 'PRELOAD_MODEL': {
        await ttsEngine.preloadModel(msg.modelId, (progress, statusText) => {
          self.postMessage({
            type: 'MODEL_PROGRESS',
            modelId: msg.modelId,
            progress,
            statusText
          });
        });
        const statuses = await ttsEngine.getModelStatuses();
        self.postMessage({ type: 'RESPONSE', reqId, ok: true, payload: { statuses } });
        break;
      }

      case 'PREVIEW_VOICE': {
        const text: string = msg.text;
        const language: LanguageCode = msg.language;
        const voiceId: string = msg.voiceId;
        const res = await ttsEngine.synthesize(text, {
          language,
          voiceId,
          onModelProgress: (modelId, progress, statusText) => {
            self.postMessage({ type: 'MODEL_PROGRESS', modelId, progress, statusText });
          }
        });
        self.postMessage(
          {
            type: 'RESPONSE',
            reqId,
            ok: true,
            payload: { wavBuffer: res.wavBuffer, durationMs: res.durationMs, rtf: res.rtf }
          },
          [res.wavBuffer]
        );
        break;
      }

      case 'EXPORT_M4B': {
        const book = await storage.getBook(msg.bookId);
        if (!book) throw new Error('Book not found in storage.');
        const artifact = await exportBookM4b(
          book,
          key => storage.getAudioChunk(key),
          (done, total) => {
            self.postMessage({
              type: 'EXPORT_PROGRESS',
              format: 'm4b',
              progress: Math.round((done / total) * 100),
              detail: `Encoding AAC & M4B chapters (${done}/${total} chunks)`
            });
          }
        );
        const buf = artifact.bytes.buffer.slice(
          artifact.bytes.byteOffset,
          artifact.bytes.byteOffset + artifact.bytes.byteLength
        ) as ArrayBuffer;
        self.postMessage(
          {
            type: 'RESPONSE',
            reqId,
            ok: true,
            payload: {
              fileName: artifact.fileName,
              buffer: buf,
              durationSec: artifact.durationSec,
              chapterCount: artifact.chapterCount
            }
          },
          [buf]
        );
        break;
      }

      case 'EXPORT_CHAPTER_MP3S': {
        const book = await storage.getBook(msg.bookId);
        if (!book) throw new Error('Book not found in storage.');
        const chapters = await exportBookChapterMp3s(
          book,
          key => storage.getAudioChunk(key),
          (done, total) => {
            self.postMessage({
              type: 'EXPORT_PROGRESS',
              format: 'mp3',
              progress: Math.round((done / total) * 100),
              detail: `Mastering MP3 chapter ${done}/${total}`
            });
          }
        );

        if (msg.chapterIndex !== undefined && msg.chapterIndex !== null) {
          const single = chapters.find(c => c.chapterIndex === msg.chapterIndex) || chapters[0];
          const buf = single.bytes.buffer.slice(
            single.bytes.byteOffset,
            single.bytes.byteOffset + single.bytes.byteLength
          ) as ArrayBuffer;
          self.postMessage(
            {
              type: 'RESPONSE',
              reqId,
              ok: true,
              payload: {
                fileName: single.fileName,
                mimeType: 'audio/mpeg',
                buffer: buf
              }
            },
            [buf]
          );
        } else {
          const zipped = bundleChapterMp3sAsZip(book.title, chapters);
          const buf = zipped.bytes.buffer.slice(
            zipped.bytes.byteOffset,
            zipped.bytes.byteOffset + zipped.bytes.byteLength
          ) as ArrayBuffer;
          self.postMessage(
            {
              type: 'RESPONSE',
              reqId,
              ok: true,
              payload: {
                fileName: zipped.fileName,
                mimeType: 'application/zip',
                buffer: buf,
                chapterCount: chapters.length
              }
            },
            [buf]
          );
        }
        break;
      }

      default:
        throw new Error(`Unsupported worker command: ${msg.type}`);
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    if (reqId) {
      self.postMessage({ type: 'RESPONSE', reqId, ok: false, error: errorMsg });
    }
  }
});
