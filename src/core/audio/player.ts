/**
 * Progressive Audiobook Player Controller
 * - Streams synthesized SpeechChunks sequentially from IndexedDB/Storage
 * - Supports live progressive updates (when new chunks finish synthesizing while listening)
 * - Preloads next chunk Blob URL for gapless transitions
 * - Syncs with Web MediaSession API + Native Android Foreground AudioSession plugin
 * - Supports playback rates (0.75x–2.0x), chapter jumps, +-15s seek, sleep timer, and bookmarks
 */

import { Book, Chapter, SpeechChunk } from '../types';
import { storage } from '../storage';

export interface PlayerSnapshot {
  book: Book | null;
  isPlaying: boolean;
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

export class AudioPlayerController {
  private book: Book | null = null;
  private audio: HTMLAudioElement | null = null;
  private activeBlobUrl: string | null = null;
  private preloadedChunkIndex: number | null = null;
  private preloadedBlobUrl: string | null = null;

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

  constructor() {
    if (typeof Audio !== 'undefined') {
      this.audio = new Audio();
      this.audio.preload = 'auto';

      this.audio.addEventListener('timeupdate', () => {
        if (!this.audio) return;
        this.chunkOffsetSec = this.audio.currentTime || 0;
        this.chunkDurationSec = Number.isFinite(this.audio.duration)
          ? this.audio.duration
          : (this.getCurrentChunk()?.durationMs || 0) / 1000;
        this.emit();
      });

      this.audio.addEventListener('ended', () => {
        void this.handleChunkEnded();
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

  /**
   * Called when background synthesis updates the book with newly ready chunks.
   * If the player had reached the end of synthesized chunks and was waiting,
   * playback resumes automatically!
   */
  async updateLiveBook(updated: Book): Promise<void> {
    if (!this.book || this.book.id !== updated.id) return;
    this.book = updated;
    if (this.waitingForSynthesis) {
      const target = this.book.chunks[this.chunkIndex];
      if (target && target.status === 'ready') {
        this.waitingForSynthesis = false;
        await this.loadChunkAudio(this.chunkIndex, 0, true);
      }
    } else {
      void this.preloadNextChunk();
    }
    this.emit();
  }

  async loadBook(book: Book, autoPlay = false): Promise<void> {
    this.pause();
    this.cleanupUrls();
    this.book = book;

    const saved = await storage.getProgress(book.id);
    if (saved && saved.chunkIndex >= 0 && saved.chunkIndex < book.chunks.length) {
      this.chunkIndex = saved.chunkIndex;
      this.chunkOffsetSec = saved.offsetSec;
      this.setPlaybackRate(saved.playbackRate || 1.0);
    } else {
      const firstReady = book.chunks.findIndex(c => c.status === 'ready');
      this.chunkIndex = firstReady >= 0 ? firstReady : 0;
      this.chunkOffsetSec = 0;
    }

    await this.loadChunkAudio(this.chunkIndex, this.chunkOffsetSec, autoPlay);
    this.syncMediaSession();
    this.emit();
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
    if (!this.book || typeof URL.createObjectURL !== 'function') return;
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

  async jumpToChunk(index: number, offsetSec = 0): Promise<void> {
    if (!this.book) return;
    const clamped = Math.max(0, Math.min(this.book.chunks.length - 1, index));
    await this.loadChunkAudio(clamped, offsetSec, this.isPlaying);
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
    if (this.chunkOffsetSec > 3 && this.audio) {
      this.audio.currentTime = 0;
      this.chunkOffsetSec = 0;
      this.emit();
      return;
    }
    if (this.chunkIndex > 0) {
      await this.jumpToChunk(this.chunkIndex - 1, 0);
    }
  }

  async seekRelative(deltaSec: number): Promise<void> {
    if (!this.book) return;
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
    await storage.saveProgress({
      bookId: this.book.id,
      chunkIndex: this.chunkIndex,
      offsetSec: this.chunkOffsetSec,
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
      if (this.isPlaying) {
        void this.nativeBridge.updateSession({
          title: this.book.title,
          chapter: chapter?.title || 'Playing',
          author: this.book.author || 'AudioScribe',
          isPlaying: true
        });
      } else {
        void this.nativeBridge.updateSession({
          title: this.book.title,
          chapter: chapter?.title || 'Paused',
          author: this.book.author || 'AudioScribe',
          isPlaying: false
        });
      }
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
