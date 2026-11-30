/**
 * Selective On-Device OCR Fallback Engine (Tesseract.js)
 * Invoked only on sparse/scanned pages (< 35 extracted characters), supporting
 * English ('eng') and Bengali ('ben') recognition.
 */

import { LanguageMode } from '../types';

export interface OcrPageResult {
  text: string;
  confidence: number;
}

export class SelectiveOcrEngine {
  private workerPromise: Promise<import('tesseract.js').Worker> | null = null;
  private currentLangSpec = '';

  private resolveTesseractLang(mode: LanguageMode): string {
    if (mode === 'en') return 'eng';
    if (mode === 'bn') return 'ben';
    return 'eng+ben';
  }

  async recognizeImage(
    image: Blob | Uint8Array | ArrayBuffer,
    languageMode: LanguageMode = 'auto'
  ): Promise<OcrPageResult> {
    const langSpec = this.resolveTesseractLang(languageMode);
    const Tesseract = await import('tesseract.js');

    if (!this.workerPromise || this.currentLangSpec !== langSpec) {
      if (this.workerPromise) {
        try {
          const old = await this.workerPromise;
          await old.terminate();
        } catch {
          // ignore cleanup failure
        }
      }
      this.currentLangSpec = langSpec;
      this.workerPromise = Tesseract.createWorker(langSpec);
    }

    const worker = await this.workerPromise;
    const input = image instanceof ArrayBuffer ? new Uint8Array(image) : image;
    const result = await worker.recognize(input as Blob);

    return {
      text: (result.data.text || '').trim(),
      confidence: typeof result.data.confidence === 'number' ? result.data.confidence : 0
    };
  }

  async terminate(): Promise<void> {
    if (this.workerPromise) {
      const w = await this.workerPromise;
      this.workerPromise = null;
      await w.terminate();
    }
  }
}

export const ocrEngine = new SelectiveOcrEngine();
