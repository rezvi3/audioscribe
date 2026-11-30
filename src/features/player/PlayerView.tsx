import React, { useEffect, useState } from 'react';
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

  if (!book) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-paper-200 p-10 text-center">
        <p className="text-sm text-ink-500">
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
      {/* Top Player Transport & Metadata Card */}
      <div className="bg-ink-900 text-paper-50 rounded-2xl p-6 shadow-xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-mono text-amber-400 uppercase tracking-wider">
              {snap.currentChapter?.title || 'Chapter 1'}
            </div>
            <h2 className="text-2xl font-semibold mt-0.5">{activeBook.title}</h2>
            <p className="text-xs text-ink-400 mt-0.5">
              {activeBook.author} • Chunk {snap.chunkIndex + 1} of {activeBook.chunks.length} (
              {readyCount} ready)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Speed Selector */}
            <div className="flex items-center bg-ink-800 rounded-xl p-1">
              {RATES.map(r => (
                <button
                  key={r}
                  onClick={() => playerController.setPlaybackRate(r)}
                  className={`px-2 py-1 rounded-lg text-xs font-mono transition ${
                    snap.playbackRate === r
                      ? 'bg-amber-600 text-white font-semibold'
                      : 'text-ink-400 hover:text-paper-100'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>

            {/* Sleep Timer */}
            <button
              onClick={() =>
                snap.sleepTimerRemainingSec > 0
                  ? playerController.clearSleepTimer()
                  : playerController.setSleepTimer(15)
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                snap.sleepTimerRemainingSec > 0
                  ? 'bg-amber-600 text-white'
                  : 'bg-ink-800 text-ink-400 hover:text-paper-100'
              }`}
              title="15-minute Sleep Timer"
            >
              <Moon className="w-3.5 h-3.5" />
              {snap.sleepTimerRemainingSec > 0 ? fmtSec(snap.sleepTimerRemainingSec) : 'Sleep'}
            </button>

            <button
              onClick={handleAddBookmark}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-ink-800 hover:bg-ink-700 text-paper-100 text-xs font-medium transition"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-amber-400" />
              Bookmark
            </button>
          </div>
        </div>

        {/* Chunk Scrubber */}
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
            className="w-full accent-amber-600 cursor-pointer"
          />
          <div className="flex justify-between text-xs font-mono text-ink-400">
            <span>{fmtSec(snap.chunkOffsetSec)}</span>
            <span>
              {snap.waitingForSynthesis
                ? 'Synthesizing next chunk...'
                : fmtSec(snap.chunkDurationSec)}
            </span>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={() => void playerController.prevChunk()}
            className="p-2.5 rounded-full bg-ink-800 hover:bg-ink-700 text-paper-100 transition"
            title="Previous Segment"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            onClick={() => void playerController.seekRelative(-15)}
            className="p-2.5 rounded-full bg-ink-800 hover:bg-ink-700 text-paper-100 transition"
            title="Rewind 15s"
          >
            <Rewind className="w-4 h-4" />
          </button>
          <button
            data-testid="player-play-pause-btn"
            onClick={() => void playerController.togglePlayPause()}
            className="w-14 h-14 rounded-full bg-amber-600 hover:bg-amber-700 text-white flex items-center justify-center shadow-lg transition"
          >
            {snap.isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
          </button>
          <button
            onClick={() => void playerController.seekRelative(15)}
            className="p-2.5 rounded-full bg-ink-800 hover:bg-ink-700 text-paper-100 transition"
            title="Forward 15s"
          >
            <FastForward className="w-4 h-4" />
          </button>
          <button
            onClick={() => void playerController.nextChunk()}
            className="p-2.5 rounded-full bg-ink-800 hover:bg-ink-700 text-paper-100 transition"
            title="Next Segment"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Content Split: Synchronized Transcript + Chapters / Export / Bookmarks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Synchronized Transcript */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-paper-300 p-5 space-y-3 max-h-[540px] overflow-y-auto">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-500">
            Interactive Synchronized Transcript (Click Any Segment to Play)
          </div>
          {activeBook.chunks.map(chunk => {
            const isCurrent = chunk.index === snap.chunkIndex;
            const isReady = chunk.status === 'ready';
            return (
              <button
                key={chunk.id}
                disabled={!isReady}
                onClick={() => void playerController.jumpToChunk(chunk.index, 0)}
                className={`w-full text-left p-3.5 rounded-xl border transition ${
                  isCurrent
                    ? 'bg-amber-50 border-amber-500 shadow-sm'
                    : isReady
                    ? 'bg-paper-50/50 border-paper-200 hover:border-paper-300'
                    : 'bg-paper-100/40 border-paper-200 opacity-50 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-ink-400 mb-1">
                  <span>
                    #{chunk.index + 1} • {chunk.language === 'bn' ? 'বাংলা' : 'EN'} • p.
                    {chunk.pageNumber}
                  </span>
                  <span>
                    {isReady ? `${(chunk.durationMs / 1000).toFixed(1)}s` : chunk.status}
                  </span>
                </div>
                <p className="text-sm text-ink-900 leading-relaxed">{chunk.originalText}</p>
              </button>
            );
          })}
        </div>

        {/* Right Utility Column: Export M4B & MP3 / Chapters / Bookmarks */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-paper-300 p-5 space-y-4 h-fit">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-paper-100">
            <button
              onClick={() => setSidePanel('export')}
              className={`py-1.5 rounded-lg text-xs font-medium transition ${
                sidePanel === 'export' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'
              }`}
            >
              Export Audio
            </button>
            <button
              onClick={() => setSidePanel('chapters')}
              className={`py-1.5 rounded-lg text-xs font-medium transition ${
                sidePanel === 'chapters' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'
              }`}
            >
              Chapters ({activeBook.chapters.length})
            </button>
            <button
              onClick={() => setSidePanel('bookmarks')}
              className={`py-1.5 rounded-lg text-xs font-medium transition ${
                sidePanel === 'bookmarks' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'
              }`}
            >
              Bookmarks ({bookmarks.length})
            </button>
          </div>

          {sidePanel === 'export' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-paper-50 border border-paper-200 space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-sm text-ink-900">
                  <FileAudio className="w-4 h-4 text-amber-600" />
                  M4B Audiobook with Chapter Markers
                </div>
                <p className="text-xs text-ink-500 leading-relaxed">
                  Single `.m4b` container (AAC-LC 64 kbps) with embedded chapter titles &amp;
                  timestamps for Apple Books, Smart AudioBook Player, VLC, and Voice.
                </p>
                <button
                  data-testid="export-m4b-btn"
                  onClick={handleExportM4b}
                  disabled={exportBusy !== null || readyCount === 0}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-ink-900 hover:bg-ink-800 text-paper-50 text-xs font-medium transition disabled:opacity-50"
                >
                  {exportBusy === 'm4b' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  Download Full .M4B Audiobook
                </button>
              </div>

              <div className="p-4 rounded-xl bg-paper-50 border border-paper-200 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-sm text-ink-900">
                  <FileArchive className="w-4 h-4 text-amber-600" />
                  Per-Chapter MP3s (ID3v2 Tagged)
                </div>
                <button
                  data-testid="export-mp3-zip-btn"
                  onClick={() => handleExportMp3Zip(undefined)}
                  disabled={exportBusy !== null || readyCount === 0}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium transition disabled:opacity-50"
                >
                  {exportBusy === 'mp3-zip' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileArchive className="w-4 h-4" />
                  )}
                  Download All Chapters (.ZIP of MP3s)
                </button>

                <div className="space-y-1.5 pt-1 max-h-48 overflow-y-auto">
                  {activeBook.chapters.map(ch => (
                    <div
                      key={ch.id}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-white border border-paper-200"
                    >
                      <span className="truncate text-ink-800">{ch.title}</span>
                      <button
                        onClick={() => handleExportMp3Zip(ch.index)}
                        disabled={exportBusy !== null}
                        className="text-amber-700 hover:underline font-medium shrink-0"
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
                  className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
                >
                  {exportStatus}
                </div>
              )}
              {exportError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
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
                    className={`w-full text-left p-3 rounded-xl border text-sm transition ${
                      isCurrent
                        ? 'bg-ink-900 text-paper-50 border-ink-900'
                        : 'bg-paper-50 hover:bg-paper-100 border-paper-200 text-ink-800'
                    }`}
                  >
                    <div className="font-medium truncate">{ch.title}</div>
                    <div className="text-[11px] opacity-75 mt-0.5">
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
                <p className="text-xs text-ink-500 text-center py-6">
                  No bookmarks saved yet. Click Bookmark in the player bar to save your spot.
                </p>
              ) : (
                bookmarks.map(bm => (
                  <div
                    key={bm.id}
                    className="p-3 rounded-xl bg-paper-50 border border-paper-200 flex items-start justify-between gap-2"
                  >
                    <button
                      onClick={() => void playerController.jumpToChunk(bm.chunkIndex, bm.offsetSec)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
                        <BookmarkIcon className="w-3 h-3" />
                        {bm.chapterTitle} ({fmtSec(bm.offsetSec)})
                      </div>
                      <p className="text-xs text-ink-700 truncate mt-1">{bm.excerpt}</p>
                    </button>
                    <button
                      onClick={() => void handleDeleteBookmark(bm.id)}
                      className="p-1 text-ink-400 hover:text-red-600"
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
