import React from 'react';
import {
  CheckCircle2,
  Circle,
  Headphones,
  Loader2,
  Pause,
  Play,
  XCircle
} from 'lucide-react';
import { Book, PipelineJob } from '../../core/types';

interface ProcessingViewProps {
  job: PipelineJob | null;
  book: Book | null;
  onPause: (jobId: string) => void;
  onResume: (job: PipelineJob, book: Book) => void;
  onCancel: (jobId: string) => void;
  onOpenPlayer: (book: Book) => void;
}

export const ProcessingView: React.FC<ProcessingViewProps> = ({
  job,
  book,
  onPause,
  onResume,
  onCancel,
  onOpenPlayer
}) => {
  if (!job || !book) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-paper-200 p-10 text-center">
        <p className="text-sm text-ink-500">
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
      <div className="bg-white rounded-2xl border border-paper-300 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-amber-700">
              12-Stage Local Neural Pipeline • {job.status.toUpperCase()}
            </div>
            <h2 className="text-2xl font-semibold text-ink-900 mt-0.5">{book.title}</h2>
            <p className="text-xs text-ink-500 mt-1">
              Checkpointed chunks: {book.completedChunks} / {book.totalChunks}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isRunning && (
              <button
                data-testid="pipeline-pause-btn"
                onClick={() => onPause(job.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-paper-200 hover:bg-paper-300 text-ink-800 text-xs font-medium transition"
              >
                <Pause className="w-3.5 h-3.5" /> Pause
              </button>
            )}
            {isPaused && (
              <button
                data-testid="pipeline-resume-btn"
                onClick={() => onResume(job, book)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium transition"
              >
                <Play className="w-3.5 h-3.5" /> Resume from Chunk #{book.completedChunks + 1}
              </button>
            )}
            {isRunning && (
              <button
                onClick={() => onCancel(job.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-red-700 hover:bg-red-50 text-xs font-medium transition"
              >
                <XCircle className="w-3.5 h-3.5" /> Cancel
              </button>
            )}
          </div>
        </div>

        {/* Master Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-medium text-ink-700">
            <span>Overall Pipeline Progress</span>
            <span data-testid="pipeline-total-progress">{job.totalProgress}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-paper-200 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                isCompleted ? 'bg-emerald-600' : 'bg-amber-600'
              }`}
              style={{ width: `${job.totalProgress}%` }}
            />
          </div>
        </div>

        {job.errorMessage && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            Pipeline Error: {job.errorMessage}
          </div>
        )}
      </div>

      {/* Progressive Playback Ready Banner */}
      {book.isReadyForPlayback && (
        <div
          data-testid="progressive-ready-banner"
          className="bg-ink-900 text-paper-50 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-md"
        >
          <div className="space-y-0.5">
            <div className="text-xs font-mono text-amber-400 uppercase tracking-wider">
              {isCompleted ? 'Audiobook Complete' : 'Progressive Listening Ready'}
            </div>
            <div className="text-base font-medium">
              {isCompleted
                ? `All ${book.totalChunks} chunks synthesized — listen now or export M4B & MP3s.`
                : `Chunk #1 is ready! Start listening immediately while remaining chapters synthesize in the background.`}
            </div>
          </div>

          <button
            data-testid="open-player-from-pipeline-btn"
            onClick={() => onOpenPlayer(book)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition shrink-0"
          >
            <Headphones className="w-4 h-4" />
            {isCompleted ? 'Open Player & Export' : 'Listen Live Now'}
          </button>
        </div>
      )}

      {/* 12-Stage Detailed Checklist */}
      <div className="bg-white rounded-2xl border border-paper-200 divide-y divide-paper-200 overflow-hidden">
        {job.stages.map((stage, idx) => (
          <div key={stage.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {stage.status === 'completed' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : stage.status === 'running' ? (
                <Loader2 className="w-4 h-4 text-amber-600 animate-spin shrink-0" />
              ) : stage.status === 'failed' ? (
                <XCircle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <Circle className="w-4 h-4 text-paper-300 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-sm font-medium text-ink-900">
                  <span className="text-xs font-mono text-ink-400 mr-2">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  {stage.name}
                </div>
                {stage.detail && (
                  <p className="text-xs text-ink-500 truncate mt-0.5">{stage.detail}</p>
                )}
              </div>
            </div>

            <span className="text-xs font-mono text-ink-500 shrink-0">{stage.progress}%</span>
          </div>
        ))}
      </div>
    </div>
  );
};
