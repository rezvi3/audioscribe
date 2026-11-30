import React from 'react';
import {
  BookOpen,
  Clock,
  FilePlus2,
  Headphones,
  Play,
  SlidersHorizontal,
  Sparkles,
  Trash2
} from 'lucide-react';
import { Book } from '../../core/types';

interface LibraryViewProps {
  books: Book[];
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
  onOpenImport,
  onListenBook,
  onPrepBook,
  onResumeBook,
  onDeleteBook,
  onLaunchDemo
}) => {
  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-semibold text-ink-900">Audiobook Library</h2>
          <p className="text-sm text-ink-500 mt-1">
            Private on-device audiobooks with progressive playback, chapter markers, and M4B / MP3 export.
          </p>
        </div>
        <button
          onClick={onOpenImport}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium shadow-sm transition"
        >
          <FilePlus2 className="w-4 h-4" />
          Import PDF or Text
        </button>
      </div>

      {/* Quick Start Bilingual Demo Cards */}
      <div className="bg-paper-100 border border-paper-300 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700">
          <Sparkles className="w-4 h-4" />
          Instant Neural Studio Demos
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            data-testid="demo-en-btn"
            onClick={() => onLaunchDemo('en')}
            className="text-left p-3.5 rounded-xl bg-white hover:border-amber-600 border border-paper-200 transition shadow-sm"
          >
            <div className="text-xs font-mono text-amber-700">ENGLISH • KOKORO-82M</div>
            <div className="font-medium text-sm text-ink-900 mt-0.5">
              Action Principles &amp; Relativity
            </div>
            <p className="text-xs text-ink-500 mt-1">
              2 chapters with equations ($E=mc^2$) &amp; M4B chapter export
            </p>
          </button>

          <button
            data-testid="demo-bn-btn"
            onClick={() => onLaunchDemo('bn')}
            className="text-left p-3.5 rounded-xl bg-white hover:border-amber-600 border border-paper-200 transition shadow-sm"
          >
            <div className="text-xs font-mono text-amber-700">বাংলা • META MMS-TTS</div>
            <div className="font-medium text-sm text-ink-900 mt-0.5">
              চিরায়ত বলবিদ্যা ও সংরক্ষণ সূত্র
            </div>
            <p className="text-xs text-ink-500 mt-1">
              বাংলা সংখ্যা, সমীকরণ ও অধ্যায়ভিত্তিক অডিওবুক
            </p>
          </button>

          <button
            data-testid="demo-bilingual-btn"
            onClick={() => onLaunchDemo('bilingual')}
            className="text-left p-3.5 rounded-xl bg-white hover:border-amber-600 border border-paper-200 transition shadow-sm"
          >
            <div className="text-xs font-mono text-amber-700">BILINGUAL • EN + বাংলা</div>
            <div className="font-medium text-sm text-ink-900 mt-0.5">
              Electrodynamics Viva Guide
            </div>
            <p className="text-xs text-ink-500 mt-1">
              Seamless sentence-level switching between Kokoro &amp; MMS-TTS
            </p>
          </button>
        </div>
      </div>

      {books.length === 0 ? (
        <div className="bg-white border border-paper-200 rounded-2xl p-12 text-center space-y-3">
          <BookOpen className="w-10 h-10 mx-auto text-ink-400" />
          <h3 className="text-lg font-medium text-ink-900">Your local library is empty</h3>
          <p className="text-sm text-ink-500 max-w-md mx-auto">
            Upload any English, বাংলা, or bilingual PDF textbook/paper—or click one of the demo cards
            above to hear real local neural synthesis right away.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {books.map(book => {
            const pct =
              book.totalChunks > 0
                ? Math.round((book.completedChunks / book.totalChunks) * 100)
                : 0;

            return (
              <div
                key={book.id}
                data-testid={`book-card-${book.id}`}
                className="bg-white rounded-2xl border border-paper-300 p-5 shadow-sm flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-lg text-ink-900 leading-snug">
                        {book.title}
                      </h3>
                      <p className="text-xs text-ink-500 mt-0.5">
                        {book.author} • {book.chapters.length} ch • {book.pageCount} pg
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(book.detectedLanguages.length > 0
                        ? book.detectedLanguages
                        : [book.languageMode === 'bn' ? 'bn' : 'en']
                      ).map(lang => (
                        <span
                          key={lang}
                          className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-paper-100 border border-paper-300 text-ink-700"
                        >
                          {lang === 'bn' ? 'বাংলা' : 'EN'}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Progress Strip */}
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-xs text-ink-500">
                      <span>
                        {book.isFullyGenerated
                          ? `Complete (${book.totalChunks} chunks)`
                          : `Synthesized ${book.completedChunks}/${book.totalChunks} chunks`}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {formatDuration(book.generatedDurationMs || book.totalDurationMs)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-paper-200 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          book.isFullyGenerated ? 'bg-emerald-600' : 'bg-amber-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-paper-200">
                  <div className="flex items-center gap-2">
                    {book.isReadyForPlayback && (
                      <button
                        data-testid={`listen-btn-${book.id}`}
                        onClick={() => onListenBook(book)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-ink-900 hover:bg-ink-800 text-paper-50 text-xs font-medium transition"
                      >
                        <Headphones className="w-3.5 h-3.5" />
                        Listen &amp; Export
                      </button>
                    )}

                    {!book.isFullyGenerated && (
                      <button
                        onClick={() => onResumeBook(book)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium transition"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {book.completedChunks > 0 ? 'Resume Synthesis' : 'Start Synthesis'}
                      </button>
                    )}

                    <button
                      onClick={() => onPrepBook(book)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-paper-100 hover:bg-paper-200 text-ink-700 text-xs font-medium transition"
                      title="Inspect Chapters & Spoken Text"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Prep
                    </button>
                  </div>

                  <button
                    onClick={() => onDeleteBook(book.id)}
                    className="p-1.5 rounded-lg text-ink-400 hover:text-red-600 hover:bg-red-50 transition"
                    title="Delete Audiobook"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
