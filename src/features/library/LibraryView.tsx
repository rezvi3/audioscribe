import React from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Clock,
  FilePlus2,
  Headphones,
  Play,
  SlidersHorizontal,
  Sparkles,
  Trash2
} from 'lucide-react';
import { Book, SynthesisPlaybackMode } from '../../core/types';
import { BookCoverArt } from '../../components/BookCoverArt';

interface LibraryViewProps {
  books: Book[];
  synthesisMode: SynthesisPlaybackMode;
  onChangeSynthesisMode: (mode: SynthesisPlaybackMode) => void;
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
  synthesisMode,
  onChangeSynthesisMode,
  onOpenImport,
  onListenBook,
  onPrepBook,
  onResumeBook,
  onDeleteBook,
  onLaunchDemo
}) => {
  const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';

  return (
    <div className="max-w-6xl mx-auto space-y-9">
      {/* Editorial Studio Masthead */}
      <section className="studio-card p-6 sm:p-9 grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full studio-surface-2 text-[11px] font-mono uppercase tracking-widest text-[var(--accent)]">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" />
            100% On-Device WebAssembly • Zero Cloud
          </div>

          <h2 className="font-display text-4xl sm:text-5xl leading-[1.06] text-[var(--text)]">
            Turn equations, papers &amp; <span className="font-bn font-semibold text-[0.82em]">বাংলা</span> prose into{' '}
            <em className="text-[var(--accent)]">living voice.</em>
          </h2>

          <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed max-w-xl">
            Drop any textbook, two-column research paper, or bilingual viva guide. AudioScribe
            reconstructs reading geometry, verbalizes mathematics, synthesizes expressive English
            &amp; বাংলা neural speech on your CPU, and masters chaptered <strong>.M4B</strong> &amp;{' '}
            <strong>.MP3</strong> audiobooks.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl btn-accent text-sm font-medium"
            >
              <FilePlus2 className="w-4 h-4" />
              Import PDF or Notes
            </button>

            <button
              onClick={() => onLaunchDemo('bilingual')}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl btn-ghost-studio text-sm font-medium"
            >
              <Sparkles className="w-4 h-4 text-[var(--accent)]" />
              Try Bilingual Live Demo
              <ArrowUpRight className="w-4 h-4 opacity-70" />
            </button>
          </div>
        </div>

        {/* Visual Showcase Artwork Panel (Canva Studio Banner + Live Metrics) */}
        <div className="lg:col-span-5 space-y-3">
          <div className="relative rounded-2xl overflow-hidden border border-[var(--border)] shadow-xl group aspect-[16/9] bg-[#12100E]">
            <img
              src={`${baseUrl}assets/canva-showcase.png`}
              alt="AudioScribe Neural Audiobook Studio Visual Showcase"
              className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
              onError={e => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />
            <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between text-xs text-white/90 font-mono">
              <span>Kokoro-82M + Meta MMS-TTS</span>
              <span className="px-2 py-0.5 rounded-full bg-white/15 backdrop-blur-md text-[10px]">
                24 kHz Master
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="p-2.5 rounded-xl studio-surface-2">
              <div className="font-mono font-semibold text-sm text-[var(--text)]">EN + বাংলা</div>
              <div className="text-[10px] text-[var(--text-muted)]">Auto-Routed</div>
            </div>
            <div className="p-2.5 rounded-xl studio-surface-2">
              <div className="font-mono font-semibold text-sm text-[var(--text)]">12 Stages</div>
              <div className="text-[10px] text-[var(--text-muted)]">Checkpointed</div>
            </div>
            <div className="p-2.5 rounded-xl studio-surface-2">
              <div className="font-mono font-semibold text-sm text-[var(--text)]">M4B + MP3</div>
              <div className="text-[10px] text-[var(--text-muted)]">Chapter Tags</div>
            </div>
          </div>
        </div>
      </section>

      {/* Instant Studio Demo Editions */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[var(--accent)]">
            <Sparkles className="w-3.5 h-3.5" />
            Instant Neural Studio Demos
          </div>

          <div className="inline-flex items-center p-1 rounded-xl studio-surface-2 text-xs">
            <button
              type="button"
              onClick={() => onChangeSynthesisMode('full')}
              className={`px-3 py-1 rounded-lg font-medium transition-all ${
                synthesisMode === 'full'
                  ? 'btn-accent'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              Full Compile First (No Buffering)
            </button>
            <button
              type="button"
              onClick={() => onChangeSynthesisMode('progressive')}
              className={`px-3 py-1 rounded-lg font-medium transition-all ${
                synthesisMode === 'progressive'
                  ? 'btn-accent'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              Progressive Stream
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              key: 'en' as const,
              testId: 'demo-en-btn',
              tag: 'ENGLISH • KOKORO-82M',
              title: 'Action Principles & Relativity',
              desc: '2 chapters with equations ($E=mc^2$) & M4B chapter markers',
              langs: ['en' as const]
            },
            {
              key: 'bn' as const,
              testId: 'demo-bn-btn',
              tag: 'বাংলা • META MMS-TTS',
              title: 'চিরায়ত বলবিদ্যা ও সংরক্ষণ সূত্র',
              desc: 'বাংলা সংখ্যা, সমীকরণ ও অধ্যায়ভিত্তিক অডিওবুক',
              langs: ['bn' as const]
            },
            {
              key: 'bilingual' as const,
              testId: 'demo-bilingual-btn',
              tag: 'BILINGUAL • EN + বাংলা',
              title: 'Electrodynamics Viva Guide',
              desc: 'Seamless sentence-level switching between Kokoro & MMS-TTS',
              langs: ['en' as const, 'bn' as const]
            }
          ].map((demo, idx) => (
            <button
              key={demo.key}
              data-testid={demo.testId}
              style={{ ['--i' as string]: idx }}
              onClick={() => onLaunchDemo(demo.key)}
              className="animate-cascade studio-card studio-card-interactive text-left p-4 flex items-center gap-4 group"
            >
              <BookCoverArt title={demo.title} languages={demo.langs} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-mono tracking-wider text-[var(--accent)]">
                  {demo.tag}
                </div>
                <div className="font-semibold text-sm text-[var(--text)] mt-0.5 truncate group-hover:text-[var(--accent)] transition-colors">
                  {demo.title}
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1 line-clamp-2">{demo.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Bookshelf */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h3 className="font-display text-2xl sm:text-3xl text-[var(--text)]">
            Your Audiobook Shelf
          </h3>
          <span className="text-xs font-mono text-[var(--text-muted)]">
            {books.length} {books.length === 1 ? 'volume' : 'volumes'}
          </span>
        </div>

        {books.length === 0 ? (
          <div className="studio-card p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center studio-surface-2 text-[var(--accent)]">
              <BookOpen className="w-6 h-6" />
            </div>
            <h4 className="font-display text-2xl text-[var(--text)]">Your local shelf awaits</h4>
            <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
              Import any English, বাংলা, or bilingual PDF textbook—or launch one of the instant
              demo editions above to hear on-device neural synthesis in seconds.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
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
                  className="animate-cascade studio-card studio-card-interactive p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    <BookCoverArt title={book.title} languages={langs} size="md" />

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-semibold text-base text-[var(--text)] leading-snug truncate">
                            {book.title}
                          </h4>
                          <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                            {book.author} • {book.chapters.length} ch • {book.pageCount} pg
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {langs.map(lang => (
                            <span
                              key={lang}
                              className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold studio-surface-2 text-[var(--text-secondary)]"
                            >
                              {lang === 'bn' ? 'বাংলা' : 'EN'}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Progress Strip */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                          <span>
                            {book.isFullyGenerated
                              ? `Mastered (${book.totalChunks} segments)`
                              : `${book.completedChunks}/${book.totalChunks} synthesized`}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Clock className="w-3 h-3" />
                            {formatDuration(book.generatedDurationMs || book.totalDurationMs)}
                          </span>
                        </div>
                        <div className="relative h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
                          <div
                            className={`relative h-full transition-all duration-500 overflow-hidden ${
                              book.isFullyGenerated
                                ? 'bg-emerald-500'
                                : 'bg-[var(--accent)] progress-shimmer'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 pt-3 border-t"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {book.isReadyForPlayback && (
                        <button
                          data-testid={`listen-btn-${book.id}`}
                          onClick={() => onListenBook(book)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl btn-accent text-xs font-medium"
                        >
                          <Headphones className="w-3.5 h-3.5" />
                          Listen &amp; Export
                        </button>
                      )}

                      {!book.isFullyGenerated && (
                        <button
                          onClick={() => onResumeBook(book)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl btn-ghost-studio text-xs font-medium"
                        >
                          <Play className="w-3.5 h-3.5 text-[var(--accent)]" />
                          {book.completedChunks > 0 ? 'Resume' : 'Synthesize'}
                        </button>
                      )}

                      <button
                        onClick={() => onPrepBook(book)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl btn-ghost-studio text-xs font-medium"
                        title="Inspect Chapters & Spoken Text"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        Prep
                      </button>
                    </div>

                    <button
                      onClick={() => onDeleteBook(book.id)}
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 transition"
                      title="Delete Audiobook"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
