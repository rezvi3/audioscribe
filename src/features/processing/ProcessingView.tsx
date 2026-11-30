import React from 'react';
import {
  CheckCircle2,
  Circle,
  Disc3,
  Headphones,
  Loader2,
  Pause,
  Play,
  ShieldCheck,
  XCircle
} from 'lucide-react';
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
      <div className="max-w-3xl mx-auto studio-card p-12 text-center space-y-2">
        <h3 className="font-display text-2xl text-[var(--text)]">Pipeline Monitor</h3>
        <p className="text-sm text-[var(--text-muted)]">
          No active synthesis pipeline job. Import a PDF or launch a demo from the Library to monitor
          live 12-stage execution.
        </p>
      </div>
    );
  }

  const isRunning = job.status === 'running';
  const isPaused = job.status === 'paused';
  const isCompleted = job.status === 'completed';

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Job Header Card */}
      <div className="studio-card p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[var(--accent)]">
              {isRunning && <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-ping" />}
              12-Stage Local Neural Pipeline • {job.status.toUpperCase()}
            </div>
            <h2 className="font-display text-3xl text-[var(--text)] mt-1">{book.title}</h2>
            <p className="text-xs font-mono text-[var(--text-muted)] mt-1">
              Compiled segments: {book.completedChunks} / {book.totalChunks}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live Playback Mode Switcher */}
            {!isCompleted && (
              <div className="inline-flex items-center p-1 rounded-xl studio-surface-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChangeSynthesisMode('full')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                    synthesisMode === 'full' ? 'btn-accent' : 'text-[var(--text-muted)]'
                  }`}
                  title="Compiles 100% into one continuous master stream before playing"
                >
                  Full Compile
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSynthesisMode('progressive')}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                    synthesisMode === 'progressive' ? 'btn-accent' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Stream Early
                </button>
              </div>
            )}

            {isRunning && (
              <button
                data-testid="pipeline-pause-btn"
                onClick={() => onPause(job.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-ghost-studio text-xs font-medium"
              >
                <Pause className="w-3.5 h-3.5" /> Pause
              </button>
            )}
            {isPaused && (
              <button
                data-testid="pipeline-resume-btn"
                onClick={() => onResume(job, book)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-accent text-xs font-medium"
              >
                <Play className="w-3.5 h-3.5" /> Resume at #{book.completedChunks + 1}
              </button>
            )}
            {isRunning && (
              <button
                onClick={() => onCancel(job.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-red-400 hover:bg-red-500/10 text-xs font-medium transition"
              >
                <XCircle className="w-3.5 h-3.5" /> Cancel
              </button>
            )}
          </div>
        </div>

        {/* Master Progress Bar */}
        <div className="space-y-2">
          <div className="flex justify-between text-xs font-mono text-[var(--text-secondary)]">
            <span>
              {synthesisMode === 'full' && !isCompleted
                ? 'Full Continuous Master Compilation (Zero Mid-Book Buffering)'
                : 'Overall Pipeline Progress'}
            </span>
            <span data-testid="pipeline-total-progress">{job.totalProgress}%</span>
          </div>
          <div className="relative h-2.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
            <div
              className={`relative h-full transition-all duration-500 overflow-hidden ${
                isCompleted ? 'bg-emerald-500' : 'bg-[var(--accent)] progress-shimmer'
              }`}
              style={{ width: `${job.totalProgress}%` }}
            />
          </div>
        </div>

        {job.errorMessage && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
            Pipeline Error: {job.errorMessage}
          </div>
        )}
      </div>

      {/* Compilation / Playback Status Banner */}
      {book.isReadyForPlayback && (
        <div
          data-testid="progressive-ready-banner"
          className="animate-cascade studio-card p-5 flex flex-wrap items-center justify-between gap-4 border-[var(--border-hover)]"
          style={{ background: 'var(--accent-soft)' }}
        >
          {isCompleted ? (
            <>
              <div className="space-y-1 max-w-xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-400 uppercase tracking-widest">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  100% Continuous Master Ready • Zero Buffering
                </div>
                <div className="text-sm sm:text-base font-medium text-[var(--text)]">
                  All {book.totalChunks} segments compiled into a single uninterrupted 24 kHz master
                  stream. Play smoothly at any speed or download .M4B &amp; .MP3s.
                </div>
              </div>
              <button
                data-testid="open-player-from-pipeline-btn"
                onClick={() => onOpenPlayer(book)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl btn-accent text-sm font-medium shrink-0"
              >
                <Disc3 className="w-4 h-4" />
                Open Continuous Player &amp; Export
              </button>
            </>
          ) : synthesisMode === 'full' ? (
            <>
              <div className="space-y-1 max-w-xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--accent)] uppercase tracking-widest">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Compiling Full Audiobook ({book.completedChunks}/{book.totalChunks} Segments)
                </div>
                <div className="text-sm text-[var(--text)]">
                  Full-compile mode is assembling all chapters first so your audiobook plays
                  continuously start-to-finish without ever pausing mid-sentence.
                </div>
              </div>
              <button
                data-testid="open-player-from-pipeline-btn"
                onClick={() => onChangeSynthesisMode('progressive')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-ghost-studio text-xs font-medium shrink-0"
              >
                <Headphones className="w-3.5 h-3.5 text-[var(--accent)]" />
                Switch to Early Stream
              </button>
            </>
          ) : (
            <>
              <div className="space-y-1 max-w-xl">
                <div className="text-[11px] font-mono text-[var(--accent)] uppercase tracking-widest">
                  Progressive Listening Unlocked
                </div>
                <div className="text-sm sm:text-base font-medium text-[var(--text)]">
                  Segment #1 is ready! Start listening now while remaining chapters compile in the
                  background.
                </div>
              </div>
              <button
                data-testid="open-player-from-pipeline-btn"
                onClick={() => onOpenPlayer(book)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-accent text-sm font-medium shrink-0"
              >
                <Headphones className="w-4 h-4" />
                Listen Live Now
              </button>
            </>
          )}
        </div>
      )}

      {/* 12-Stage Detailed Checklist */}
      <div
        className="studio-card divide-y overflow-hidden"
        style={{ borderColor: 'var(--border)' }}
      >
        {job.stages.map((stage, idx) => {
          const active = stage.status === 'running';
          return (
            <div
              key={stage.id}
              style={{ borderColor: 'var(--border)' }}
              className={`px-5 py-3.5 flex items-center justify-between gap-4 transition-colors ${
                active ? 'bg-[var(--accent-soft)]' : ''
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {stage.status === 'completed' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : active ? (
                  <Loader2 className="w-4 h-4 text-[var(--accent)] animate-spin shrink-0" />
                ) : stage.status === 'failed' ? (
                  <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-[var(--text-muted)] opacity-40 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text)]">
                    <span className="text-xs font-mono text-[var(--text-muted)] mr-2.5">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {stage.name}
                  </div>
                  {stage.detail && (
                    <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                      {stage.detail}
                    </p>
                  )}
                </div>
              </div>

              <span className="text-xs font-mono text-[var(--text-muted)] shrink-0">
                {stage.progress}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
