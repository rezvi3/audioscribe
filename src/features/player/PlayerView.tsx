import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  BookmarkPlus,
  Download,
  FastForward,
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

const RATES = [0.75, 1.0, 1.25, 1.5, 2.0];

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export const PlayerView: React.FC<PlayerViewProps> = ({ book }) => {
  const [snap, setSnap] = useState<PlayerSnapshot>(() => playerController.getSnapshot());
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [tab, setTab] = useState<'transcript' | 'chapters' | 'bookmarks'>('transcript');
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const activeChunkRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    return playerController.subscribe(setSnap);
  }, []);

  useEffect(() => {
    return workerClient.onExportProgress((_fmt, progress) => {
      setExportStatus(`Saving audio (${progress}%)...`);
    });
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

  useEffect(() => {
    if (snap.isPlaying && activeChunkRef.current) {
      activeChunkRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [snap.chunkIndex, snap.isPlaying]);

  if (!book) {
    return (
      <div className="max-w-md mx-auto studio-card p-8 text-center space-y-2">
        <h2 className="text-base font-semibold text-[var(--text)]">No Book Selected</h2>
        <p className="text-xs text-[var(--text-muted)]">
          Pick an audiobook from your Library to listen or download.
        </p>
      </div>
    );
  }

  const activeBook = snap.book?.id === book.id ? snap.book : book;
  const readyCount = activeBook.chunks.filter(c => c.status === 'ready').length;

  const cycleSpeed = () => {
    const idx = RATES.indexOf(snap.playbackRate);
    const next = RATES[(idx + 1) % RATES.length];
    playerController.setPlaybackRate(next);
  };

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
    setTab('bookmarks');
  };

  const handleDeleteBookmark = async (id: string) => {
    await storage.deleteBookmark(id);
    setBookmarks(await storage.getBookmarks(activeBook.id));
  };

  const handleExportM4b = async () => {
    setExportBusy('m4b');
    setExportError(null);
    setExportStatus('Creating .M4B...');
    try {
      const res = await workerClient.exportM4b(activeBook.id);
      await saveOrShareExportedFile(res.fileName, 'audio/mp4', res.buffer);
      setExportStatus(`Saved ${res.fileName}`);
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
    setExportStatus('Creating .MP3...');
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
    <div className="max-w-2xl mx-auto space-y-5 pb-6">
      {/* Clean Aligned Player Card */}
      <div className="studio-card p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-4">
          <BookCoverArt
            title={activeBook.title}
            languages={
              activeBook.detectedLanguages.length > 0 ? activeBook.detectedLanguages : ['en']
            }
            size="md"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-[var(--accent)] truncate">
              {snap.currentChapter?.title || 'Chapter 1'}
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[var(--text)] truncate mt-0.5">
              {activeBook.title}
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
              {snap.isContinuousMaster
                ? 'Continuous Master (Zero Buffering)'
                : `Part ${snap.chunkIndex + 1} of ${activeBook.chunks.length}`}
            </p>
          </div>
        </div>

        {/* Scrubber */}
        <div className="space-y-1">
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
          <div className="flex justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
            <span>{fmtSec(snap.chunkOffsetSec)}</span>
            <span>
              {snap.waitingForSynthesis ? 'Loading...' : fmtSec(snap.chunkDurationSec)}
            </span>
          </div>
        </div>

        {/* Symmetrical Transport Row */}
        <div className="flex items-center justify-between sm:justify-center sm:gap-5 px-1">
          <button
            type="button"
            onClick={cycleSpeed}
            className="w-11 h-10 rounded-xl btn-ghost-studio text-xs font-semibold tabular-nums"
            title="Playback speed"
          >
            {snap.playbackRate}x
          </button>

          <button
            type="button"
            onClick={() => void playerController.prevChunk()}
            className="w-10 h-10 rounded-full btn-ghost-studio flex items-center justify-center"
            aria-label="Previous"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void playerController.seekRelative(-15)}
            className="w-10 h-10 rounded-full btn-ghost-studio flex items-center justify-center"
            aria-label="Rewind 15s"
          >
            <Rewind className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="player-play-pause-btn"
            onClick={() => void playerController.togglePlayPause()}
            className="w-14 h-14 rounded-full btn-accent flex items-center justify-center shadow-lg shrink-0"
            aria-label={snap.isPlaying ? 'Pause' : 'Play'}
          >
            {snap.isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => void playerController.seekRelative(15)}
            className="w-10 h-10 rounded-full btn-ghost-studio flex items-center justify-center"
            aria-label="Forward 15s"
          >
            <FastForward className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void playerController.nextChunk()}
            className="w-10 h-10 rounded-full btn-ghost-studio flex items-center justify-center"
            aria-label="Next"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                snap.sleepTimerRemainingSec > 0
                  ? playerController.clearSleepTimer()
                  : playerController.setSleepTimer(15)
              }
              className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs ${
                snap.sleepTimerRemainingSec > 0 ? 'btn-accent' : 'btn-ghost-studio'
              }`}
              title="15m Sleep Timer"
            >
              <Moon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleAddBookmark()}
              className="w-10 h-10 rounded-xl btn-ghost-studio flex items-center justify-center"
              title="Bookmark"
            >
              <BookmarkPlus className="w-4 h-4 text-[var(--accent)]" />
            </button>
          </div>
        </div>

        {/* Clean 2-Button Download Row */}
        <div
          className="grid grid-cols-2 gap-2.5 pt-4 border-t"
          style={{ borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            data-testid="export-m4b-btn"
            onClick={() => void handleExportM4b()}
            disabled={exportBusy !== null || readyCount === 0}
            className="h-10 rounded-xl btn-accent inline-flex items-center justify-center gap-2 text-xs disabled:opacity-50"
          >
            {exportBusy === 'm4b' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            Save .M4B Book
          </button>

          <button
            type="button"
            data-testid="export-mp3-zip-btn"
            onClick={() => void handleExportMp3Zip(undefined)}
            disabled={exportBusy !== null || readyCount === 0}
            className="h-10 rounded-xl btn-ghost-studio inline-flex items-center justify-center gap-2 text-xs disabled:opacity-50"
          >
            {exportBusy === 'mp3-zip' ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
            ) : (
              <Download className="w-4 h-4 text-[var(--accent)]" />
            )}
            Save Chapter .MP3s
          </button>
        </div>

        {exportStatus && (
          <div
            data-testid="export-status-banner"
            className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-center text-emerald-400"
          >
            {exportStatus}
          </div>
        )}
        {exportError && (
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-center text-red-400">
            {exportError}
          </div>
        )}
      </div>

      {/* Single Clean Segmented Switcher: Transcript | Chapters | Bookmarks */}
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl studio-surface-2">
          <button
            type="button"
            onClick={() => setTab('transcript')}
            className={`h-9 rounded-lg text-xs font-medium transition ${
              tab === 'transcript' ? 'btn-accent' : 'text-[var(--text-muted)]'
            }`}
          >
            Text
          </button>
          <button
            type="button"
            onClick={() => setTab('chapters')}
            className={`h-9 rounded-lg text-xs font-medium transition ${
              tab === 'chapters' ? 'btn-accent' : 'text-[var(--text-muted)]'
            }`}
          >
            Chapters ({activeBook.chapters.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('bookmarks')}
            className={`h-9 rounded-lg text-xs font-medium transition ${
              tab === 'bookmarks' ? 'btn-accent' : 'text-[var(--text-muted)]'
            }`}
          >
            Saved ({bookmarks.length})
          </button>
        </div>

        <div className="studio-card p-3 space-y-2 max-h-[380px] overflow-y-auto">
          {tab === 'transcript' &&
            activeBook.chunks.map(chunk => {
              const isCurrent = chunk.index === snap.chunkIndex;
              const isReady = chunk.status === 'ready';
              return (
                <button
                  key={chunk.id}
                  ref={isCurrent ? activeChunkRef : null}
                  disabled={!isReady}
                  onClick={() => void playerController.jumpToChunk(chunk.index, 0)}
                  className={`w-full text-left p-3 rounded-xl border transition ${
                    isCurrent
                      ? 'border-[var(--border-hover)] bg-[var(--accent-soft)]'
                      : isReady
                      ? 'border-transparent hover:bg-[var(--surface-2)]'
                      : 'border-transparent opacity-40 cursor-not-allowed'
                  }`}
                >
                  <p className="text-sm text-[var(--text)] leading-relaxed">{chunk.originalText}</p>
                </button>
              );
            })}

          {tab === 'chapters' &&
            activeBook.chapters.map(ch => {
              const isCurrent = snap.currentChapter?.index === ch.index;
              return (
                <div
                  key={ch.id}
                  className={`flex items-center justify-between gap-2 p-3 rounded-xl transition ${
                    isCurrent ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-2)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void playerController.jumpToChapter(ch.index)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-sm font-medium text-[var(--text)] truncate">
                      {ch.title}
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">Page {ch.startPage}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportMp3Zip(ch.index)}
                    disabled={exportBusy !== null}
                    className="h-8 px-2.5 rounded-lg btn-ghost-studio text-xs text-[var(--accent)] shrink-0"
                  >
                    .mp3
                  </button>
                </div>
              );
            })}

          {tab === 'bookmarks' &&
            (bookmarks.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] text-center py-6">
                No saved spots yet.
              </p>
            ) : (
              bookmarks.map(bm => (
                <div
                  key={bm.id}
                  className="p-3 rounded-xl hover:bg-[var(--surface-2)] flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => void playerController.jumpToChunk(bm.chunkIndex, bm.offsetSec)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
                      <BookmarkIcon className="w-3.5 h-3.5" />
                      {bm.chapterTitle} • {fmtSec(bm.offsetSec)}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                      {bm.excerpt}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteBookmark(bm.id)}
                    className="p-1.5 text-[var(--text-muted)] hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            ))}
        </div>
      </div>
    </div>
  );
};
