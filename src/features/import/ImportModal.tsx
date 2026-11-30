import React, { useState } from 'react';
import { FileUp, FileText, Sparkles, Volume2, X, Loader2 } from 'lucide-react';
import {
  DocumentCategory,
  LanguageMode,
  MathReadingMode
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
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('book');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('auto');
  const [mathMode, setMathMode] = useState<MathReadingMode>('natural');
  const [englishVoiceId, setEnglishVoiceId] = useState('af_heart');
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
          throw new Error('Please choose a PDF file to import.');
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
          inspectFirst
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
          inspectFirst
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
    <div className="fixed inset-0 z-50 bg-ink-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-paper-50 border border-paper-300 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-paper-200">
          <div>
            <h2 className="text-xl font-semibold text-ink-900">Import Document to Audiobook</h2>
            <p className="text-xs text-ink-500">
              100% local extraction, math verbalization, and English + বাংলা neural synthesis
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-500 hover:bg-paper-200 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Source Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-paper-200/70">
            <button
              type="button"
              onClick={() => setTab('pdf')}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition ${
                tab === 'pdf' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'
              }`}
            >
              <FileUp className="w-4 h-4" />
              PDF Textbook / Paper
            </button>
            <button
              type="button"
              data-testid="import-tab-text"
              onClick={() => setTab('text')}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition ${
                tab === 'text' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'
              }`}
            >
              <FileText className="w-4 h-4" />
              Paste English / বাংলা Text
            </button>
          </div>

          {tab === 'pdf' ? (
            <label className="block border-2 border-dashed border-paper-300 hover:border-amber-600 rounded-xl p-6 text-center cursor-pointer bg-paper-100/60 transition">
              <input
                data-testid="pdf-file-input"
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleFileChange}
                className="hidden"
              />
              <FileUp className="w-8 h-8 mx-auto text-amber-600 mb-2" />
              {selectedFile ? (
                <div>
                  <div className="font-medium text-ink-900">{selectedFile.name}</div>
                  <div className="text-xs text-ink-500 mt-0.5">
                    {(selectedFile.size / 1024).toFixed(1)} KB • Click to replace
                  </div>
                </div>
              ) : (
                <div>
                  <div className="font-medium text-ink-800">Click to select a PDF document</div>
                  <div className="text-xs text-ink-500 mt-1">
                    Supports single/two-column papers, equations, English, বাংলা, and bilingual PDFs
                  </div>
                </div>
              )}
            </label>
          ) : (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-500 mb-1.5">
                Document Text (English, বাংলা, or Mixed Bilingual)
              </label>
              <textarea
                data-testid="raw-text-input"
                rows={5}
                value={rawText}
                onChange={e => setRawText(e.target.value)}
                placeholder="CHAPTER 1: Minimal Action&#10;Einstein showed E = mc^2.&#10;&#10;অধ্যায় ২: সংরক্ষণ সূত্র&#10;শক্তির সংরক্ষণশীলতা পদার্থবিজ্ঞানের মূল ভিত্তি।"
                className="w-full rounded-xl border border-paper-300 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>
          )}

          {/* Metadata Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-500 mb-1">
                Book Title
              </label>
              <input
                data-testid="import-title-input"
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Auto-detected from document"
                className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-500 mb-1">
                Author / Course
              </label>
              <input
                type="text"
                value={author}
                onChange={e => setAuthor(e.target.value)}
                placeholder="Optional author name"
                className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Language, Voice & Math Options */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-500 mb-1">
                Language Routing
              </label>
              <select
                value={languageMode}
                onChange={e => setLanguageMode(e.target.value as LanguageMode)}
                className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-sm"
              >
                <option value="auto">Auto (Bilingual EN + বাংলা)</option>
                <option value="en">English Only (Kokoro-82M)</option>
                <option value="bn">বাংলা Only (MMS-TTS)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-500 mb-1">
                English Voice (Kokoro)
              </label>
              <select
                value={englishVoiceId}
                onChange={e => setEnglishVoiceId(e.target.value)}
                className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-sm"
              >
                {englishVoices.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-500 mb-1">
                Math Reading Style
              </label>
              <select
                value={mathMode}
                onChange={e => setMathMode(e.target.value as MathReadingMode)}
                className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-sm"
              >
                <option value="natural">Natural ("a over b")</option>
                <option value="symbolic">Symbolic ("fraction a divided by b")</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-sm text-ink-700 cursor-pointer">
              <input
                type="checkbox"
                checked={inspectFirst}
                onChange={e => setInspectFirst(e.target.checked)}
                className="rounded border-paper-300 text-amber-600 focus:ring-amber-600"
              />
              Review &amp; edit chapters/equations in Prep Studio before synthesis
            </label>

            <button
              type="button"
              onClick={handleAuditionVoice}
              disabled={previewing}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-paper-200 hover:bg-paper-300 text-ink-800 transition"
            >
              {previewing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-amber-600" />
              )}
              Audition Neural Voice
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-paper-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-ink-700 hover:bg-paper-200 transition"
            >
              Cancel
            </button>
            <button
              data-testid="import-submit-btn"
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium shadow-sm transition disabled:opacity-60"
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
