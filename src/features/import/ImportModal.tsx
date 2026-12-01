import React, { useState } from 'react';
import { FileUp, Loader2, Volume2, X } from 'lucide-react';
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
  const [rawText, setRawText] = useState('');
  const [title, setTitle] = useState('');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('auto');
  const [mathMode] = useState<MathReadingMode>('natural');
  const [englishVoiceId, setEnglishVoiceId] = useState('af_heart');
  const [synthesisMode, setSynthesisMode] = useState<SynthesisPlaybackMode>('full');
  const [inspectFirst, setInspectFirst] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const englishVoices = getVoicesForLanguage('en');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setSelectedFile(f);
    setError(null);
    if (f && !title) {
      setTitle(f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '));
    }
  };

  const handleAuditionVoice = async () => {
    setPreviewing(true);
    setError(null);
    try {
      const lang = languageMode === 'bn' ? 'bn' : 'en';
      const sample =
        lang === 'bn'
          ? 'অডিওস্ক্রাইব আপনার বইকে স্পষ্ট কণ্ঠে পড়ে শোনায়।'
          : 'AudioScribe turns your PDFs into clear, natural audiobooks.';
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
          throw new Error('Please choose a PDF file.');
        }
        const buf = await selectedFile.arrayBuffer();
        await onSubmit({
          mode: 'pdf',
          pdfBytes: new Uint8Array(buf),
          fileName: selectedFile.name,
          title: title.trim() || undefined,
          category: 'book',
          languageMode,
          mathMode,
          englishVoiceId,
          bengaliVoiceId: 'bn_mms',
          inspectFirst,
          synthesisMode
        });
      } else {
        if (rawText.trim().length < 10) {
          throw new Error('Please enter at least one sentence.');
        }
        await onSubmit({
          mode: 'text',
          rawText: rawText.trim(),
          fileName: 'notes.txt',
          title: title.trim() || 'Notes',
          category: 'book',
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
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div
        className="animate-modal-pop studio-card w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl"
        style={{ backgroundColor: 'var(--bg-elevated)' }}
      >
        <div
          className="flex items-center justify-between px-5 py-4 border-b"
          style={{ borderColor: 'var(--border)' }}
        >
          <h2 className="text-base font-semibold text-[var(--text)]">New Audiobook</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Upload PDF vs Paste Text */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl studio-surface-2">
            <button
              type="button"
              onClick={() => setTab('pdf')}
              className={`h-9 rounded-lg text-xs font-medium transition ${
                tab === 'pdf' ? 'btn-accent' : 'text-[var(--text-muted)]'
              }`}
            >
              PDF File
            </button>
            <button
              type="button"
              data-testid="import-tab-text"
              onClick={() => setTab('text')}
              className={`h-9 rounded-lg text-xs font-medium transition ${
                tab === 'text' ? 'btn-accent' : 'text-[var(--text-muted)]'
              }`}
            >
              Paste Text
            </button>
          </div>

          {tab === 'pdf' ? (
            <label className="block border border-dashed border-[var(--border)] hover:border-[var(--border-hover)] rounded-2xl p-6 text-center cursor-pointer studio-surface-2 transition">
              <input
                data-testid="pdf-file-input"
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleFileChange}
                className="hidden"
              />
              <FileUp className="w-6 h-6 mx-auto text-[var(--accent)] mb-2" />
              {selectedFile ? (
                <div>
                  <div className="text-sm font-medium text-[var(--text)] truncate">
                    {selectedFile.name}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    {(selectedFile.size / 1024).toFixed(0)} KB • Tap to change
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-sm font-medium text-[var(--text)]">Choose PDF</div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    English, বাংলা, or mixed bilingual
                  </div>
                </div>
              )}
            </label>
          ) : (
            <textarea
              data-testid="raw-text-input"
              rows={4}
              value={rawText}
              onChange={e => setRawText(e.target.value)}
              placeholder="Paste English or বাংলা text here..."
              className="w-full rounded-xl studio-input p-3 text-sm"
            />
          )}

          {/* Optional Title */}
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Title
            </label>
            <input
              data-testid="import-title-input"
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Auto-detected"
              className="w-full h-10 rounded-xl studio-input px-3 text-sm"
            />
          </div>

          {/* Language & Voice */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Language
              </label>
              <select
                value={languageMode}
                onChange={e => setLanguageMode(e.target.value as LanguageMode)}
                className="w-full h-10 rounded-xl studio-input px-3 text-sm"
              >
                <option value="auto">Auto (EN + বাংলা)</option>
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Voice
              </label>
              <div className="flex gap-2">
                <select
                  value={englishVoiceId}
                  onChange={e => setEnglishVoiceId(e.target.value)}
                  disabled={languageMode === 'bn'}
                  className="flex-1 h-10 rounded-xl studio-input px-3 text-sm disabled:opacity-60"
                >
                  {languageMode === 'bn' ? (
                    <option>প্রজ্ঞা (বাংলা)</option>
                  ) : (
                    englishVoices.map(v => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => void handleAuditionVoice()}
                  disabled={previewing}
                  title="Preview voice"
                  className="w-10 h-10 rounded-xl btn-ghost-studio flex items-center justify-center shrink-0"
                >
                  {previewing ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[var(--accent)]" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Playback Mode */}
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Playback Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="mode-full-btn"
                onClick={() => setSynthesisMode('full')}
                className={`p-2.5 rounded-xl border text-left transition ${
                  synthesisMode === 'full'
                    ? 'border-[var(--border-hover)] bg-[var(--accent-soft)]'
                    : 'studio-surface-2 opacity-75'
                }`}
              >
                <div className="text-xs font-semibold text-[var(--text)]">Full Compile</div>
                <div className="text-[11px] text-[var(--text-muted)]">No mid-book pauses</div>
              </button>

              <button
                type="button"
                data-testid="mode-progressive-btn"
                onClick={() => setSynthesisMode('progressive')}
                className={`p-2.5 rounded-xl border text-left transition ${
                  synthesisMode === 'progressive'
                    ? 'border-[var(--border-hover)] bg-[var(--accent-soft)]'
                    : 'studio-surface-2 opacity-75'
                }`}
              >
                <div className="text-xs font-semibold text-[var(--text)]">Stream Early</div>
                <div className="text-[11px] text-[var(--text-muted)]">Play while creating</div>
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={inspectFirst}
              onChange={e => setInspectFirst(e.target.checked)}
              className="w-4 h-4 rounded accent-[var(--accent)]"
            />
            Edit text &amp; chapters before creating audio
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
              {error}
            </div>
          )}

          <div
            className="flex items-center justify-end gap-2.5 pt-3 border-t"
            style={{ borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl text-xs btn-ghost-studio"
            >
              Cancel
            </button>
            <button
              data-testid="import-submit-btn"
              type="submit"
              disabled={submitting}
              className="h-10 px-5 rounded-xl btn-accent inline-flex items-center gap-2 text-xs disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {inspectFirst ? 'Review Text' : 'Create Audiobook'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
