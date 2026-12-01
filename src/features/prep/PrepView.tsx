import React, { useState } from 'react';
import { Edit3, Play, Check } from 'lucide-react';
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
      <div className="max-w-xl mx-auto studio-card p-10 text-center space-y-2">
        <h3 className="text-lg font-semibold text-[var(--text)]">No Book Selected</h3>
        <p className="text-sm text-[var(--text-muted)]">
          Import a PDF from Library first to edit spoken sentences.
        </p>
      </div>
    );
  }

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
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="studio-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <BookCoverArt
            title={book.title}
            languages={book.detectedLanguages.length > 0 ? book.detectedLanguages : ['en']}
            size="md"
          />
          <div className="space-y-1 min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-[var(--text)] truncate">
              {book.title}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {book.pageCount} pages · {book.chapters.length} chapters · {book.chunks.length} segments
            </p>
          </div>
        </div>

        <button
          data-testid="prep-synthesize-btn"
          onClick={() => onStartSynthesis(book)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-accent text-sm"
        >
          <Play className="w-4 h-4" />
          {book.isFullyGenerated ? 'Rebuild Audio' : 'Generate Audio'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-4 studio-card p-3 space-y-1 h-fit">
          <div className="text-xs font-semibold text-[var(--text-muted)] px-2.5 py-1.5">
            Chapters
          </div>
          {book.chapters.map(ch => {
            const active = activeChapter?.index === ch.index;
            return (
              <button
                key={ch.id}
                onClick={() => setSelectedChapterIdx(ch.index)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-colors ${
                  active
                    ? 'btn-accent'
                    : 'hover:bg-[var(--surface-2)] text-[var(--text-secondary)]'
                }`}
              >
                <div className="truncate font-medium">{ch.title}</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    active ? 'text-white/80' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Pages {ch.startPage}–{ch.endPage}
                </div>
              </button>
            );
          })}
        </div>

        <div className="md:col-span-8 space-y-3">
          {visibleChunks.map((chunk, idx) => {
            const isEditing = editingChunkIdx === chunk.index;
            return (
              <div
                key={chunk.id}
                style={{ ['--i' as string]: Math.min(idx, 8) }}
                className="animate-stagger studio-card p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-muted)] font-medium">
                    #{chunk.index + 1} · {chunk.language === 'bn' ? 'বাংলা' : 'English'} · Page {chunk.pageNumber}
                  </span>
                  {!isEditing && (
                    <button
                      onClick={() => {
                        setEditingChunkIdx(chunk.index);
                        setDraftSpeech(chunk.speechText);
                      }}
                      className="inline-flex items-center gap-1 text-[var(--accent)] font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                  )}
                </div>

                {isEditing ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={draftSpeech}
                      onChange={e => setDraftSpeech(e.target.value)}
                      className="w-full rounded-xl studio-input p-3 text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setEditingChunkIdx(null)}
                        className="text-xs px-3 py-1.5 rounded-lg btn-ghost-studio"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => saveChunkEdit(chunk.index)}
                        className="inline-flex items-center gap-1 text-xs px-3.5 py-1.5 rounded-lg btn-accent"
                      >
                        <Check className="w-3.5 h-3.5" /> Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text)] leading-relaxed">{chunk.speechText}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
