/**
 * Core Domain Types for AudioScribe v2
 * Local-First Bilingual (English & Bengali) Neural Audiobook Studio
 */

export type DocumentCategory =
  | 'book'
  | 'textbook'
  | 'paper'
  | 'lecture_notes'
  | 'article'
  | 'general';

export type LanguageCode = 'en' | 'bn';
export type LanguageMode = 'auto' | 'en' | 'bn';
export type MathReadingMode = 'natural' | 'symbolic';
export type SynthesisPlaybackMode = 'full' | 'progressive';

export type JobStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type StageId =
  | 'file_validation'
  | 'page_analysis'
  | 'text_extraction'
  | 'ocr_fallback'
  | 'reading_order'
  | 'text_cleanup'
  | 'structure_detection'
  | 'speech_normalization'
  | 'chunk_segmentation'
  | 'tts_generation'
  | 'audio_encoding'
  | 'persistence';

export interface DocumentPage {
  pageNumber: number;
  rawText: string;
  cleanedText: string;
  width: number;
  height: number;
  charCount: number;
  twoColumnDetected: boolean;
  needsOcr: boolean;
  ocrApplied: boolean;
  ocrConfidence?: number;
}

export interface Chapter {
  id: string;
  index: number;
  title: string;
  level: number;
  startPage: number;
  endPage: number;
  chunkIndices: number[];
  durationMs: number;
}

export interface SpeechChunk {
  index: number;
  id: string;
  bookId: string;
  chapterId: string;
  chapterIndex: number;
  pageNumber: number;
  originalText: string;
  speechText: string;
  language: LanguageCode;
  voiceId: string;
  status: 'pending' | 'synthesizing' | 'ready' | 'failed';
  durationMs: number;
  sampleRate: number;
  audioKey: string;
  sizeBytes: number;
  rmsEnergy?: number;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  category: DocumentCategory;
  languageMode: LanguageMode;
  detectedLanguages: LanguageCode[];
  mathMode: MathReadingMode;
  englishVoiceId: string;
  bengaliVoiceId: string;
  originalFileName: string;
  fileSizeBytes: number;
  pageCount: number;
  pages: DocumentPage[];
  chapters: Chapter[];
  chunks: SpeechChunk[];
  completedChunks: number;
  totalChunks: number;
  totalDurationMs: number;
  generatedDurationMs: number;
  isReadyForPlayback: boolean;
  isFullyGenerated: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PipelineStage {
  id: StageId;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  progress: number;
  detail?: string;
  startTime?: number;
  endTime?: number;
  error?: string;
}

export interface PipelineJob {
  id: string;
  bookId: string;
  status: JobStatus;
  stages: PipelineStage[];
  currentStageIndex: number;
  totalProgress: number;
  completedChunks: number;
  totalChunks: number;
  canResume: boolean;
  cancelRequested: boolean;
  pauseRequested: boolean;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PlaybackProgress {
  bookId: string;
  chunkIndex: number;
  offsetSec: number;
  playbackRate: number;
  updatedAt: number;
}

export interface Bookmark {
  id: string;
  bookId: string;
  chunkIndex: number;
  chapterTitle: string;
  offsetSec: number;
  excerpt: string;
  note?: string;
  createdAt: number;
}

export interface VoiceDefinition {
  id: string;
  name: string;
  language: LanguageCode;
  locale: string;
  gender: 'female' | 'male';
  modelId: string;
  style: string;
  sampleRate: number;
}

export interface ModelCatalogEntry {
  id: string;
  repoId: string;
  name: string;
  engine: 'kokoro' | 'mms-vits';
  language: LanguageCode;
  dtype: 'q8' | 'fp32';
  approxSizeMb: number;
  sampleRate: number;
  license: string;
  description: string;
}

export interface ModelStatus {
  modelId: string;
  state: 'not_downloaded' | 'downloading' | 'ready' | 'error';
  progress: number;
  loadedInMemory: boolean;
  statusText?: string;
  error?: string;
}

export interface ChapterMp3Artifact {
  chapterIndex: number;
  chapterTitle: string;
  fileName: string;
  bytes: Uint8Array;
  durationSec: number;
}

export interface M4bExportArtifact {
  fileName: string;
  bytes: Uint8Array;
  durationSec: number;
  chapterCount: number;
}

export interface BenchmarkResult {
  fixture: string;
  language: string;
  pages: number;
  chunks: number;
  extractMs: number;
  normalizeMs: number;
  ttfaMs: number;
  totalSynthMs: number;
  audioDurationSec: number;
  rtf: number;
  m4bSizeKb: number;
}
