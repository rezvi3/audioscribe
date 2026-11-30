import React, { useState } from 'react';
import { Edit3, Play, Check, Columns2, ScanText } from 'lucide-react';
import { Book } from '../../core/types';
import { storage } from '../../core/storage';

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
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-paper-200 p-10 text-center">
        <p className="text-sm text-ink-500">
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
    // Mark pending so re-synthesis regenerates edited audio
    target.status = 'pending';
    copy.isFullyGenerated = false;
    copy.completedChunks = copy.chunks.filter(c => c.status === 'ready').length;
    copy.updatedAt = Date.now();
    await storage.saveBook(copy);
    onBookUpdated(copy);
    setEditingChunkIdx(null);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 bg-white rounded-2xl border border-paper-300 p-6 shadow-sm">
        <div className="space-y-1.5">
          <h2 className="text-2xl font-semibold text-ink-900">{book.title}</h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
            <span>{book.pageCount} pages</span>
            <span>•</span>
            <span>{book.chapters.length} chapters</span>
            <span>•</span>
            <span>{book.chunks.length} speech chunks</span>
            {twoColPages > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                <Columns2 className="w-3 h-3" /> {twoColPages} two-column page(s)
              </span>
            )}
            {ocrPages > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                <ScanText className="w-3 h-3" /> {ocrPages} OCR page(s)
              </span>
            )}
          </div>
        </div>

        <button
          data-testid="prep-synthesize-btn"
          onClick={() => onStartSynthesis(book)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium shadow-sm transition"
        >
          <Play className="w-4 h-4" />
          {book.isFullyGenerated ? 'Re-Verify Complete Book' : 'Synthesize Neural Audio'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chapter List */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-paper-200 p-4 space-y-2 h-fit">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-500 px-2 pb-1">
            Detected Chapters
          </div>
          {book.chapters.map(ch => {
            const active = activeChapter?.index === ch.index;
            return (
              <button
                key={ch.id}
                onClick={() => setSelectedChapterIdx(ch.index)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition ${
                  active
                    ? 'bg-ink-900 text-paper-50 font-medium'
                    : 'hover:bg-paper-100 text-ink-800'
                }`}
              >
                <div className="truncate">{ch.title}</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    active ? 'text-ink-400' : 'text-ink-500'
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
          {visibleChunks.map(chunk => {
            const isEditing = editingChunkIdx === chunk.index;
            return (
              <div
                key={chunk.id}
                className="bg-white rounded-xl border border-paper-200 p-4 space-y-2.5 shadow-sm"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-ink-500">Chunk #{chunk.index + 1}</span>
                    <span className="px-2 py-0.5 rounded bg-paper-100 font-semibold text-ink-700">
                      {chunk.language === 'bn' ? 'বাংলা (MMS-TTS)' : `EN (${chunk.voiceId})`}
                    </span>
                    <span className="text-ink-400">Page {chunk.pageNumber}</span>
                  </div>
                  {!isEditing && (
                    <button
                      onClick={() => {
                        setEditingChunkIdx(chunk.index);
                        setDraftSpeech(chunk.speechText);
                      }}
                      className="inline-flex items-center gap-1 text-amber-700 hover:underline"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit Speech
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  <div className="p-3 rounded-lg bg-paper-50 border border-paper-200">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-400 mb-1">
                      Extracted Source
                    </div>
                    <p className="text-ink-700 leading-relaxed">{chunk.originalText}</p>
                  </div>

                  <div className="p-3 rounded-lg bg-amber-50/40 border border-amber-200/70">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 mb-1">
                      Normalized Neural Speech
                    </div>
                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          rows={3}
                          value={draftSpeech}
                          onChange={e => setDraftSpeech(e.target.value)}
                          className="w-full rounded-lg border border-amber-300 bg-white p-2 text-sm"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => setEditingChunkIdx(null)}
                            className="text-xs px-2.5 py-1 rounded bg-paper-200 text-ink-700"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => saveChunkEdit(chunk.index)}
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-amber-600 text-white"
                          >
                            <Check className="w-3 h-3" /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-ink-900 leading-relaxed">{chunk.speechText}</p>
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
