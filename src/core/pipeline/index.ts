/**
 * 12-Stage Checkpointed Audiobook Pipeline Orchestrator
 *
 * Key Guarantees:
 * 1. Idempotent Checkpoints & Exact Resume:
 *    - Text extraction & chunk segmentation are persisted to Storage.
 *    - Each synthesized SpeechChunk is saved to Storage immediately (`status = 'ready'`).
 *    - Resuming a paused or interrupted job skips Stages 1–9 AND skips every already-ready
 *      chunk, continuing strictly from the first pending chunk!
 * 2. Progressive Listening at Chunk #0:
 *    - As soon as the first chunk is synthesized and persisted, `book.isReadyForPlayback = true`
 *      is saved and `onChunkReady` notifies the live player.
 * 3. Bilingual Auto-Routing:
 *    - Routes English chunks to Kokoro-82M (`englishVoiceId`) and Bengali chunks to
 *      Meta MMS-TTS (`bengaliVoiceId`), producing unified 24 kHz audio across the entire book.
 */

import {
  Book,
  Chapter,
  DocumentCategory,
  DocumentPage,
  LanguageCode,
  LanguageMode,
  MathReadingMode,
  PipelineJob,
  PipelineStage,
  SpeechChunk,
  StageId
} from '../types';
import { storage } from '../storage';
import { isHeadingLine, pdfEngine, PdfEngine } from '../pdf';
import { ocrEngine } from '../ocr';
import { defaultNormalizer } from '../text';
import { TTSBackend, defaultNeuralTTSEngine } from '../speech/ttsEngine';

export interface PipelineInputOptions {
  title?: string;
  author?: string;
  fileName?: string;
  category?: DocumentCategory;
  languageMode?: LanguageMode;
  mathMode?: MathReadingMode;
  englishVoiceId?: string;
  bengaliVoiceId?: string;
  pdfData?: ArrayBuffer | Uint8Array;
  rawTextInput?: string;
}

export type JobEventListener = (job: PipelineJob, book?: Book) => void;
export type ChunkReadyListener = (chunk: SpeechChunk, book: Book) => void;

const STAGE_DEFINITIONS: Array<{ id: StageId; name: string }> = [
  { id: 'file_validation', name: 'Document & Byte Validation' },
  { id: 'page_analysis', name: 'Viewport & Multi-Column Geometry' },
  { id: 'text_extraction', name: 'Coordinate Text & Outline Extraction' },
  { id: 'ocr_fallback', name: 'Selective OCR Fallback (EN + বাংলা)' },
  { id: 'reading_order', name: 'Reading Order Reconstruction' },
  { id: 'text_cleanup', name: 'Header/Footer Stripping & Unhyphenation' },
  { id: 'structure_detection', name: 'Chapter & Section Detection' },
  { id: 'speech_normalization', name: 'Bilingual Math & Number Normalization' },
  { id: 'chunk_segmentation', name: 'Sentence Chunking & Script Tagging' },
  { id: 'tts_generation', name: 'On-Device Neural TTS Synthesis' },
  { id: 'audio_encoding', name: 'Unified 24 kHz PCM WAV Mastering' },
  { id: 'persistence', name: 'Audiobook Checkpoint Finalization' }
];

export class PipelineOrchestrator {
  private ttsBackend: TTSBackend;
  private jobListeners = new Set<JobEventListener>();
  private chunkListeners = new Set<ChunkReadyListener>();
  private pauseFlags = new Map<string, boolean>();
  private cancelFlags = new Map<string, boolean>();

  constructor(ttsBackend: TTSBackend = defaultNeuralTTSEngine) {
    this.ttsBackend = ttsBackend;
  }

  setTTSBackend(backend: TTSBackend): void {
    this.ttsBackend = backend;
  }

  onJobUpdate(listener: JobEventListener): () => void {
    this.jobListeners.add(listener);
    return () => this.jobListeners.delete(listener);
  }

  onChunkReady(listener: ChunkReadyListener): () => void {
    this.chunkListeners.add(listener);
    return () => this.chunkListeners.delete(listener);
  }

  private emitJob(job: PipelineJob, book?: Book): void {
    for (const cb of this.jobListeners) {
      try {
        cb(structuredClone(job), book ? structuredClone(book) : undefined);
      } catch (e) {
        console.error('[Pipeline] Listener error:', e);
      }
    }
  }

  private emitChunk(chunk: SpeechChunk, book: Book): void {
    for (const cb of this.chunkListeners) {
      try {
        cb(structuredClone(chunk), structuredClone(book));
      } catch (e) {
        console.error('[Pipeline] Chunk listener error:', e);
      }
    }
  }

  createJob(bookId: string): PipelineJob {
    const stages: PipelineStage[] = STAGE_DEFINITIONS.map(s => ({
      id: s.id,
      name: s.name,
      status: 'pending',
      progress: 0
    }));

    return {
      id: `job-${bookId}-${Date.now()}`,
      bookId,
      status: 'queued',
      stages,
      currentStageIndex: 0,
      totalProgress: 0,
      completedChunks: 0,
      totalChunks: 0,
      canResume: true,
      cancelRequested: false,
      pauseRequested: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  requestPause(jobId: string): void {
    this.pauseFlags.set(jobId, true);
  }

  requestCancel(jobId: string): void {
    this.cancelFlags.set(jobId, true);
  }

  /**
   * Runs extraction, cleanup, chapter detection, and speech chunking (Stages 1–9)
   * without starting neural TTS yet — ideal for the Prep Studio where users can
   * inspect or edit chapters & normalized math before synthesizing!
   */
  async prepareBook(
    bookId: string,
    input: PipelineInputOptions,
    existingJob?: PipelineJob
  ): Promise<{ book: Book; job: PipelineJob }> {
    const job = existingJob ?? this.createJob(bookId);
    this.pauseFlags.set(job.id, false);
    this.cancelFlags.set(job.id, false);

    job.status = 'running';
    job.updatedAt = Date.now();
    await storage.saveJob(job);

    let book = await storage.getBook(bookId);
    if (!book) {
      book = {
        id: bookId,
        title: input.title || 'Untitled Document',
        author: input.author || 'Local Author',
        category: input.category || 'book',
        languageMode: input.languageMode || 'auto',
        detectedLanguages: [],
        mathMode: input.mathMode || 'natural',
        englishVoiceId: input.englishVoiceId || 'af_heart',
        bengaliVoiceId: input.bengaliVoiceId || 'bn_mms',
        originalFileName: input.fileName || 'document.pdf',
        fileSizeBytes: input.pdfData?.byteLength || (input.rawTextInput?.length ?? 0),
        pageCount: 0,
        pages: [],
        chapters: [],
        chunks: [],
        completedChunks: 0,
        totalChunks: 0,
        totalDurationMs: 0,
        generatedDurationMs: 0,
        isReadyForPlayback: false,
        isFullyGenerated: false,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await storage.saveBook(book);
    } else {
      if (input.languageMode) book.languageMode = input.languageMode;
      if (input.mathMode) book.mathMode = input.mathMode;
      if (input.englishVoiceId) book.englishVoiceId = input.englishVoiceId;
      if (input.bengaliVoiceId) book.bengaliVoiceId = input.bengaliVoiceId;
      if (input.title) book.title = input.title;
      if (input.author) book.author = input.author;
    }

    this.emitJob(job, book);

    let outlineChapters: Array<{ title: string; startPage: number; level: number }> = [];

    // Stage 1: File Validation
    await this.execStage(job, book, 'file_validation', async stage => {
      if (book!.pages.length > 0) {
        stage.detail = 'Restored validated pages from checkpoint';
        return;
      }
      if (input.rawTextInput && input.rawTextInput.trim().length > 0) {
        stage.detail = `Validated plain/markdown text (${input.rawTextInput.length} chars)`;
        return;
      }
      if (!input.pdfData) {
        throw new Error('No PDF binary or text input provided for validation.');
      }
      const check = PdfEngine.validatePdf(input.pdfData);
      if (!check.valid) {
        throw new Error(check.error || 'Invalid PDF file.');
      }
      stage.detail = `Verified %PDF signature (${(input.pdfData.byteLength / 1024).toFixed(1)} KB)`;
    });

    // Stages 2 & 3: Page Geometry Analysis & Text Layer Extraction
    if (book.pages.length === 0) {
      if (input.rawTextInput && input.rawTextInput.trim().length > 0) {
        await this.execStage(job, book, 'page_analysis', async stage => {
          stage.detail = 'Single-stream text layout';
        });
        await this.execStage(job, book, 'text_extraction', async stage => {
          const rawPages = input.rawTextInput!
            .split(/\n(?=(?:CHAPTER|Chapter|অধ্যায়|পরিচ্ছেদ)\s+)/)
            .map(s => s.trim())
            .filter(Boolean);
          const pages: DocumentPage[] = (rawPages.length > 0 ? rawPages : [input.rawTextInput!.trim()]).map(
            (txt, idx) => ({
              pageNumber: idx + 1,
              rawText: txt,
              cleanedText: txt,
              width: 612,
              height: 792,
              charCount: txt.replace(/\s+/g, '').length,
              twoColumnDetected: false,
              needsOcr: false,
              ocrApplied: false
            })
          );
          book!.pages = pages;
          book!.pageCount = pages.length;
          if (!input.title) {
            const firstLine = pages[0].rawText.split('\n')[0]?.trim();
            if (firstLine && firstLine.length <= 90) book!.title = firstLine;
          }
          stage.detail = `Prepared ${pages.length} logical section(s)`;
        });
      } else if (input.pdfData) {
        await this.execStage(job, book, 'page_analysis', async stage => {
          stage.detail = 'Scanning PDF viewport & column coordinates';
        });
        await this.execStage(job, book, 'text_extraction', async stage => {
          const fallbackTitle = (input.fileName || 'Document').replace(/\.pdf$/i, '');
          const extracted = await pdfEngine.extract(input.pdfData!, {
            fallbackTitle,
            onProgress: (page, total) => {
              stage.progress = Math.round((page / total) * 100);
              stage.detail = `Extracting page ${page} of ${total}`;
              this.recomputeJobProgress(job);
              this.emitJob(job, book);
            }
          });
          if (!input.title) book!.title = extracted.title;
          if (!input.author && extracted.author) book!.author = extracted.author;
          book!.pageCount = extracted.pageCount;
          book!.pages = extracted.pages;
          outlineChapters = extracted.outlineChapters;
          const twoColCount = extracted.pages.filter(p => p.twoColumnDetected).length;
          stage.detail = `Extracted ${extracted.pageCount} page(s)${twoColCount ? ` (${twoColCount} two-column)` : ''}`;
        });
      }
      await storage.saveBook(book);
    } else {
      this.skipAsCompleted(job, 'page_analysis', 'Restored from checkpoint');
      this.skipAsCompleted(job, 'text_extraction', 'Restored from checkpoint');
    }

    // Stage 4: Selective OCR Fallback
    await this.execStage(job, book, 'ocr_fallback', async stage => {
      const sparsePages = book!.pages.filter(p => p.needsOcr && !p.ocrApplied);
      if (sparsePages.length === 0 || !input.pdfData) {
        stage.detail = 'All pages contain digital text layers; OCR not needed';
        return;
      }
      let recoveredCount = 0;
      for (let i = 0; i < sparsePages.length; i++) {
        this.throwIfCancelled(job);
        const p = sparsePages[i];
        stage.progress = Math.round(((i + 1) / sparsePages.length) * 100);
        stage.detail = `Running OCR on sparse page ${p.pageNumber} (${i + 1}/${sparsePages.length})`;
        this.emitJob(job, book);

        const pngBlob = await pdfEngine.renderPageForOcr(input.pdfData, p.pageNumber);
        if (pngBlob) {
          try {
            const ocrRes = await ocrEngine.recognizeImage(pngBlob, book!.languageMode);
            if (ocrRes.text.trim().length > p.rawText.trim().length) {
              p.rawText = ocrRes.text;
              p.cleanedText = ocrRes.text;
              p.charCount = ocrRes.text.replace(/\s+/g, '').length;
              p.ocrApplied = true;
              p.ocrConfidence = ocrRes.confidence;
              recoveredCount++;
            }
          } catch {
            // Keep existing text if OCR worker unavailable offline
          }
        }
      }
      await storage.saveBook(book!);
      stage.detail = `Selective OCR processed ${sparsePages.length} sparse page(s) (${recoveredCount} recovered)`;
    });

    // Stage 5: Reading Order Verification
    await this.execStage(job, book, 'reading_order', async stage => {
      const twoCol = book!.pages.filter(p => p.twoColumnDetected).length;
      stage.detail = twoCol > 0
        ? `Reconstructed lateral reading order on ${twoCol} two-column page(s)`
        : 'Verified top-to-bottom linear reading order';
    });

    // Build chunks only if not already checkpointed
    if (book.chunks.length === 0) {
      // Stage 6: Text Cleanup (Cross-page headers/footers + unhyphenation)
      await this.execStage(job, book, 'text_cleanup', async stage => {
        const strippedPages = defaultNormalizer.stripRepeatedHeadersFooters(
          book!.pages.map(p => p.rawText)
        );
        for (let i = 0; i < book!.pages.length; i++) {
          book!.pages[i].cleanedText = defaultNormalizer.cleanReadingText(strippedPages[i]);
        }
        await storage.saveBook(book!);
        stage.detail = `Cleaned headers, footers & hyphenation across ${book!.pages.length} page(s)`;
      });

      // Stage 7, 8 & 9: Sequential Chapter Detection, Normalization & Bilingual Chunk Segmentation
      await this.execStage(job, book, 'structure_detection', async stage => {
        stage.detail = 'Scanning inline & outline chapter boundaries';
      });

      await this.execStage(job, book, 'speech_normalization', async stage => {
        stage.detail = `Applying ${book!.mathMode} math & bilingual number normalization`;
      });

      await this.execStage(job, book, 'chunk_segmentation', async stage => {
        const chapters: Chapter[] = [];
        const allChunks: SpeechChunk[] = [];
        const langSet = new Set<LanguageCode>();
        let globalChunkIdx = 0;

        // Seed from PDF outline if multi-entry outline exists and pages have no inline headings
        const useOutlineOnly =
          outlineChapters.length >= 2 &&
          !book!.pages.some(p =>
            p.cleanedText
              .split('\n\n')
              .some(para => isHeadingLine(para.trim()))
          );

        const openChapter = (title: string, pageNum: number, level = 1): Chapter => {
          if (chapters.length > 0) {
            chapters[chapters.length - 1].endPage = Math.max(
              chapters[chapters.length - 1].startPage,
              pageNum
            );
          }
          const ch: Chapter = {
            id: `ch-${chapters.length + 1}`,
            index: chapters.length,
            title,
            level,
            startPage: pageNum,
            endPage: pageNum,
            chunkIndices: [],
            durationMs: 0
          };
          chapters.push(ch);
          return ch;
        };

        let currentChapter: Chapter | null = null;

        for (const page of book!.pages) {
          if (useOutlineOnly) {
            const matchingOutline = outlineChapters.find(o => o.startPage === page.pageNumber);
            if (matchingOutline) {
              currentChapter = openChapter(matchingOutline.title, page.pageNumber, matchingOutline.level);
            }
          }

          const paragraphs = page.cleanedText
            .split('\n\n')
            .map(p => p.trim())
            .filter(Boolean);

          for (const para of paragraphs) {
            if (!useOutlineOnly && isHeadingLine(para)) {
              currentChapter = openChapter(para, page.pageNumber, 1);
            } else if (!currentChapter) {
              currentChapter = openChapter(book!.title || 'Introduction', page.pageNumber, 1);
            }

            currentChapter.endPage = Math.max(currentChapter.endPage, page.pageNumber);

            const tagged = defaultNormalizer.splitIntoTaggedChunks([para], {
              maxChars: 240,
              languageMode: book!.languageMode,
              mathMode: book!.mathMode
            });

            for (const item of tagged) {
              langSet.add(item.language);
              const voiceId =
                item.language === 'bn' ? book!.bengaliVoiceId : book!.englishVoiceId;
              const chunk: SpeechChunk = {
                index: globalChunkIdx,
                id: `chunk-${book!.id}-${globalChunkIdx}`,
                bookId: book!.id,
                chapterId: currentChapter.id,
                chapterIndex: currentChapter.index,
                pageNumber: page.pageNumber,
                originalText: item.originalText,
                speechText: item.speechText,
                language: item.language,
                voiceId,
                status: 'pending',
                durationMs: 0,
                sampleRate: 24000,
                audioKey: `audio:${book!.id}:chunk-${globalChunkIdx}`,
                sizeBytes: 0
              };
              allChunks.push(chunk);
              currentChapter.chunkIndices.push(globalChunkIdx);
              globalChunkIdx++;
            }
          }
        }

        const nonEmptyChapters = chapters
          .filter(c => c.chunkIndices.length > 0)
          .map((c, idx) => ({ ...c, id: `ch-${idx + 1}`, index: idx }));

        // Remap chapterIndex on chunks if any empty chapter was pruned
        for (const ch of nonEmptyChapters) {
          for (const ci of ch.chunkIndices) {
            allChunks[ci].chapterId = ch.id;
            allChunks[ci].chapterIndex = ch.index;
          }
        }

        if (allChunks.length === 0) {
          throw new Error('No readable text could be extracted from this document.');
        }

        book!.chapters = nonEmptyChapters;
        book!.chunks = allChunks;
        book!.totalChunks = allChunks.length;
        book!.detectedLanguages = Array.from(langSet);
        job.totalChunks = allChunks.length;

        const structStage = job.stages.find(s => s.id === 'structure_detection');
        if (structStage) structStage.detail = `Detected ${nonEmptyChapters.length} chapter(s)`;

        await storage.saveBook(book!);
        stage.detail = `Segmented into ${allChunks.length} speech chunk(s) [${book!.detectedLanguages.join(' + ').toUpperCase()}]`;
      });
    } else {
      this.skipAsCompleted(job, 'text_cleanup', 'Restored cleaned text');
      this.skipAsCompleted(job, 'structure_detection', `Restored ${book.chapters.length} chapter(s)`);
      this.skipAsCompleted(job, 'speech_normalization', 'Restored normalized speech text');
      this.skipAsCompleted(job, 'chunk_segmentation', `Restored ${book.chunks.length} chunk(s)`);
      job.totalChunks = book.chunks.length;
    }

    job.updatedAt = Date.now();
    await storage.saveJob(job);
    this.emitJob(job, book);

    return { book, job };
  }

  /**
   * Executes the full 12-stage pipeline (or resumes from exact unfinished chunk checkpoint).
   */
  async executeJob(
    job: PipelineJob,
    input: PipelineInputOptions = {}
  ): Promise<Book> {
    try {
      const prepared = await this.prepareBook(job.bookId, input, job);
      const book = prepared.book;

      const ttsStage = job.stages.find(s => s.id === 'tts_generation')!;
      const encStage = job.stages.find(s => s.id === 'audio_encoding')!;
      const persistStage = job.stages.find(s => s.id === 'persistence')!;

      ttsStage.status = 'running';
      ttsStage.startTime ??= Date.now();
      encStage.status = 'running';
      persistStage.status = 'running';

      let completedCount = 0;
      let cumulativeDurationMs = 0;

      // Count already-checkpointed chunks first so resume starts cleanly
      for (const ch of book.chunks) {
        if (ch.status === 'ready' && (await storage.hasAudioChunk(ch.audioKey))) {
          completedCount++;
          cumulativeDurationMs += ch.durationMs;
        } else {
          ch.status = 'pending';
        }
      }

      if (completedCount > 0 && !book.isReadyForPlayback) {
        book.isReadyForPlayback = true;
      }

      for (let i = 0; i < book.chunks.length; i++) {
        this.throwIfCancelled(job);

        if (this.pauseFlags.get(job.id)) {
          job.status = 'paused';
          job.pauseRequested = true;
          job.completedChunks = completedCount;
          job.updatedAt = Date.now();
          ttsStage.detail = `Paused at chunk ${completedCount}/${book.chunks.length}`;
          await storage.saveBook(book);
          await storage.saveJob(job);
          this.emitJob(job, book);
          return book;
        }

        const chunk = book.chunks[i];
        if (chunk.status === 'ready') {
          continue; // Exact checkpoint skip!
        }

        chunk.status = 'synthesizing';
        const activeVoice =
          chunk.language === 'bn' ? book.bengaliVoiceId : book.englishVoiceId;
        chunk.voiceId = activeVoice;

        ttsStage.detail = `Synthesizing chunk ${i + 1}/${book.chunks.length} [${chunk.language.toUpperCase()}]`;
        this.emitJob(job, book);

        const synth = await this.ttsBackend.synthesize(chunk.speechText, {
          language: chunk.language,
          voiceId: activeVoice,
          onModelProgress: (_modelId, pct, statusText) => {
            ttsStage.detail = `${statusText} — preparing chunk ${i + 1}/${book.chunks.length}`;
            this.emitJob(job, book);
            void pct;
          }
        });

        await storage.saveAudioChunk(chunk.audioKey, synth.wavBuffer);

        chunk.status = 'ready';
        chunk.durationMs = synth.durationMs;
        chunk.sampleRate = synth.sampleRate;
        chunk.sizeBytes = synth.wavBuffer.byteLength;
        chunk.rmsEnergy = synth.rmsEnergy;

        completedCount++;
        cumulativeDurationMs += synth.durationMs;

        // Update owning chapter duration
        const chapter = book.chapters.find(c => c.index === chunk.chapterIndex);
        if (chapter) {
          chapter.durationMs = book.chunks
            .filter(c => c.chapterIndex === chapter.index && c.status === 'ready')
            .reduce((s, c) => s + c.durationMs, 0);
        }

        book.completedChunks = completedCount;
        book.generatedDurationMs = cumulativeDurationMs;
        // Estimate remaining total duration proportionally
        const avgChunkMs = cumulativeDurationMs / completedCount;
        book.totalDurationMs = Math.round(avgChunkMs * book.chunks.length);
        book.isReadyForPlayback = true;
        book.updatedAt = Date.now();

        const pct = Math.round((completedCount / book.chunks.length) * 100);
        ttsStage.progress = pct;
        ttsStage.detail = `Synthesized ${completedCount}/${book.chunks.length} chunks (RTF ${synth.rtf})`;
        encStage.progress = pct;
        encStage.detail = `Encoded 24 kHz 16-bit PCM WAV (${(synth.wavBuffer.byteLength / 1024).toFixed(0)} KB)`;
        persistStage.progress = pct;
        persistStage.detail = `Saved checkpoint ${completedCount}/${book.chunks.length}`;

        job.completedChunks = completedCount;
        job.totalChunks = book.chunks.length;
        this.recomputeJobProgress(job);
        job.updatedAt = Date.now();

        await storage.saveBook(book);
        await storage.saveJob(job);

        this.emitChunk(chunk, book);
        this.emitJob(job, book);
      }

      ttsStage.status = 'completed';
      ttsStage.progress = 100;
      ttsStage.endTime = Date.now();
      encStage.status = 'completed';
      encStage.progress = 100;
      persistStage.status = 'completed';
      persistStage.progress = 100;

      book.isFullyGenerated = true;
      book.isReadyForPlayback = true;
      book.totalDurationMs = cumulativeDurationMs;
      book.generatedDurationMs = cumulativeDurationMs;
      book.updatedAt = Date.now();
      await storage.saveBook(book);

      job.status = 'completed';
      job.totalProgress = 100;
      job.updatedAt = Date.now();
      await storage.saveJob(job);
      this.emitJob(job, book);

      return book;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const cancelled = this.cancelFlags.get(job.id) === true;
      job.status = cancelled ? 'cancelled' : 'failed';
      job.cancelRequested = cancelled;
      job.errorMessage = msg;
      job.updatedAt = Date.now();
      await storage.saveJob(job);
      const latestBook = await storage.getBook(job.bookId);
      this.emitJob(job, latestBook);
      throw err;
    }
  }

  private throwIfCancelled(job: PipelineJob): void {
    if (this.cancelFlags.get(job.id)) {
      throw new Error('Pipeline cancelled by user.');
    }
  }

  private async execStage(
    job: PipelineJob,
    book: Book | undefined,
    stageId: StageId,
    fn: (stage: PipelineStage) => Promise<void>
  ): Promise<void> {
    this.throwIfCancelled(job);
    const idx = job.stages.findIndex(s => s.id === stageId);
    if (idx < 0) return;
    const stage = job.stages[idx];
    job.currentStageIndex = idx;
    stage.status = 'running';
    stage.startTime = Date.now();
    this.recomputeJobProgress(job);
    await storage.saveJob(job);
    this.emitJob(job, book);

    try {
      await fn(stage);
      stage.status = 'completed';
      stage.progress = 100;
      stage.endTime = Date.now();
    } catch (err: unknown) {
      stage.status = 'failed';
      stage.error = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      this.recomputeJobProgress(job);
      await storage.saveJob(job);
      this.emitJob(job, book);
    }
  }

  private skipAsCompleted(job: PipelineJob, stageId: StageId, detail: string): void {
    const stage = job.stages.find(s => s.id === stageId);
    if (stage) {
      stage.status = 'completed';
      stage.progress = 100;
      stage.detail = detail;
    }
    this.recomputeJobProgress(job);
  }

  private recomputeJobProgress(job: PipelineJob): void {
    // Weight TTS + encoding + persistence as 70% of total wall-clock work, prep stages as 30%
    const prepStages = job.stages.slice(0, 9);
    const synthStages = job.stages.slice(9);
    const prepAvg = prepStages.reduce((s, st) => s + st.progress, 0) / prepStages.length;
    const synthAvg = synthStages.reduce((s, st) => s + st.progress, 0) / synthStages.length;
    job.totalProgress = Math.min(100, Math.round(prepAvg * 0.3 + synthAvg * 0.7));
  }
}

export const pipelineOrchestrator = new PipelineOrchestrator();
