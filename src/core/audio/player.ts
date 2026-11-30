/**
 * Continuous Master + Progressive Audiobook Player Controller
 * - Continuous Master Mode (when `book.isFullyGenerated` is true):
 *   Concatenates all synthesized chunks into ONE gapless continuous 24 kHz WAV stream
 *   with an exact per-chunk timestamp map (`masterRanges`). Eliminates all inter-chunk
 *   `HTMLAudioElement.src` reloads so playback NEVER stalls or buffers mid-book, even in
 *   background mobile tabs or at 2.0x speed!
 * - Progressive Stream Mode (while `book` is still synthesizing):
 *   Streams ready chunks sequentially and auto-resumes if waiting on live synthesis.
 */

import { Book, Chapter, SpeechChunk } from '../types';
import { storage } from '../storage';
import { UNIFIED_SAMPLE_RATE, decodeWav, encodeWav, resampleLinearOrCubic } from './wav';

export interface PlayerSnapshot {
  book: Book | null;
  isPlaying: boolean;
  isContinuousMaster: boolean;
  chunkIndex: number;
  currentChunk: SpeechChunk | null;
  currentChapter: Chapter | null;
  chunkOffsetSec: number;
  chunkDurationSec: number;
  playbackRate: number;
  sleepTimerRemainingSec: number;
  waitingForSynthesis: boolean;
}

export type PlayerListener = (snapshot: PlayerSnapshot) => void;

export interface NativeMediaBridge {
  updateSession(opts: {
    title: string;
    chapter: string;
    author: string;
    isPlaying: boolean;
  }): Promise<void>;
  stopSession(): Promise<void>;
}

interface ChunkRange {
  chunkIndex: number;
  startSec: number;
  endSec: number;
}

export class AudioPlayerController {
  private book: Book | null = null;
  private audio: HTMLAudioElement | null = null;
  private activeBlobUrl: string | null = null;
  private preloadedChunkIndex: number | null = null;
  private preloadedBlobUrl: string | null = null;

  private isContinuousMaster = false;
  private masterRanges: ChunkRange[] = [];
  private masterTotalSec = 0;

  private chunkIndex = 0;
  private chunkOffsetSec = 0;
  private chunkDurationSec = 0;
  private playbackRate = 1.0;
  private isPlaying = false;
  private waitingForSynthesis = false;

  private sleepTimerRemainingSec = 0;
  private sleepInterval: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<PlayerListener>();
  private nativeBridge: NativeMediaBridge | null = null;

  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceConnected = false;

  constructor() {
    if (typeof Audio !== 'undefined') {
      this.audio = new Audio();
      this.audio.preload = 'auto';

      this.audio.addEventListener('timeupdate', () => {
        if (!this.audio) return;
        const t = this.audio.currentTime || 0;
        if (this.isContinuousMaster && this.masterRanges.length > 0) {
          this.chunkOffsetSec = t;
          this.chunkDurationSec = Number.isFinite(this.audio.duration)
            ? this.audio.duration
            : this.masterTotalSec;
          const prevChunkIdx = this.chunkIndex;
          const found = this.findMasterChunkAt(t);
          if (found !== prevChunkIdx) {
            this.chunkIndex = found;
            this.syncMediaSession();
          }
        } else {
          this.chunkOffsetSec = t;
          this.chunkDurationSec = Number.isFinite(this.audio.duration)
            ? this.audio.duration
            : (this.getCurrentChunk()?.durationMs || 0) / 1000;
        }
        this.emit();
      });

      this.audio.addEventListener('ended', () => {
        if (this.isContinuousMaster) {
          this.isPlaying = false;
          this.chunkOffsetSec = 0;
          void this.persistProgress();
          this.syncMediaSession();
          this.emit();
        } else {
          void this.handleChunkEnded();
        }
      });

      this.audio.addEventListener('play', () => {
        this.isPlaying = true;
        this.syncMediaSession();
        this.emit();
      });

      this.audio.addEventListener('pause', () => {
        if (!this.waitingForSynthesis) {
          this.isPlaying = false;
          void this.persistProgress();
          this.syncMediaSession();
          this.emit();
        }
      });
    }

    this.registerMediaSessionHandlers();
  }

  private findMasterChunkAt(timeSec: number): number {
    for (let i = 0; i < this.masterRanges.length; i++) {
      const r = this.masterRanges[i];
      if (timeSec >= r.startSec && timeSec < r.endSec) {
        return r.chunkIndex;
      }
    }
    return this.masterRanges[this.masterRanges.length - 1]?.chunkIndex ?? 0;
  }

  setNativeBridge(bridge: NativeMediaBridge): void {
    this.nativeBridge = bridge;
  }

  subscribe(listener: PlayerListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): PlayerSnapshot {
    return {
      book: this.book,
      isPlaying: this.isPlaying,
      isContinuousMaster: this.isContinuousMaster,
      chunkIndex: this.chunkIndex,
      currentChunk: this.getCurrentChunk(),
      currentChapter: this.getCurrentChapter(),
      chunkOffsetSec: this.chunkOffsetSec,
      chunkDurationSec: this.chunkDurationSec,
      playbackRate: this.playbackRate,
      sleepTimerRemainingSec: this.sleepTimerRemainingSec,
      waitingForSynthesis: this.waitingForSynthesis
    };
  }

  getBook(): Book | null {
    return this.book;
  }

  getPlaybackRate(): number {
    return this.playbackRate;
  }

  getSleepTimerRemainingSec(): number {
    return this.sleepTimerRemainingSec;
  }

  getCurrentChunk(): SpeechChunk | null {
    if (!this.book) return null;
    return this.book.chunks[this.chunkIndex] || null;
  }

  getCurrentChapter(): Chapter | null {
    if (!this.book) return null;
    const chunk = this.getCurrentChunk();
    if (!chunk) return this.book.chapters[0] || null;
    return this.book.chapters.find(c => c.index === chunk.chapterIndex) || this.book.chapters[0] || null;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const cb of this.listeners) {
      cb(snap);
    }
  }

  async updateLiveBook(updated: Book): Promise<void> {
    if (!this.book || this.book.id !== updated.id) return;
    this.book = updated;
    if (this.waitingForSynthesis) {
      const target = this.book.chunks[this.chunkIndex];
      if (target && target.status === 'ready') {
        this.waitingForSynthesis = false;
        await this.loadChunkAudio(this.chunkIndex, 0, true);
      }
    } else if (!this.isContinuousMaster && updated.isFullyGenerated && !this.isPlaying) {
      // Upgrade seamlessly to single continuous master once compilation finishes
      await this.tryBuildContinuousMaster(updated, this.chunkIndex, 0, false);
    } else if (!this.isContinuousMaster) {
      void this.preloadNextChunk();
    }
    this.emit();
  }

  async loadBook(book: Book, autoPlay = false): Promise<void> {
    this.pause();
    this.cleanupUrls();
    this.book = book;
    this.isContinuousMaster = false;
    this.masterRanges = [];
    this.masterTotalSec = 0;

    const saved = await storage.getProgress(book.id);
    let targetChunk = 0;
    let targetOffset = 0;
    if (saved && saved.chunkIndex >= 0 && saved.chunkIndex < book.chunks.length) {
      targetChunk = saved.chunkIndex;
      targetOffset = saved.offsetSec;
      this.setPlaybackRate(saved.playbackRate || 1.0);
    } else {
      const firstReady = book.chunks.findIndex(c => c.status === 'ready');
      targetChunk = firstReady >= 0 ? firstReady : 0;
    }

    if (book.isFullyGenerated && this.audio && typeof URL.createObjectURL === 'function') {
      const built = await this.tryBuildContinuousMaster(book, targetChunk, targetOffset, autoPlay);
      if (built) {
        this.syncMediaSession();
        this.emit();
        return;
      }
    }

    await this.loadChunkAudio(targetChunk, targetOffset, autoPlay);
    this.syncMediaSession();
    this.emit();
  }

  /**
   * Builds a single uninterrupted 24 kHz WAV stream across all chunks so full-compiled
   * audiobooks play start-to-finish with zero mid-book reloads or gaps.
   */
  private async tryBuildContinuousMaster(
    book: Book,
    initialChunkIdx: number,
    initialWithinChunkSec: number,
    playImmediately: boolean
  ): Promise<boolean> {
    if (!this.audio || typeof URL.createObjectURL !== 'function') return false;
    const ready = book.chunks
      .filter(c => c.status === 'ready')
      .sort((a, b) => a.index - b.index);
    if (ready.length === 0) return false;

    const decodedParts: Float32Array[] = [];
    const ranges: ChunkRange[] = [];
    let cumulativeSamples = 0;

    for (const chunk of ready) {
      const wavBuf = await storage.getAudioChunk(chunk.audioKey);
      if (!wavBuf) return false;
      try {
        const dec = decodeWav(wavBuf);
        const samples = resampleLinearOrCubic(dec.samples, dec.sampleRate, UNIFIED_SAMPLE_RATE);
        const startSec = cumulativeSamples / UNIFIED_SAMPLE_RATE;
        cumulativeSamples += samples.length;
        const endSec = cumulativeSamples / UNIFIED_SAMPLE_RATE;
        decodedParts.push(samples);
        ranges.push({ chunkIndex: chunk.index, startSec, endSec });
      } catch {
        return false;
      }
    }

    if (cumulativeSamples === 0) return false;

    const merged = new Float32Array(cumulativeSamples);
    let offset = 0;
    for (const part of decodedParts) {
      merged.set(part, offset);
      offset += part.length;
    }

    const masterWav = encodeWav(merged, UNIFIED_SAMPLE_RATE);
    if (this.activeBlobUrl) URL.revokeObjectURL(this.activeBlobUrl);
    this.activeBlobUrl = URL.createObjectURL(new Blob([masterWav], { type: 'audio/wav' }));

    this.isContinuousMaster = true;
    this.masterRanges = ranges;
    this.masterTotalSec = cumulativeSamples / UNIFIED_SAMPLE_RATE;
    this.chunkIndex = initialChunkIdx;
    this.chunkDurationSec = this.masterTotalSec;

    const startRange = ranges.find(r => r.chunkIndex === initialChunkIdx) || ranges[0];
    const startSec = Math.min(
      this.masterTotalSec,
      startRange.startSec + Math.max(0, initialWithinChunkSec)
    );
    this.chunkOffsetSec = startSec;

    this.audio.src = this.activeBlobUrl;
    this.audio.playbackRate = this.playbackRate;
    if (startSec > 0) {
      this.audio.currentTime = startSec;
    }

    if (playImmediately) {
      this.ensureAudioGraph();
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume().catch(() => {});
      }
      await this.audio.play().catch(() => {});
      this.isPlaying = true;
    }

    return true;
  }

  private async loadChunkAudio(index: number, offsetSec = 0, playImmediately = false): Promise<boolean> {
    if (!this.book) return false;
    const chunk = this.book.chunks[index];
    if (!chunk || chunk.status !== 'ready') {
      if (playImmediately && this.book && !this.book.isFullyGenerated) {
        this.waitingForSynthesis = true;
        this.emit();
      }
      return false;
    }

    this.chunkIndex = index;
    this.chunkDurationSec = chunk.durationMs / 1000;
    this.chunkOffsetSec = offsetSec;

    if (!this.audio || typeof URL.createObjectURL !== 'function') {
      this.isPlaying = playImmediately;
      this.emit();
      return true;
    }

    let nextUrl: string | null = null;
    if (this.preloadedChunkIndex === index && this.preloadedBlobUrl) {
      nextUrl = this.preloadedBlobUrl;
      this.preloadedChunkIndex = null;
      this.preloadedBlobUrl = null;
    } else {
      const wavBuf = await storage.getAudioChunk(chunk.audioKey);
      if (!wavBuf) return false;
      nextUrl = URL.createObjectURL(new Blob([wavBuf], { type: 'audio/wav' }));
    }

    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
    }
    this.activeBlobUrl = nextUrl;

    this.audio.src = nextUrl;
    this.audio.playbackRate = this.playbackRate;
    if (offsetSec > 0) {
      this.audio.currentTime = offsetSec;
    }

    if (playImmediately) {
      this.ensureAudioGraph();
      try {
        await this.audio.play();
        this.isPlaying = true;
      } catch {
        this.isPlaying = false;
      }
    }

    void this.preloadNextChunk();
    void this.persistProgress();
    this.syncMediaSession();
    this.emit();
    return true;
  }

  private async preloadNextChunk(): Promise<void> {
    if (this.isContinuousMaster || !this.book || typeof URL.createObjectURL !== 'function') return;
    const nextIdx = this.chunkIndex + 1;
    if (this.preloadedChunkIndex === nextIdx) return;
    const nextChunk = this.book.chunks[nextIdx];
    if (!nextChunk || nextChunk.status !== 'ready') return;

    const wavBuf = await storage.getAudioChunk(nextChunk.audioKey);
    if (!wavBuf) return;

    if (this.preloadedBlobUrl) {
      URL.revokeObjectURL(this.preloadedBlobUrl);
    }
    this.preloadedChunkIndex = nextIdx;
    this.preloadedBlobUrl = URL.createObjectURL(new Blob([wavBuf], { type: 'audio/wav' }));
  }

  private async handleChunkEnded(): Promise<void> {
    if (!this.book) return;
    const nextIdx = this.chunkIndex + 1;
    if (nextIdx >= this.book.chunks.length) {
      this.isPlaying = false;
      this.chunkOffsetSec = 0;
      await this.persistProgress();
      this.syncMediaSession();
      this.emit();
      return;
    }

    const nextChunk = this.book.chunks[nextIdx];
    if (nextChunk.status === 'ready') {
      await this.loadChunkAudio(nextIdx, 0, true);
    } else if (!this.book.isFullyGenerated) {
      this.chunkIndex = nextIdx;
      this.waitingForSynthesis = true;
      this.emit();
    } else {
      this.isPlaying = false;
      this.emit();
    }
  }

  async play(): Promise<void> {
    if (!this.book) return;
    this.ensureAudioGraph();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
    if (this.audio && this.audio.src) {
      this.audio.playbackRate = this.playbackRate;
      await this.audio.play().catch(() => {});
      this.isPlaying = true;
    } else {
      await this.loadChunkAudio(this.chunkIndex, this.chunkOffsetSec, true);
    }
    this.syncMediaSession();
    this.emit();
  }

  private ensureAudioGraph(): void {
    if (this.sourceConnected || !this.audio || typeof window === 'undefined') return;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    try {
      this.audioCtx = new Ctx();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.78;
      const src = this.audioCtx.createMediaElementSource(this.audio);
      src.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.sourceConnected = true;
    } catch {
      // Ignore if MediaElementSource restricted
    }
  }

  readFrequencyData(target: Uint8Array): boolean {
    if (!this.analyser || !this.isPlaying) return false;
    try {
      this.analyser.getByteFrequencyData(target as Uint8Array<ArrayBuffer>);
      return true;
    } catch {
      return false;
    }
  }

  pause(): void {
    this.waitingForSynthesis = false;
    if (this.audio) {
      this.audio.pause();
    }
    this.isPlaying = false;
    void this.persistProgress();
    this.syncMediaSession();
    this.emit();
  }

  async togglePlayPause(): Promise<void> {
    if (this.isPlaying) {
      this.pause();
    } else {
      await this.play();
    }
  }

  async jumpToChunk(index: number, withinChunkOffsetSec = 0): Promise<void> {
    if (!this.book) return;
    const clamped = Math.max(0, Math.min(this.book.chunks.length - 1, index));
    if (this.isContinuousMaster && this.audio) {
      const range = this.masterRanges.find(r => r.chunkIndex === clamped);
      if (range) {
        this.chunkIndex = clamped;
        const target = Math.min(this.masterTotalSec, range.startSec + Math.max(0, withinChunkOffsetSec));
        this.audio.currentTime = target;
        this.chunkOffsetSec = target;
        void this.persistProgress();
        this.syncMediaSession();
        this.emit();
        return;
      }
    }
    await this.loadChunkAudio(clamped, withinChunkOffsetSec, this.isPlaying);
  }

  async jumpToChapter(chapterIndex: number): Promise<void> {
    if (!this.book) return;
    const ch = this.book.chapters.find(c => c.index === chapterIndex);
    if (!ch || ch.chunkIndices.length === 0) return;
    await this.jumpToChunk(ch.chunkIndices[0], 0);
  }

  async nextChunk(): Promise<void> {
    if (!this.book) return;
    if (this.chunkIndex + 1 < this.book.chunks.length) {
      await this.jumpToChunk(this.chunkIndex + 1, 0);
    }
  }

  async prevChunk(): Promise<void> {
    if (!this.book) return;
    if (this.chunkIndex > 0) {
      await this.jumpToChunk(this.chunkIndex - 1, 0);
    } else if (this.audio) {
      this.audio.currentTime = 0;
      this.chunkOffsetSec = 0;
      this.emit();
    }
  }

  async seekRelative(deltaSec: number): Promise<void> {
    if (!this.book) return;
    if (this.isContinuousMaster && this.audio) {
      const next = Math.max(0, Math.min(this.masterTotalSec, (this.audio.currentTime || 0) + deltaSec));
      this.audio.currentTime = next;
      this.chunkOffsetSec = next;
      this.chunkIndex = this.findMasterChunkAt(next);
      this.emit();
      return;
    }

    const target = this.chunkOffsetSec + deltaSec;
    if (target >= 0 && target <= this.chunkDurationSec) {
      this.chunkOffsetSec = target;
      if (this.audio) this.audio.currentTime = target;
      this.emit();
      return;
    }
    if (target < 0 && this.chunkIndex > 0) {
      const prevDur = (this.book.chunks[this.chunkIndex - 1]?.durationMs || 0) / 1000;
      await this.jumpToChunk(this.chunkIndex - 1, Math.max(0, prevDur + target));
    } else if (target > this.chunkDurationSec && this.chunkIndex + 1 < this.book.chunks.length) {
      await this.jumpToChunk(this.chunkIndex + 1, Math.max(0, target - this.chunkDurationSec));
    }
  }

  setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.5, Math.min(2.5, Number(rate.toFixed(2))));
    this.playbackRate = clamped;
    if (this.audio) {
      this.audio.playbackRate = clamped;
    }
    void this.persistProgress();
    this.emit();
  }

  setSleepTimer(minutes: number): void {
    this.clearSleepTimer();
    if (minutes <= 0) return;
    this.sleepTimerRemainingSec = Math.round(minutes * 60);
    this.sleepInterval = setInterval(() => {
      this.sleepTimerRemainingSec = Math.max(0, this.sleepTimerRemainingSec - 1);
      if (this.sleepTimerRemainingSec === 0) {
        this.pause();
        this.clearSleepTimer();
      }
      this.emit();
    }, 1000);
    this.emit();
  }

  clearSleepTimer(): void {
    if (this.sleepInterval) {
      clearInterval(this.sleepInterval);
      this.sleepInterval = null;
    }
    this.sleepTimerRemainingSec = 0;
    this.emit();
  }

  private async persistProgress(): Promise<void> {
    if (!this.book) return;
    let withinChunkOffset = this.chunkOffsetSec;
    if (this.isContinuousMaster) {
      const r = this.masterRanges.find(x => x.chunkIndex === this.chunkIndex);
      if (r) withinChunkOffset = Math.max(0, this.chunkOffsetSec - r.startSec);
    }
    await storage.saveProgress({
      bookId: this.book.id,
      chunkIndex: this.chunkIndex,
      offsetSec: withinChunkOffset,
      playbackRate: this.playbackRate,
      updatedAt: Date.now()
    });
  }

  private registerMediaSessionHandlers(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => void this.play());
      navigator.mediaSession.setActionHandler('pause', () => this.pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => void this.prevChunk());
      navigator.mediaSession.setActionHandler('nexttrack', () => void this.nextChunk());
      navigator.mediaSession.setActionHandler('seekbackward', () => void this.seekRelative(-15));
      navigator.mediaSession.setActionHandler('seekforward', () => void this.seekRelative(15));
    } catch {
      // Unsupported handlers on some platforms
    }
  }

  private syncMediaSession(): void {
    if (!this.book) return;
    const chapter = this.getCurrentChapter();
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: chapter?.title || this.book.title,
          artist: this.book.author || 'AudioScribe',
          album: this.book.title
        });
        navigator.mediaSession.playbackState = this.isPlaying ? 'playing' : 'paused';
      } catch {
        // ignore
      }
    }

    if (this.nativeBridge) {
      void this.nativeBridge.updateSession({
        title: this.book.title,
        chapter: chapter?.title || (this.isPlaying ? 'Playing' : 'Paused'),
        author: this.book.author || 'AudioScribe',
        isPlaying: this.isPlaying
      });
    }
  }

  private cleanupUrls(): void {
    if (this.activeBlobUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(this.activeBlobUrl);
    }
    if (this.preloadedBlobUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(this.preloadedBlobUrl);
    }
    this.activeBlobUrl = null;
    this.preloadedBlobUrl = null;
    this.preloadedChunkIndex = null;
  }

  destroy(): void {
    this.pause();
    this.clearSleepTimer();
    this.cleanupUrls();
    if (this.nativeBridge) {
      void this.nativeBridge.stopSession();
    }
  }
}

export const playerController = new AudioPlayerController();
