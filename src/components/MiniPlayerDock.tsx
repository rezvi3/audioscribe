import React, { useEffect, useState } from 'react';
import { FastForward, Maximize2, Pause, Play, Rewind } from 'lucide-react';
import { PlayerSnapshot, playerController } from '../core/audio/player';
import { BookCoverArt } from './BookCoverArt';

interface MiniPlayerDockProps {
  visible: boolean;
  onExpandPlayer: () => void;
}

export const MiniPlayerDock: React.FC<MiniPlayerDockProps> = ({ visible, onExpandPlayer }) => {
  const [snap, setSnap] = useState<PlayerSnapshot>(() => playerController.getSnapshot());

  useEffect(() => {
    return playerController.subscribe(setSnap);
  }, []);

  if (!visible || !snap.book) return null;

  const pct =
    snap.chunkDurationSec > 0
      ? Math.min(100, Math.round((snap.chunkOffsetSec / snap.chunkDurationSec) * 100))
      : 0;

  return (
    <div className="fixed bottom-16 md:bottom-5 left-3 right-3 md:left-72 md:right-8 z-40 pointer-events-none flex justify-center">
      <div className="pointer-events-auto animate-dock-rise w-full max-w-3xl studio-card shadow-2xl px-4 py-3 border border-[var(--border-hover)]">
        {/* Progress hairline */}
        <div className="absolute top-0 inset-x-0 h-[2px] bg-[var(--surface-2)]">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            onClick={onExpandPlayer}
            className="flex items-center gap-3 min-w-0 text-left group"
          >
            <BookCoverArt
              title={snap.book.title}
              languages={snap.book.detectedLanguages}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {snap.isPlaying && (
                  <span className="inline-flex items-end gap-0.5 h-3" aria-hidden="true">
                    <span className="w-0.5 h-3 bg-[var(--accent)] eq-bar" />
                    <span
                      className="w-0.5 h-3 bg-[var(--accent)] eq-bar"
                      style={{ animationDelay: '0.2s' }}
                    />
                    <span
                      className="w-0.5 h-3 bg-[var(--accent)] eq-bar"
                      style={{ animationDelay: '0.4s' }}
                    />
                  </span>
                )}
                <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)] truncate">
                  {snap.currentChapter?.title || 'Now Playing'}
                </span>
              </div>
              <div className="text-sm font-medium text-[var(--text)] truncate group-hover:underline">
                {snap.book.title}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => void playerController.seekRelative(-15)}
              className="hidden sm:flex p-2 rounded-full btn-ghost-studio"
              title="Rewind 15s"
            >
              <Rewind className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => void playerController.togglePlayPause()}
              className="w-10 h-10 rounded-full btn-accent flex items-center justify-center"
              aria-label={snap.isPlaying ? 'Pause' : 'Play'}
            >
              {snap.isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" />
              )}
            </button>

            <button
              onClick={() => void playerController.seekRelative(15)}
              className="hidden sm:flex p-2 rounded-full btn-ghost-studio"
              title="Forward 15s"
            >
              <FastForward className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={onExpandPlayer}
              className="p-2 rounded-xl btn-ghost-studio text-xs font-medium inline-flex items-center gap-1.5"
              title="Open Full Studio Player"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Studio</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
