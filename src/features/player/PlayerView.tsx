import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  BookmarkPlus,
  Download,
  FastForward,
  FileArchive,
  FileAudio,
  Loader2,
  Moon,
  Pause,
  Play,
  Rewind,
  SkipBack,
  SkipForward,
  Trash2
} from 'lucide-react';
import { Book, Bookmark } from '../../core/types';
import { PlayerSnapshot, playerController } from '../../core/audio/player';
import { storage } from '../../core/storage';
import { workerClient } from '../../workers/workerClient';
import { saveOrShareExportedFile } from '../../native/bridge';
import { BookCoverArt } from '../../components/BookCoverArt';

interface PlayerViewProps {
  book: Book | null;
}

const RATES = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export const PlayerView: React.FC<PlayerViewProps> = ({ book }) => {
  const [snap, setSnap] = useState<PlayerSnapshot>(() => playerController.getSnapshot());
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [sidePanel, setSidePanel] = useState<'chapters' | 'export' | 'bookmarks'>('export');
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const specCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeChunkBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const unsub = playerController.subscribe(setSnap);
    return unsub;
  }, []);

  useEffect(() => {
    const unsubExport = workerClient.onExportProgress((_fmt, progress, detail) => {
      setExportStatus(`${detail} (${progress}%)`);
    });
    return unsubExport;
  }, []);

  useEffect(() => {
    if (!book) return;
    const current = playerController.getBook();
    if (!current || current.id !== book.id) {
      void playerController.loadBook(book, false);
    } else {
      void playerController.updateLiveBook(book);
    }
    void storage.getBookmarks(book.id).then(setBookmarks);
  }, [book]);

  // Smooth auto-scroll active transcript chunk into view when playing
  useEffect(() => {
    if (snap.isPlaying && activeChunkBtnRef.current) {
      activeChunkBtnRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [snap.chunkIndex, snap.isPlaying]);

  // Live Audio-Reactive Spectrum Visualizer Canvas
  useEffect(() => {
    const canvas = specCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bins = new Uint8Array(64);
    const smoothed = new Float32Array(36);
    let raf = 0;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 320;
      const h = canvas.clientHeight || 48;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const hasRealFft = playerController.readFrequencyData(bins);
      const barCount = smoothed.length;
      const gap = 3;
      const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        let target = 0.12;
        if (hasRealFft) {
          const val = bins[Math.min(bins.length - 1, i + 2)] / 255;
          target = Math.max(0.14, val * 0.95);
        } else if (playerController.getSnapshot().isPlaying) {
          target =
            0.25 +
            0.45 * Math.abs(Math.sin(now * 0.006 + i * 0.45)) * Math.sin((i / barCount) * Math.PI);
        } else {
          target = 0.1 + 0.05 * Math.sin(now * 0.002 + i * 0.35);
        }
        smoothed[i] += (target - smoothed[i]) * 0.22;

        const bh = Math.max(4, smoothed[i] * h);
        const x = i * (barW + gap);
        const y = (h - bh) / 2;

        ctx.fillStyle =
          smoothed[i] > 0.25 ? 'rgba(224, 112, 43, 0.92)' : 'rgba(224, 112, 43, 0.36)';
        ctx.beginPath();
        ctx.roundRect(x, y, barW, bh, 999);
        ctx.fill();
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!book) {
    return (
      <div className="max-w-3xl mx-auto studio-card p-12 text-center space-y-2">
        <h3 className="font-display text-2xl text-[var(--text)]">Studio Player &amp; Mastering</h3>
        <p className="text-sm text-[var(--text-muted)]">
          Choose a generated or progressive audiobook from your Library to start listening or export
          M4B &amp; per-chapter MP3s.
        </p>
      </div>
    );
  }

  const activeBook = snap.book?.id === book.id ? snap.book : book;
  const readyCount = activeBook.chunks.filter(c => c.status === 'ready').length;

  const handleAddBookmark = async () => {
    const curChunk = snap.currentChunk;
    const curChapter = snap.currentChapter;
    if (!curChunk) return;
    const bm: Bookmark = {
      id: `bm-${Date.now()}`,
      bookId: activeBook.id,
      chunkIndex: snap.chunkIndex,
      chapterTitle: curChapter?.title || activeBook.title,
      offsetSec: Number(snap.chunkOffsetSec.toFixed(1)),
      excerpt: curChunk.originalText.slice(0, 90),
      createdAt: Date.now()
    };
    await storage.saveBookmark(bm);
    setBookmarks(await storage.getBookmarks(activeBook.id));
    setSidePanel('bookmarks');
  };

  const handleDeleteBookmark = async (id: string) => {
    await storage.deleteBookmark(id);
    setBookmarks(await storage.getBookmarks(activeBook.id));
  };

  const handleExportM4b = async () => {
    setExportBusy('m4b');
    setExportError(null);
    setExportStatus('Initializing AAC & M4B chapter muxer...');
    try {
      const res = await workerClient.exportM4b(activeBook.id);
      await saveOrShareExportedFile(res.fileName, 'audio/mp4', res.buffer);
      setExportStatus(
        `Saved ${res.fileName} (${res.chapterCount} chapter markers, ${res.durationSec}s)`
      );
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : String(err));
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportMp3Zip = async (chapterIndex?: number) => {
    const key = chapterIndex !== undefined ? `mp3-${chapterIndex}` : 'mp3-zip';
    setExportBusy(key);
    setExportError(null);
    setExportStatus('Encoding MP3 audio & UTF-16 ID3v2 chapter tags...');
    try {
      const res = await workerClient.exportChapterMp3s(activeBook.id, chapterIndex);
      await saveOrShareExportedFile(res.fileName, res.mimeType, res.buffer);
      setExportStatus(`Saved ${res.fileName}`);
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : String(err));
    } finally {
      setExportBusy(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-8">
      {/* Studio Transport Deck */}
      <div className="studio-card p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex items-center gap-5 min-w-0">
            <BookCoverArt
              title={activeBook.title}
              languages={
                activeBook.detectedLanguages.length > 0
                  ? activeBook.detectedLanguages
                  : ['en']
              }
              size="lg"
            />
            <div className="min-w-0 space-y-1">
              <div className="text-[11px] font-mono text-[var(--accent)] uppercase tracking-widest truncate">
                {snap.currentChapter?.title || 'Chapter 1'}
              </div>
              <h2 className="font-display text-2xl sm:text-4xl text-[var(--text)] leading-tight truncate">
                {activeBook.title}
              </h2>
              <p className="text-xs font-mono text-[var(--text-muted)]">
                {activeBook.author} • Segment {snap.chunkIndex + 1}/{activeBook.chunks.length}{' '}
                {snap.isContinuousMaster
                  ? '• Continuous Master (Zero Buffering)'
                  : `(${readyCount} ready)`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center studio-surface-2 rounded-xl p-1">
              {RATES.map(r => (
                <button
                  key={r}
                  onClick={() => playerController.setPlaybackRate(r)}
                  className={`px-2 py-1 rounded-lg text-xs font-mono transition-all ${
                    snap.playbackRate === r
                      ? 'btn-accent font-semibold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>

            <button
              onClick={() =>
                snap.sleepTimerRemainingSec > 0
                  ? playerController.clearSleepTimer()
                  : playerController.setSleepTimer(15)
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                snap.sleepTimerRemainingSec > 0 ? 'btn-accent' : 'btn-ghost-studio'
              }`}
              title="15-minute Sleep Timer"
            >
              <Moon className="w-3.5 h-3.5" />
              {snap.sleepTimerRemainingSec > 0 ? fmtSec(snap.sleepTimerRemainingSec) : 'Sleep'}
            </button>

            <button
              onClick={handleAddBookmark}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl btn-ghost-studio text-xs font-medium"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[var(--accent)]" />
              Bookmark
            </button>
          </div>
        </div>

        {/* Live Acoustic Spectrum Visualizer */}
        <div className="px-2">
          <canvas ref={specCanvasRef} className="w-full h-11 block" aria-hidden="true" />
        </div>

        {/* Scrubber */}
        <div className="space-y-1.5">
          <input
            type="range"
            min={0}
            max={Math.max(1, snap.chunkDurationSec)}
            step={0.1}
            value={Math.min(snap.chunkOffsetSec, Math.max(1, snap.chunkDurationSec))}
            onChange={e =>
              void playerController.seekRelative(parseFloat(e.target.value) - snap.chunkOffsetSec)
            }
            className="w-full accent-[var(--accent)] cursor-pointer"
          />
          <div className="flex justify-between text-xs font-mono text-[var(--text-muted)]">
            <span>{fmtSec(snap.chunkOffsetSec)}</span>
            <span>
              {snap.waitingForSynthesis
                ? 'Synthesizing next segment...'
                : fmtSec(snap.chunkDurationSec)}
            </span>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={() => void playerController.prevChunk()}
            className="p-3 rounded-full btn-ghost-studio"
            title="Previous Segment"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            onClick={() => void playerController.seekRelative(-15)}
            className="p-3 rounded-full btn-ghost-studio"
            title="Rewind 15s"
          >
            <Rewind className="w-4 h-4" />
          </button>
          <button
            data-testid="player-play-pause-btn"
            onClick={() => void playerController.togglePlayPause()}
            className="w-16 h-16 rounded-full btn-accent flex items-center justify-center shadow-xl"
          >
            {snap.isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
          </button>
          <button
            onClick={() => void playerController.seekRelative(15)}
            className="p-3 rounded-full btn-ghost-studio"
            title="Forward 15s"
          >
            <FastForward className="w-4 h-4" />
          </button>
          <button
            onClick={() => void playerController.nextChunk()}
            className="p-3 rounded-full btn-ghost-studio"
            title="Next Segment"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Content Split: Synchronized Transcript + Chapters / Export / Bookmarks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Synchronized Transcript */}
        <div className="lg:col-span-7 studio-card p-5 space-y-3 max-h-[540px] overflow-y-auto">
          <div className="text-[11px] font-mono uppercase tracking-widest text-[var(--text-muted)]">
            Synchronized Transcript • Click Any Segment to Jump
          </div>
          {activeBook.chunks.map(chunk => {
            const isCurrent = chunk.index === snap.chunkIndex;
            const isReady = chunk.status === 'ready';
            return (
              <button
                key={chunk.id}
                ref={isCurrent ? activeChunkBtnRef : null}
                disabled={!isReady}
                onClick={() => void playerController.jumpToChunk(chunk.index, 0)}
                className={`w-full text-left p-4 rounded-xl border transition-all duration-300 ${
                  isCurrent
                    ? 'border-[var(--border-hover)] shadow-md scale-[1.005]'
                    : isReady
                    ? 'border-[var(--border)] hover:border-[var(--border-hover)] bg-[var(--surface-2)]/45'
                    : 'border-[var(--border)] opacity-45 cursor-not-allowed'
                }`}
                style={isCurrent ? { background: 'var(--accent-soft)' } : undefined}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)] mb-1">
                  <span className={isCurrent ? 'text-[var(--accent)] font-semibold' : ''}>
                    #{chunk.index + 1} • {chunk.language === 'bn' ? 'বাংলা' : 'EN'} • p.
                    {chunk.pageNumber}
                  </span>
                  <span>
                    {isReady ? `${(chunk.durationMs / 1000).toFixed(1)}s` : chunk.status}
                  </span>
                </div>
                <p className="text-sm text-[var(--text)] leading-relaxed">{chunk.originalText}</p>
              </button>
            );
          })}
        </div>

        {/* Right Utility Column: Export M4B & MP3 / Chapters / Bookmarks */}
        <div className="lg:col-span-5 studio-card p-5 space-y-4 h-fit">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl studio-surface-2">
            <button
              onClick={() => setSidePanel('export')}
              className={`py-1.5 rounded-lg text-xs font-medium transition-all ${
                sidePanel === 'export'
                  ? 'btn-accent shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              Export Audio
            </button>
            <button
              onClick={() => setSidePanel('chapters')}
              className={`py-1.5 rounded-lg text-xs font-medium transition-all ${
                sidePanel === 'chapters'
                  ? 'btn-accent shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              Chapters ({activeBook.chapters.length})
            </button>
            <button
              onClick={() => setSidePanel('bookmarks')}
              className={`py-1.5 rounded-lg text-xs font-medium transition-all ${
                sidePanel === 'bookmarks'
                  ? 'btn-accent shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              Bookmarks ({bookmarks.length})
            </button>
          </div>

          {sidePanel === 'export' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl studio-surface-2 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text)]">
                  <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                  M4B Audiobook with Chapter Markers
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Single `.m4b` container (AAC-LC 64 kbps) with embedded UTF-8 chapter titles &amp;
                  timestamps for Apple Books, Smart AudioBook Player, VLC, and Voice.
                </p>
                <button
                  data-testid="export-m4b-btn"
                  onClick={handleExportM4b}
                  disabled={exportBusy !== null || readyCount === 0}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl btn-accent text-xs font-medium disabled:opacity-50"
                >
                  {exportBusy === 'm4b' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  Download Full .M4B Audiobook
                </button>
              </div>

              <div className="p-4 rounded-xl studio-surface-2 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text)]">
                  <FileArchive className="w-4 h-4 text-[var(--accent)]" />
                  Per-Chapter MP3s (ID3v2 Tagged)
                </div>
                <button
                  data-testid="export-mp3-zip-btn"
                  onClick={() => handleExportMp3Zip(undefined)}
                  disabled={exportBusy !== null || readyCount === 0}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl btn-ghost-studio text-xs font-medium disabled:opacity-50"
                >
                  {exportBusy === 'mp3-zip' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  ) : (
                    <FileArchive className="w-4 h-4 text-[var(--accent)]" />
                  )}
                  Download All Chapters (.ZIP of MP3s)
                </button>

                <div className="space-y-1.5 pt-1 max-h-48 overflow-y-auto">
                  {activeBook.chapters.map(ch => (
                    <div
                      key={ch.id}
                      className="flex items-center justify-between gap-2 text-xs py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)]/60"
                    >
                      <span className="truncate text-[var(--text-secondary)]">{ch.title}</span>
                      <button
                        onClick={() => handleExportMp3Zip(ch.index)}
                        disabled={exportBusy !== null}
                        className="text-[var(--accent)] hover:underline font-mono font-medium shrink-0"
                      >
                        .mp3
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {exportStatus && (
                <div
                  data-testid="export-status-banner"
                  className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400"
                >
                  {exportStatus}
                </div>
              )}
              {exportError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
                  {exportError}
                </div>
              )}
            </div>
          )}

          {sidePanel === 'chapters' && (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {activeBook.chapters.map(ch => {
                const isCurrent = snap.currentChapter?.index === ch.index;
                return (
                  <button
                    key={ch.id}
                    onClick={() => void playerController.jumpToChapter(ch.index)}
                    className={`w-full text-left p-3 rounded-xl text-sm transition-all ${
                      isCurrent
                        ? 'btn-accent'
                        : 'studio-surface-2 hover:border-[var(--border-hover)] text-[var(--text)]'
                    }`}
                  >
                    <div className="font-medium truncate">{ch.title}</div>
                    <div className="text-[11px] font-mono opacity-75 mt-0.5">
                      Pages {ch.startPage}–{ch.endPage} • {ch.chunkIndices.length} segments
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {sidePanel === 'bookmarks' && (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {bookmarks.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-6">
                  No bookmarks saved yet. Click Bookmark in the transport deck to save your spot.
                </p>
              ) : (
                bookmarks.map(bm => (
                  <div
                    key={bm.id}
                    className="p-3 rounded-xl studio-surface-2 flex items-start justify-between gap-2"
                  >
                    <button
                      onClick={() => void playerController.jumpToChunk(bm.chunkIndex, bm.offsetSec)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
                        <BookmarkIcon className="w-3 h-3" />
                        {bm.chapterTitle} ({fmtSec(bm.offsetSec)})
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] truncate mt-1">
                        {bm.excerpt}
                      </p>
                    </button>
                    <button
                      onClick={() => void handleDeleteBookmark(bm.id)}
                      className="p-1 text-[var(--text-muted)] hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
