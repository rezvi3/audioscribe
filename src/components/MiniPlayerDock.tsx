import React, { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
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
    <div className="fixed bottom-16 md:bottom-4 left-3 right-3 md:left-64 md:right-6 z-40 pointer-events-none flex justify-center">
      <div
        className="pointer-events-auto studio-card w-full max-w-2xl px-3.5 py-2.5 shadow-xl overflow-hidden"
        style={{ backgroundColor: 'var(--bg-elevated)' }}
      >
        <div className="absolute top-0 inset-x-0 h-[2px] bg-[var(--surface-2)]">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExpandPlayer}
            className="flex items-center gap-3 min-w-0 flex-1 text-left"
          >
            <BookCoverArt
              title={snap.book.title}
              languages={snap.book.detectedLanguages}
              size="sm"
            />
            <div className="min-w-0">
              <div className="text-sm font-medium text-[var(--text)] truncate">
                {snap.book.title}
              </div>
              <div className="text-xs text-[var(--text-muted)] truncate">
                {snap.currentChapter?.title || 'Tap to open player'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => void playerController.togglePlayPause()}
            className="w-10 h-10 rounded-full btn-accent flex items-center justify-center shrink-0"
            aria-label={snap.isPlaying ? 'Pause' : 'Play'}
          >
            {snap.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
