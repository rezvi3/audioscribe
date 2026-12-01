/**
 * Real Bilingual On-Device Neural TTS Engine
 * - English ('en'): Kokoro-82M v1.0 ONNX (`kokoro-js`, q8, 24 kHz)
 * - Bengali ('bn'): Meta MMS-TTS Bengali VITS ONNX (`@huggingface/transformers`, q8, 16 kHz -> resampled 24 kHz)
 *
 * Works identically inside a Browser Web Worker (WASM + CacheStorage), Capacitor Android WebView,
 * and Node.js CLI / Vitest harness (WASM + `.cache/` directory).
 */

import { LanguageCode, ModelStatus } from '../types';
import {
  UNIFIED_SAMPLE_RATE,
  calculateRms,
  encodeWav,
  polishSpeechSamples,
  resampleLinearOrCubic
} from '../audio/wav';
import { MODEL_CATALOG, getVoiceById } from './catalog';

export interface SynthesisOutput {
  wavBuffer: ArrayBuffer;
  samples: Float32Array;
  sampleRate: number;
  durationMs: number;
  synthTimeMs: number;
  rtf: number;
  rmsEnergy: number;
  language: LanguageCode;
  voiceId: string;
}

export interface TTSBackend {
  synthesize(
    speechText: string,
    options: {
      language: LanguageCode;
      voiceId?: string;
      speed?: number;
      onModelProgress?: (modelId: string, progress: number, statusText: string) => void;
    }
  ): Promise<SynthesisOutput>;

  preloadModel(
    modelId: string,
    onProgress?: (progress: number, statusText: string) => void
  ): Promise<void>;

  getModelStatuses(): Promise<ModelStatus[]>;
}

const isNodeRuntime =
  typeof process !== 'undefined' &&
  !!process.versions?.node &&
  typeof window === 'undefined' &&
  typeof self === 'undefined';

export class BilingualNeuralTTSEngine implements TTSBackend {
  private kokoroInstance: import('kokoro-js').KokoroTTS | null = null;
  private kokoroLoading: Promise<import('kokoro-js').KokoroTTS> | null = null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private bengaliPipeline: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private bengaliLoading: Promise<any> | null = null;

  private envConfigured = false;
  private progressState = new Map<string, ModelStatus>();

  constructor() {
    for (const m of MODEL_CATALOG) {
      this.progressState.set(m.id, {
        modelId: m.id,
        state: 'not_downloaded',
        progress: 0,
        loadedInMemory: false
      });
    }
  }

  private async configureRuntimeEnv(): Promise<void> {
    if (this.envConfigured) return;
    const { env: tfEnv } = await import('@huggingface/transformers');
    const { env: kokoroEnv } = await import('kokoro-js');

    if (typeof process !== 'undefined' && process.versions?.node && typeof caches === 'undefined') {
      const pathMod = await import('node:path');
      tfEnv.cacheDir = pathMod.resolve(process.cwd(), '.cache');
      tfEnv.allowLocalModels = true;
    } else {
      // Browser / WebWorker / Android WebView: point ONNX Runtime WASM to self-hosted <base>/wasm/
      const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
      const wasmDir = `${baseUrl}wasm/`;
      if (tfEnv.backends?.onnx?.wasm) {
        tfEnv.backends.onnx.wasm.wasmPaths = wasmDir;
        // Single-threaded SIMD avoids needing Cross-Origin-Isolated SharedArrayBuffer headers on static hosts/WebViews
        if (typeof SharedArrayBuffer === 'undefined') {
          tfEnv.backends.onnx.wasm.numThreads = 1;
        }
      }
      kokoroEnv.wasmPaths = wasmDir;
      await this.seedLocalKokoroVoicesIntoCache(baseUrl);
    }

    this.envConfigured = true;
  }

  /**
   * Pre-populates `kokoro-voices` CacheStorage from bundled `<base>/voices/*.bin` assets
   * so Kokoro voice embeddings resolve instantaneously with zero network traffic.
   */
  private async seedLocalKokoroVoicesIntoCache(baseUrl = '/'): Promise<void> {
    if (typeof caches === 'undefined' || typeof fetch === 'undefined') return;
    try {
      const cache = await caches.open('kokoro-voices');
      const voices = [
        'af_heart',
        'af_bella',
        'af_nicole',
        'am_michael',
        'am_fenrir',
        'bf_emma',
        'bm_george',
        'bm_fable'
      ];
      await Promise.all(
        voices.map(async v => {
          const hfUrl = `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/${v}.bin`;
          const existing = await cache.match(hfUrl);
          if (existing) return;
          const localResp = await fetch(`${baseUrl}voices/${v}.bin`).catch(() => null);
          if (localResp && localResp.ok) {
            const buf = await localResp.arrayBuffer();
            if (buf.byteLength > 1024) {
              await cache.put(
                hfUrl,
                new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } })
              );
            }
          }
        })
      );
    } catch {
      // Non-fatal if CacheStorage is restricted
    }
  }

  private makeProgressTracker(
    modelId: string,
    cb?: (progress: number, statusText: string) => void
  ) {
    const fileTotals = new Map<string, { loaded: number; total: number }>();
    let lastEmit = 0;
    let lastPct = -1;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (info: any) => {
      if (!info) return;
      if (info.status === 'progress' && info.file) {
        fileTotals.set(info.file, {
          loaded: Number(info.loaded || 0),
          total: Number(info.total || 1)
        });
        let loadedSum = 0;
        let totalSum = 0;
        for (const item of fileTotals.values()) {
          loadedSum += item.loaded;
          totalSum += item.total;
        }
        const pct = totalSum > 0 ? Math.min(99, Math.round((loadedSum / totalSum) * 100)) : Math.round(info.progress || 0);
        const now = performance.now();
        if (pct === lastPct || (now - lastEmit < 250 && pct < 99)) {
          return;
        }
        lastEmit = now;
        lastPct = pct;
        const mbDone = (loadedSum / (1024 * 1024)).toFixed(0);
        const mbTotal = (totalSum / (1024 * 1024)).toFixed(0);
        const text = totalSum > 1_000_000 ? `${mbDone} / ${mbTotal} MB` : `${pct}%`;
        this.progressState.set(modelId, {
          modelId,
          state: 'downloading',
          progress: pct,
          loadedInMemory: false,
          statusText: text
        });
        cb?.(pct, text);
      } else if (info.status === 'initiate' && info.file) {
        const now = performance.now();
        if (now - lastEmit < 250) return;
        lastEmit = now;
        cb?.(this.progressState.get(modelId)?.progress || 2, 'Connecting...');
      }
    };
  }

  private get runtimeDevice(): 'cpu' | 'wasm' {
    const isPureNode =
      typeof process !== 'undefined' &&
      !!process.versions?.node &&
      typeof caches === 'undefined';
    return isPureNode ? 'cpu' : 'wasm';
  }

  private async ensureKokoro(
    onProgress?: (progress: number, statusText: string) => void
  ): Promise<import('kokoro-js').KokoroTTS> {
    if (this.kokoroInstance) return this.kokoroInstance;
    if (this.kokoroLoading) return this.kokoroLoading;

    const modelId = 'kokoro-82m-en-q8';
    this.kokoroLoading = (async () => {
      await this.configureRuntimeEnv();
      const { KokoroTTS } = await import('kokoro-js');
      const instance = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
        dtype: 'q8',
        device: this.runtimeDevice,
        progress_callback: this.makeProgressTracker(modelId, onProgress)
      });
      this.kokoroInstance = instance;
      this.progressState.set(modelId, {
        modelId,
        state: 'ready',
        progress: 100,
        loadedInMemory: true,
        statusText: 'Ready in memory'
      });
      onProgress?.(100, 'Kokoro-82M Ready');
      return instance;
    })();

    try {
      return await this.kokoroLoading;
    } catch (err: unknown) {
      this.kokoroLoading = null;
      const msg = err instanceof Error ? err.message : String(err);
      this.progressState.set(modelId, {
        modelId,
        state: 'error',
        progress: 0,
        loadedInMemory: false,
        error: msg
      });
      throw err;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async ensureBengali(
    onProgress?: (progress: number, statusText: string) => void
  ) {
    if (this.bengaliPipeline) return this.bengaliPipeline;
    if (this.bengaliLoading) return this.bengaliLoading;

    const modelId = 'mms-tts-ben-q8';
    this.bengaliLoading = (async () => {
      await this.configureRuntimeEnv();
      const { pipeline } = await import('@huggingface/transformers');
      const pipe = await pipeline('text-to-speech', 'payam1394/traxlate-mms-tts-ben', {
        dtype: 'q8',
        device: this.runtimeDevice,
        progress_callback: this.makeProgressTracker(modelId, onProgress)
      });
      this.bengaliPipeline = pipe;
      this.progressState.set(modelId, {
        modelId,
        state: 'ready',
        progress: 100,
        loadedInMemory: true,
        statusText: 'Ready in memory'
      });
      onProgress?.(100, 'MMS-TTS Bengali Ready');
      return pipe;
    })();

    try {
      return await this.bengaliLoading;
    } catch (err: unknown) {
      this.bengaliLoading = null;
      const msg = err instanceof Error ? err.message : String(err);
      this.progressState.set(modelId, {
        modelId,
        state: 'error',
        progress: 0,
        loadedInMemory: false,
        error: msg
      });
      throw err;
    }
  }

  async preloadModel(
    modelId: string,
    onProgress?: (progress: number, statusText: string) => void
  ): Promise<void> {
    if (modelId === 'kokoro-82m-en-q8') {
      await this.ensureKokoro(onProgress);
    } else if (modelId === 'mms-tts-ben-q8') {
      await this.ensureBengali(onProgress);
    } else {
      throw new Error(`Unknown model ID: ${modelId}`);
    }
  }

  async getModelStatuses(): Promise<ModelStatus[]> {
    // Inspect disk/CacheStorage if not yet loaded into memory
    for (const model of MODEL_CATALOG) {
      const current = this.progressState.get(model.id)!;
      if (current.state === 'not_downloaded') {
        const cached = await this.isModelCached(model.repoId);
        if (cached) {
          this.progressState.set(model.id, {
            modelId: model.id,
            state: 'ready',
            progress: 100,
            loadedInMemory: false,
            statusText: 'Cached offline'
          });
        }
      }
    }
    return MODEL_CATALOG.map(m => this.progressState.get(m.id)!);
  }

  private async isModelCached(repoId: string): Promise<boolean> {
    if (typeof process !== 'undefined' && process.versions?.node && typeof caches === 'undefined') {
      try {
        const fsMod = await import('node:fs');
        const pathMod = await import('node:path');
        const onnxPath = pathMod.resolve(process.cwd(), '.cache', repoId, 'onnx', 'model_quantized.onnx');
        return fsMod.existsSync(onnxPath);
      } catch {
        return false;
      }
    }
    if (typeof caches !== 'undefined') {
      try {
        for (const cacheName of ['transformers-cache', 'audioscribe-hf-models-v1']) {
          const c = await caches.open(cacheName);
          const keys = await c.keys();
          if (keys.some(req => req.url.includes(repoId) && req.url.includes('.onnx'))) {
            return true;
          }
        }
      } catch {
        return false;
      }
    }
    return false;
  }

  async synthesize(
    speechText: string,
    options: {
      language: LanguageCode;
      voiceId?: string;
      speed?: number;
      onModelProgress?: (modelId: string, progress: number, statusText: string) => void;
    }
  ): Promise<SynthesisOutput> {
    const cleanText = speechText.trim();
    if (!cleanText) {
      throw new Error('Cannot synthesize empty speech text.');
    }

    const t0 = performance.now();
    const speed = options.speed ?? 1.0;

    if (options.language === 'bn') {
      const modelId = 'mms-tts-ben-q8';
      const pipe = await this.ensureBengali((pct, msg) =>
        options.onModelProgress?.(modelId, pct, msg)
      );

      // MMS-TTS Bengali VITS expects Bengali script characters + spaces/punctuation in its vocabulary.
      // Strip any stray unsupported symbols while keeping বাংলা letters, matras, spaces, commas, periods, hyphens.
      const sanitizedBn = cleanText
        .normalize('NFC')
        .replace(/[^\u0980-\u09FF0-9\s.,'\-—]/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();

      if (!/[\u0980-\u09FF]/.test(sanitizedBn)) {
        // Fallback if a chunk tagged 'bn' only had Latin tokens after normalization
        return this.synthesize(cleanText, { ...options, language: 'en', voiceId: 'af_heart' });
      }

      const out = await pipe(sanitizedBn);
      const rawAudio: Float32Array =
        out.audio instanceof Float32Array ? out.audio : new Float32Array(out.audio);
      const srcRate: number = Number(out.sampling_rate) || 16000;

      const resampled24k = resampleLinearOrCubic(rawAudio, srcRate, UNIFIED_SAMPLE_RATE);
      const polished = polishSpeechSamples(resampled24k, UNIFIED_SAMPLE_RATE, 180);
      const wavBuffer = encodeWav(polished, UNIFIED_SAMPLE_RATE);
      const synthTimeMs = Math.round(performance.now() - t0);
      const durationMs = Math.round((polished.length / UNIFIED_SAMPLE_RATE) * 1000);

      return {
        wavBuffer,
        samples: polished,
        sampleRate: UNIFIED_SAMPLE_RATE,
        durationMs,
        synthTimeMs,
        rtf: Number((synthTimeMs / Math.max(1, durationMs)).toFixed(3)),
        rmsEnergy: Number(calculateRms(polished).toFixed(4)),
        language: 'bn',
        voiceId: 'bn_mms'
      };
    }

    // English synthesis via Kokoro-82M
    const modelId = 'kokoro-82m-en-q8';
    const kokoro = await this.ensureKokoro((pct, msg) =>
      options.onModelProgress?.(modelId, pct, msg)
    );

    const requestedVoice = getVoiceById(options.voiceId || 'af_heart');
    const kokoroVoice = (requestedVoice.language === 'en' ? requestedVoice.id : 'af_heart') as Parameters<
      typeof kokoro.generate
    >[1] extends { voice?: infer V } | undefined
      ? V
      : never;

    const generated = await kokoro.generate(cleanText, {
      voice: kokoroVoice,
      speed
    });

    const rawAudio: Float32Array =
      generated.audio instanceof Float32Array
        ? generated.audio
        : new Float32Array(generated.audio);
    const srcRate = Number(generated.sampling_rate) || UNIFIED_SAMPLE_RATE;
    const unified = resampleLinearOrCubic(rawAudio, srcRate, UNIFIED_SAMPLE_RATE);
    const polished = polishSpeechSamples(unified, UNIFIED_SAMPLE_RATE, 180);
    const wavBuffer = encodeWav(polished, UNIFIED_SAMPLE_RATE);
    const synthTimeMs = Math.round(performance.now() - t0);
    const durationMs = Math.round((polished.length / UNIFIED_SAMPLE_RATE) * 1000);

    return {
      wavBuffer,
      samples: polished,
      sampleRate: UNIFIED_SAMPLE_RATE,
      durationMs,
      synthTimeMs,
      rtf: Number((synthTimeMs / Math.max(1, durationMs)).toFixed(3)),
      rmsEnergy: Number(calculateRms(polished).toFixed(4)),
      language: 'en',
      voiceId: requestedVoice.language === 'en' ? requestedVoice.id : 'af_heart'
    };
  }
}

export const defaultNeuralTTSEngine = new BilingualNeuralTTSEngine();
void isNodeRuntime;
