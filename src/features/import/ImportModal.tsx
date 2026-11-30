import React, { useState } from 'react';
import { FileUp, FileText, Sparkles, Volume2, X, Loader2 } from 'lucide-react';
import {
  DocumentCategory,
  LanguageMode,
  MathReadingMode,
  SynthesisPlaybackMode
} from '../../core/types';
import { getVoicesForLanguage } from '../../core/speech/catalog';
import { workerClient } from '../../workers/workerClient';

export interface ImportSubmission {
  mode: 'pdf' | 'text';
  pdfBytes?: Uint8Array;
  rawText?: string;
  fileName: string;
  title?: string;
  author?: string;
  category: DocumentCategory;
  languageMode: LanguageMode;
  mathMode: MathReadingMode;
  englishVoiceId: string;
  bengaliVoiceId: string;
  inspectFirst: boolean;
  synthesisMode: SynthesisPlaybackMode;
}

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (submission: ImportSubmission) => Promise<void>;
}

export const ImportModal: React.FC<ImportModalProps> = ({ isOpen, onClose, onSubmit }) => {
  const [tab, setTab] = useState<'pdf' | 'text'>('pdf');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [rawText, setRawText] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [category] = useState<DocumentCategory>('book');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('auto');
  const [mathMode, setMathMode] = useState<MathReadingMode>('natural');
  const [englishVoiceId, setEnglishVoiceId] = useState('af_heart');
  const [synthesisMode, setSynthesisMode] = useState<SynthesisPlaybackMode>('full');
  const [inspectFirst, setInspectFirst] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const englishVoices = getVoicesForLanguage('en');

  const applyPickedFile = (f: File | null) => {
    setSelectedFile(f);
    setError(null);
    if (f && !title) {
      setTitle(f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    applyPickedFile(e.target.files?.[0] || null);
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) applyPickedFile(f);
  };

  const handleAuditionVoice = async () => {
    setPreviewing(true);
    setError(null);
    try {
      const sample =
        languageMode === 'bn'
          ? 'অডিওস্ক্রাইব আপনার বাংলা বই এবং গবেষণাপত্রকে স্পষ্ট কণ্ঠে পড়ে শোনায়।'
          : 'AudioScribe converts academic textbooks and research papers into natural neural audiobooks.';
      const lang = languageMode === 'bn' ? 'bn' : 'en';
      const vId = lang === 'bn' ? 'bn_mms' : englishVoiceId;
      const res = await workerClient.previewVoice(sample, lang, vId);
      const url = URL.createObjectURL(new Blob([res.wavBuffer], { type: 'audio/wav' }));
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreviewing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (tab === 'pdf') {
        if (!selectedFile) {
          throw new Error('Please choose or drop a PDF file to import.');
        }
        const buf = await selectedFile.arrayBuffer();
        await onSubmit({
          mode: 'pdf',
          pdfBytes: new Uint8Array(buf),
          fileName: selectedFile.name,
          title: title.trim() || undefined,
          author: author.trim() || undefined,
          category,
          languageMode,
          mathMode,
          englishVoiceId,
          bengaliVoiceId: 'bn_mms',
          inspectFirst,
          synthesisMode
        });
      } else {
        if (rawText.trim().length < 10) {
          throw new Error('Please enter at least one sentence of English or বাংলা text.');
        }
        await onSubmit({
          mode: 'text',
          rawText: rawText.trim(),
          fileName: 'notes.txt',
          title: title.trim() || 'Study Notes',
          author: author.trim() || 'Local Author',
          category,
          languageMode,
          mathMode,
          englishVoiceId,
          bengaliVoiceId: 'bn_mms',
          inspectFirst,
          synthesisMode
        });
      }
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-modal-backdrop fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-4">
      <div
        className="animate-modal-pop studio-card max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl"
        style={{ background: 'var(--bg-elevated)' }}
      >
        <div
          className="flex items-center justify-between px-6 py-5 border-b"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <p className="text-[11px] font-mono uppercase tracking-widest text-[var(--accent)]">
              Studio Ingestion
            </p>
            <h2 className="font-display text-2xl sm:text-3xl text-[var(--text)] mt-0.5">
              Import Document to <em>Living Audio</em>
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl btn-ghost-studio text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Source Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl studio-surface-2">
            <button
              type="button"
              onClick={() => setTab('pdf')}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-all ${
                tab === 'pdf'
                  ? 'btn-accent shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <FileUp className="w-4 h-4" />
              PDF Textbook / Paper
            </button>
            <button
              type="button"
              data-testid="import-tab-text"
              onClick={() => setTab('text')}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-all ${
                tab === 'text'
                  ? 'btn-accent shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <FileText className="w-4 h-4" />
              Paste English / বাংলা Text
            </button>
          </div>

          {tab === 'pdf' ? (
            <label
              onDragOver={e => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`block border-2 border-dashed rounded-2xl p-7 text-center cursor-pointer transition-all duration-300 ${
                dragOver
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] scale-[1.01]'
                  : 'border-[var(--border)] hover:border-[var(--border-hover)] bg-[var(--surface-2)]/50'
              }`}
            >
              <input
                data-testid="pdf-file-input"
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center bg-[var(--accent-soft)] text-[var(--accent)]">
                <FileUp className="w-6 h-6" />
              </div>
              {selectedFile ? (
                <div>
                  <div className="font-medium text-[var(--text)]">{selectedFile.name}</div>
                  <div className="text-xs text-[var(--text-muted)] mt-1">
                    {(selectedFile.size / 1024).toFixed(1)} KB • Click or drop to replace
                  </div>
                </div>
              ) : (
                <div>
                  <div className="font-medium text-[var(--text)]">
                    Drop a PDF here or click to browse
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-1">
                    Two-column IEEE papers, LaTeX math, English, বাংলা, and bilingual study guides
                  </div>
                </div>
              )}
            </label>
          ) : (
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Document Text (English, বাংলা, or Mixed Bilingual)
              </label>
              <textarea
                data-testid="raw-text-input"
                rows={5}
                value={rawText}
                onChange={e => setRawText(e.target.value)}
                placeholder="CHAPTER 1: Minimal Action&#10;Einstein showed E = mc^2.&#10;&#10;অধ্যায় ২: সংরক্ষণ সূত্র&#10;শক্তির সংরক্ষণশীলতা পদার্থবিজ্ঞানের মূল ভিত্তি।"
                className="w-full rounded-xl studio-input px-3.5 py-2.5 text-sm"
              />
            </div>
          )}

          {/* Metadata Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Book Title
              </label>
              <input
                data-testid="import-title-input"
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Auto-detected from document"
                className="w-full rounded-xl studio-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Author / Course
              </label>
              <input
                type="text"
                value={author}
                onChange={e => setAuthor(e.target.value)}
                placeholder="Optional author name"
                className="w-full rounded-xl studio-input px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Language, Voice & Math Options */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Language Routing
              </label>
              <select
                value={languageMode}
                onChange={e => setLanguageMode(e.target.value as LanguageMode)}
                className="w-full rounded-xl studio-input px-3 py-2 text-sm"
              >
                <option value="auto">Auto (Bilingual EN + বাংলা)</option>
                <option value="en">English Only (Kokoro-82M)</option>
                <option value="bn">বাংলা Only (MMS-TTS)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] mb-1">
                English Voice
              </label>
              <select
                value={englishVoiceId}
                onChange={e => setEnglishVoiceId(e.target.value)}
                className="w-full rounded-xl studio-input px-3 py-2 text-sm"
              >
                {englishVoices.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Math Style
              </label>
              <select
                value={mathMode}
                onChange={e => setMathMode(e.target.value as MathReadingMode)}
                className="w-full rounded-xl studio-input px-3 py-2 text-sm"
              >
                <option value="natural">Natural ("a over b")</option>
                <option value="symbolic">Symbolic ("fraction a divided by b")</option>
              </select>
            </div>
          </div>

          {/* Synthesis Compilation Strategy Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
              Compilation &amp; Playback Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="mode-full-btn"
                onClick={() => setSynthesisMode('full')}
                className={`text-left p-3 rounded-xl border transition-all ${
                  synthesisMode === 'full'
                    ? 'border-[var(--border-hover)] bg-[var(--accent-soft)]'
                    : 'studio-surface-2 opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text)]">
                    Full Compile Then Play
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent)] text-white">
                    Zero Buffering
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  Synthesizes 100% of all segments first so playback never pauses mid-chapter.
                </p>
              </button>

              <button
                type="button"
                data-testid="mode-progressive-btn"
                onClick={() => setSynthesisMode('progressive')}
                className={`text-left p-3 rounded-xl border transition-all ${
                  synthesisMode === 'progressive'
                    ? 'border-[var(--border-hover)] bg-[var(--accent-soft)]'
                    : 'studio-surface-2 opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text)]">
                    Progressive Stream
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                    Chunk #1 Early
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  Lets you start listening as soon as Chunk #1 is ready while the rest compiles.
                </p>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={inspectFirst}
                onChange={e => setInspectFirst(e.target.checked)}
                className="rounded accent-[var(--accent)]"
              />
              Review &amp; edit chapters/equations in Prep Studio first
            </label>

            <button
              type="button"
              onClick={handleAuditionVoice}
              disabled={previewing}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-xl btn-ghost-studio"
            >
              {previewing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent)]" />
              )}
              Audition Neural Voice
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
              {error}
            </div>
          )}

          <div
            className="flex items-center justify-end gap-3 pt-4 border-t"
            style={{ borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium btn-ghost-studio"
            >
              Cancel
            </button>
            <button
              data-testid="import-submit-btn"
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl btn-accent text-sm font-medium disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {inspectFirst ? 'Extract & Open Prep Studio' : 'Generate Neural Audiobook'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
