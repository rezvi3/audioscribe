import React, { useState } from 'react';
import { Edit3, Play, Check, Columns2, ScanText } from 'lucide-react';
import { Book } from '../../core/types';
import { storage } from '../../core/storage';
import { BookCoverArt } from '../../components/BookCoverArt';

interface PrepViewProps {
  book: Book | null;
  onBookUpdated: (book: Book) => void;
  onStartSynthesis: (book: Book) => void;
}

export const PrepView: React.FC<PrepViewProps> = ({
  book,
  onBookUpdated,
  onStartSynthesis
}) => {
  const [selectedChapterIdx, setSelectedChapterIdx] = useState(0);
  const [editingChunkIdx, setEditingChunkIdx] = useState<number | null>(null);
  const [draftSpeech, setDraftSpeech] = useState('');

  if (!book) {
    return (
      <div className="max-w-3xl mx-auto studio-card p-12 text-center space-y-2">
        <h3 className="font-display text-2xl text-[var(--text)]">Prep Studio</h3>
        <p className="text-sm text-[var(--text-muted)]">
          Select or import a document first to inspect its extracted chapters, math expansions, and
          bilingual speech segments.
        </p>
      </div>
    );
  }

  const twoColPages = book.pages.filter(p => p.twoColumnDetected).length;
  const ocrPages = book.pages.filter(p => p.ocrApplied).length;
  const activeChapter =
    book.chapters.find(c => c.index === selectedChapterIdx) || book.chapters[0];
  const visibleChunks = activeChapter
    ? book.chunks.filter(c => c.chapterIndex === activeChapter.index)
    : book.chunks;

  const saveChunkEdit = async (chunkIndex: number) => {
    const copy = structuredClone(book);
    const target = copy.chunks.find(c => c.index === chunkIndex);
    if (!target) return;
    target.speechText = draftSpeech.trim();
    target.status = 'pending';
    copy.isFullyGenerated = false;
    copy.completedChunks = copy.chunks.filter(c => c.status === 'ready').length;
    copy.updatedAt = Date.now();
    await storage.saveBook(copy);
    onBookUpdated(copy);
    setEditingChunkIdx(null);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="studio-card p-6 flex flex-wrap items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <BookCoverArt
            title={book.title}
            languages={
              book.detectedLanguages.length > 0 ? book.detectedLanguages : ['en']
            }
            size="md"
          />
          <div className="space-y-1.5 min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-widest text-[var(--accent)]">
              Prep &amp; Pronunciation Inspector
            </div>
            <h2 className="font-display text-2xl sm:text-3xl text-[var(--text)] truncate">
              {book.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>{book.pageCount} pages</span>
              <span>•</span>
              <span>{book.chapters.length} chapters</span>
              <span>•</span>
              <span>{book.chunks.length} speech chunks</span>
              {twoColPages > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md studio-surface-2 text-[var(--accent)]">
                  <Columns2 className="w-3 h-3" /> {twoColPages} two-column
                </span>
              )}
              {ocrPages > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md studio-surface-2 text-sky-400">
                  <ScanText className="w-3 h-3" /> {ocrPages} OCR
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          data-testid="prep-synthesize-btn"
          onClick={() => onStartSynthesis(book)}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl btn-accent text-sm font-medium"
        >
          <Play className="w-4 h-4" />
          {book.isFullyGenerated ? 'Re-Verify Complete Book' : 'Synthesize Neural Audio'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chapter List */}
        <div className="lg:col-span-4 studio-card p-4 space-y-1.5 h-fit">
          <div className="text-[11px] font-mono uppercase tracking-widest text-[var(--text-muted)] px-2 pb-1.5">
            Detected Chapters
          </div>
          {book.chapters.map(ch => {
            const active = activeChapter?.index === ch.index;
            return (
              <button
                key={ch.id}
                onClick={() => setSelectedChapterIdx(ch.index)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm transition-all duration-250 ${
                  active
                    ? 'btn-accent font-medium'
                    : 'hover:bg-[var(--surface-2)] text-[var(--text-secondary)]'
                }`}
              >
                <div className="truncate">{ch.title}</div>
                <div
                  className={`text-[11px] font-mono mt-0.5 ${
                    active ? 'text-white/80' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Pages {ch.startPage}–{ch.endPage} • {ch.chunkIndices.length} chunks
                </div>
              </button>
            );
          })}
        </div>

        {/* Chunk Original vs Normalized Spoken View */}
        <div className="lg:col-span-8 space-y-3">
          {visibleChunks.map((chunk, idx) => {
            const isEditing = editingChunkIdx === chunk.index;
            return (
              <div
                key={chunk.id}
                style={{ ['--i' as string]: Math.min(idx, 10) }}
                className="animate-cascade studio-card p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[var(--text-muted)]">
                      Chunk #{chunk.index + 1}
                    </span>
                    <span className="px-2 py-0.5 rounded-md studio-surface-2 font-mono font-semibold text-[var(--text)]">
                      {chunk.language === 'bn' ? 'বাংলা (MMS-TTS)' : `EN (${chunk.voiceId})`}
                    </span>
                    <span className="text-[var(--text-muted)]">Page {chunk.pageNumber}</span>
                  </div>
                  {!isEditing && (
                    <button
                      onClick={() => {
                        setEditingChunkIdx(chunk.index);
                        setDraftSpeech(chunk.speechText);
                      }}
                      className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline font-medium"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit Speech
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  <div className="p-3.5 rounded-xl studio-surface-2">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Extracted Source
                    </div>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {chunk.originalText}
                    </p>
                  </div>

                  <div
                    className="p-3.5 rounded-xl border"
                    style={{
                      background: 'var(--accent-soft)',
                      borderColor: 'var(--border-hover)'
                    }}
                  >
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--accent)] mb-1">
                      Normalized Neural Speech
                    </div>
                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          rows={3}
                          value={draftSpeech}
                          onChange={e => setDraftSpeech(e.target.value)}
                          className="w-full rounded-lg studio-input p-2 text-sm"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => setEditingChunkIdx(null)}
                            className="text-xs px-2.5 py-1 rounded-lg btn-ghost-studio"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => saveChunkEdit(chunk.index)}
                            className="inline-flex items-center gap-1 text-xs px-3 py-1 rounded-lg btn-accent"
                          >
                            <Check className="w-3 h-3" /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[var(--text)] leading-relaxed">{chunk.speechText}</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
