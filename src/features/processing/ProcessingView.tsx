import React from 'react';
import { CheckCircle2, Headphones, Pause, Play, X } from 'lucide-react';
import { Book, PipelineJob, SynthesisPlaybackMode } from '../../core/types';

interface ProcessingViewProps {
  job: PipelineJob | null;
  book: Book | null;
  synthesisMode: SynthesisPlaybackMode;
  onChangeSynthesisMode: (mode: SynthesisPlaybackMode) => void;
  onPause: (jobId: string) => void;
  onResume: (job: PipelineJob, book: Book) => void;
  onCancel: (jobId: string) => void;
  onOpenPlayer: (book: Book) => void;
}

export const ProcessingView: React.FC<ProcessingViewProps> = ({
  job,
  book,
  synthesisMode,
  onChangeSynthesisMode,
  onPause,
  onResume,
  onCancel,
  onOpenPlayer
}) => {
  if (!job || !book) {
    return (
      <div className="max-w-md mx-auto studio-card p-8 text-center space-y-2">
        <h2 className="text-base font-semibold text-[var(--text)]">No Active Conversion</h2>
        <p className="text-xs text-[var(--text-muted)]">
          Import a PDF from the Library to start creating an audiobook.
        </p>
      </div>
    );
  }

  const isRunning = job.status === 'running';
  const isPaused = job.status === 'paused';
  const isCompleted = job.status === 'completed';

  const activeStage = job.stages.find(s => s.status === 'running');
  const humanStep = isCompleted
    ? 'Audiobook ready'
    : isPaused
    ? `Paused at segment ${book.completedChunks} of ${book.totalChunks}`
    : book.totalChunks > 0 && book.completedChunks > 0
    ? `Creating audio • ${book.completedChunks} of ${book.totalChunks}`
    : activeStage?.detail || activeStage?.name || 'Preparing document...';

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (job.totalProgress / 100) * circumference;

  return (
    <div className="max-w-md mx-auto pt-2 space-y-4">
      <div className="studio-card p-6 sm:p-8 text-center space-y-6">
        {/* Clean SVG Progress Ring */}
        <div className="relative w-32 h-32 mx-auto flex items-center justify-center">
          <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="var(--surface-2)"
              strokeWidth="8"
            />
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={isCompleted ? '#10b981' : 'var(--accent)'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              style={{ transition: 'stroke-dashoffset 0.35s ease' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {isCompleted ? (
              <CheckCircle2 className="w-8 h-8 text-emerald-500" />
            ) : (
              <span
                data-testid="pipeline-total-progress"
                className="text-2xl font-bold text-[var(--text)]"
              >
                {job.totalProgress}%
              </span>
            )}
          </div>
          {isCompleted && (
            <span data-testid="pipeline-total-progress" className="sr-only">
              100%
            </span>
          )}
        </div>

        {/* Title & Single Plain Status Line */}
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-[var(--text)] truncate px-2">{book.title}</h2>
          <p className="text-xs text-[var(--text-muted)]">{humanStep}</p>
        </div>

        {/* Mode Toggle (Full Compile vs Stream Early) */}
        {!isCompleted && (
          <div className="inline-flex p-1 rounded-xl studio-surface-2 text-xs">
            <button
              type="button"
              onClick={() => onChangeSynthesisMode('full')}
              className={`px-3 py-1.5 rounded-lg transition ${
                synthesisMode === 'full' ? 'btn-accent' : 'text-[var(--text-muted)]'
              }`}
            >
              Full Compile
            </button>
            <button
              type="button"
              onClick={() => onChangeSynthesisMode('progressive')}
              className={`px-3 py-1.5 rounded-lg transition ${
                synthesisMode === 'progressive' ? 'btn-accent' : 'text-[var(--text-muted)]'
              }`}
            >
              Stream Early
            </button>
          </div>
        )}

        {job.errorMessage && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
            {job.errorMessage}
          </div>
        )}

        {/* Primary Ready / Action Controls */}
        {book.isReadyForPlayback && (
          <div data-testid="progressive-ready-banner" className="pt-1">
            {isCompleted || synthesisMode === 'progressive' ? (
              <button
                data-testid="open-player-from-pipeline-btn"
                onClick={() => onOpenPlayer(book)}
                className="w-full h-11 rounded-xl btn-accent inline-flex items-center justify-center gap-2 text-sm"
              >
                <Headphones className="w-4 h-4" />
                {isCompleted ? 'Listen Now' : 'Listen While Creating'}
              </button>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                Compiling full audio so playback never pauses mid-book...
                <button
                  type="button"
                  data-testid="open-player-from-pipeline-btn"
                  onClick={() => onOpenPlayer(book)}
                  className="ml-1.5 text-[var(--accent)] hover:underline font-medium"
                >
                  Open early
                </button>
              </p>
            )}
          </div>
        )}

        {/* Pause / Resume / Cancel */}
        {!isCompleted && (
          <div className="flex items-center justify-center gap-2.5 pt-1">
            {isRunning && (
              <button
                data-testid="pipeline-pause-btn"
                onClick={() => onPause(job.id)}
                className="h-9 px-4 rounded-xl btn-ghost-studio inline-flex items-center gap-1.5 text-xs"
              >
                <Pause className="w-3.5 h-3.5" /> Pause
              </button>
            )}
            {isPaused && (
              <button
                data-testid="pipeline-resume-btn"
                onClick={() => onResume(job, book)}
                className="h-9 px-4 rounded-xl btn-accent inline-flex items-center gap-1.5 text-xs"
              >
                <Play className="w-3.5 h-3.5" /> Resume
              </button>
            )}
            {isRunning && (
              <button
                onClick={() => onCancel(job.id)}
                className="h-9 px-3.5 rounded-xl btn-ghost-studio inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-red-400"
              >
                <X className="w-3.5 h-3.5" /> Cancel
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
