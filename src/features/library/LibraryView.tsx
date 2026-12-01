import React from 'react';
import {
  BookOpen,
  CloudDownload,
  Headphones,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2
} from 'lucide-react';
import { Book, ModelStatus, SynthesisPlaybackMode } from '../../core/types';
import { BookCoverArt } from '../../components/BookCoverArt';

interface LibraryViewProps {
  books: Book[];
  modelStatuses: Record<string, ModelStatus>;
  synthesisMode: SynthesisPlaybackMode;
  onChangeSynthesisMode: (mode: SynthesisPlaybackMode) => void;
  onOpenVoiceSetup: () => void;
  onOpenImport: () => void;
  onListenBook: (book: Book) => void;
  onPrepBook: (book: Book) => void;
  onResumeBook: (book: Book) => void;
  onDeleteBook: (bookId: string) => void;
  onLaunchDemo: (preset: 'en' | 'bn' | 'bilingual') => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.round(ms / 1000);
  if (totalSec <= 0) return '—';
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  modelStatuses,
  synthesisMode,
  onChangeSynthesisMode,
  onOpenVoiceSetup,
  onOpenImport,
  onListenBook,
  onPrepBook,
  onResumeBook,
  onDeleteBook,
  onLaunchDemo
}) => {
  const enReady = modelStatuses['kokoro-82m-en-q8']?.state === 'ready';
  const bnReady = modelStatuses['mms-tts-ben-q8']?.state === 'ready';
  const needsVoiceDownload = !enReady || !bnReady;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Clean Page Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">Library</h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            Offline PDF to audiobook studio
          </p>
        </div>

        {books.length > 0 && (
          <span className="px-3 py-1 rounded-full studio-surface-2 text-xs font-medium text-[var(--text-secondary)] shrink-0">
            {books.length} {books.length === 1 ? 'book' : 'books'}
          </span>
        )}
      </div>

      {/* Upfront Essential Offline Voice Banner (shown only until voices are downloaded) */}
      {needsVoiceDownload && (
        <div className="animate-stagger studio-card p-4 flex items-center justify-between gap-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <CloudDownload className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[var(--text)]">
                Essential Offline Voices
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                {!enReady && !bnReady
                  ? 'Download English (89 MB) & বাংলা (37 MB) first for instant offline audio.'
                  : !enReady
                  ? 'English voice pack (89 MB) not installed yet.'
                  : 'বাংলা voice pack (37 MB) not installed yet.'}
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="open-voice-setup-btn"
            onClick={onOpenVoiceSetup}
            className="h-9 px-3.5 rounded-xl bg-[var(--text)] text-[var(--bg)] text-xs font-semibold hover:opacity-90 active:scale-95 transition shrink-0"
          >
            Download
          </button>
        </div>
      )}

      {/* Bookshelf or Clean Empty State */}
      {books.length === 0 ? (
        <div className="animate-stagger studio-card p-8 sm:p-10 text-center space-y-6">
          <div className="space-y-2 max-w-sm mx-auto">
            <div className="w-12 h-12 rounded-2xl mx-auto studio-surface-2 flex items-center justify-center text-[var(--accent)]">
              <BookOpen className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-[var(--text)] pt-1">No audiobooks yet</h2>
            <p className="text-sm text-[var(--text-muted)]">
              Import an English or বাংলা PDF, or try a quick sample below.
            </p>
          </div>

          <div className="flex justify-center">
            <button
              onClick={onOpenImport}
              className="h-11 px-6 rounded-xl btn-accent inline-flex items-center gap-2 text-sm"
            >
              <Plus className="w-4 h-4" />
              Choose PDF File
            </button>
          </div>

          <div className="pt-4 border-t space-y-3" style={{ borderColor: 'var(--border)' }}>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <span>Quick samples:</span>
              <div className="inline-flex p-0.5 rounded-lg studio-surface-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChangeSynthesisMode('full')}
                  className={`px-2.5 py-1 rounded-md transition ${
                    synthesisMode === 'full' ? 'btn-accent' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Full Compile
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSynthesisMode('progressive')}
                  className={`px-2.5 py-1 rounded-md transition ${
                    synthesisMode === 'progressive' ? 'btn-accent' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Stream
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                data-testid="demo-en-btn"
                onClick={() => onLaunchDemo('en')}
                className="h-9 px-3.5 rounded-xl btn-ghost-studio text-xs"
              >
                English Sample
              </button>
              <button
                data-testid="demo-bn-btn"
                onClick={() => onLaunchDemo('bn')}
                className="h-9 px-3.5 rounded-xl btn-ghost-studio text-xs"
              >
                বাংলা Sample
              </button>
              <button
                data-testid="demo-bilingual-btn"
                onClick={() => onLaunchDemo('bilingual')}
                className="h-9 px-3.5 rounded-xl btn-ghost-studio text-xs"
              >
                Bilingual Sample
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {books.map((book, idx) => {
            const pct =
              book.totalChunks > 0
                ? Math.round((book.completedChunks / book.totalChunks) * 100)
                : 0;
            const langs =
              book.detectedLanguages.length > 0
                ? book.detectedLanguages
                : [book.languageMode === 'bn' ? ('bn' as const) : ('en' as const)];

            return (
              <article
                key={book.id}
                data-testid={`book-card-${book.id}`}
                style={{ ['--i' as string]: idx }}
                className="animate-stagger studio-card studio-card-interactive p-4 flex flex-col justify-between gap-4"
              >
                <div className="flex items-center gap-3.5">
                  <BookCoverArt title={book.title} languages={langs} size="sm" />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-sm text-[var(--text)] truncate">
                      {book.title}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                      {book.chapters.length} ch •{' '}
                      {formatDuration(book.generatedDurationMs || book.totalDurationMs)}
                    </p>
                    <div className="mt-2 h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          book.isFullyGenerated ? 'bg-emerald-500' : 'bg-[var(--accent)]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center justify-between gap-2 pt-3 border-t"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-2">
                    {book.isReadyForPlayback && (
                      <button
                        data-testid={`listen-btn-${book.id}`}
                        onClick={() => onListenBook(book)}
                        className="h-9 px-3.5 rounded-xl btn-accent inline-flex items-center gap-1.5 text-xs"
                      >
                        <Headphones className="w-3.5 h-3.5" />
                        Listen
                      </button>
                    )}

                    {!book.isFullyGenerated && (
                      <button
                        onClick={() => onResumeBook(book)}
                        className="h-9 px-3 rounded-xl btn-ghost-studio inline-flex items-center gap-1.5 text-xs"
                      >
                        <Play className="w-3.5 h-3.5 text-[var(--accent)]" />
                        {book.completedChunks > 0 ? 'Resume' : 'Start'}
                      </button>
                    )}

                    <button
                      onClick={() => onPrepBook(book)}
                      className="h-9 px-2.5 rounded-xl btn-ghost-studio inline-flex items-center gap-1 text-xs text-[var(--text-secondary)]"
                      title="Edit text"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  </div>

                  <button
                    onClick={() => onDeleteBook(book.id)}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 transition"
                    aria-label="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
