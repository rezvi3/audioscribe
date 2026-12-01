import React, { useState } from 'react';
import { CheckCircle2, CloudDownload, Loader2, X } from 'lucide-react';
import { MODEL_CATALOG } from '../core/speech/catalog';
import { ModelStatus } from '../core/types';

interface VoiceSetupModalProps {
  isOpen: boolean;
  statuses: Record<string, ModelStatus>;
  onDownloadSelected: (modelIds: string[]) => Promise<void>;
  onClose: () => void;
}

export const VoiceSetupModal: React.FC<VoiceSetupModalProps> = ({
  isOpen,
  statuses,
  onDownloadSelected,
  onClose
}) => {
  const [selected, setSelected] = useState<Record<string, boolean>>({
    'kokoro-82m-en-q8': true,
    'mms-tts-ben-q8': true
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggle = (id: string) => {
    setSelected(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const pendingIds = MODEL_CATALOG.map(m => m.id).filter(
    id => selected[id] && statuses[id]?.state !== 'ready'
  );

  const allReady = MODEL_CATALOG.every(m => statuses[m.id]?.state === 'ready');

  const handleDownload = async () => {
    if (pendingIds.length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onDownloadSelected(pendingIds);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div
        data-testid="voice-setup-modal"
        className="animate-modal-pop studio-card w-full max-w-md p-6 space-y-5 shadow-2xl"
        style={{ backgroundColor: 'var(--bg-elevated)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text)]">Download Offline Voices</h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              One-time setup so your books convert fast and work 100% offline.
            </p>
          </div>
          {!busy && (
            <button
              type="button"
              data-testid="voice-setup-skip-btn"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)]"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {MODEL_CATALOG.map(model => {
            const st = statuses[model.id];
            const isReady = st?.state === 'ready';
            const isDownloading = st?.state === 'downloading';
            const isChecked = isReady || Boolean(selected[model.id]);
            const label = model.language === 'bn' ? 'বাংলা Voice Pack' : 'English Voice Pack';

            return (
              <div
                key={model.id}
                onClick={() => !isReady && !busy && toggle(model.id)}
                className={`p-3.5 rounded-xl border transition cursor-pointer select-none ${
                  isChecked
                    ? 'border-[var(--border-hover)] bg-[var(--accent-soft)]'
                    : 'studio-surface-2 opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={isReady || busy}
                      onChange={() => {}}
                      className="w-4 h-4 rounded accent-[var(--accent)]"
                    />
                    <div>
                      <div className="text-sm font-medium text-[var(--text)]">{label}</div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {model.approxSizeMb} MB • {model.language === 'bn' ? 'Bangla PDFs' : 'English PDFs'}
                      </div>
                    </div>
                  </div>

                  {isReady ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 shrink-0">
                      <CheckCircle2 className="w-4 h-4" /> Ready
                    </span>
                  ) : isDownloading ? (
                    <span className="text-xs font-mono text-[var(--accent)] shrink-0">
                      {st.statusText || `${st.progress}%`}
                    </span>
                  ) : (
                    <span className="text-xs font-mono text-[var(--text-muted)] shrink-0">
                      {model.approxSizeMb} MB
                    </span>
                  )}
                </div>

                {isDownloading && (
                  <div className="mt-2.5 h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-200"
                      style={{ width: `${Math.max(4, st.progress)}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          {!busy && (
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl text-xs font-medium btn-ghost-studio"
            >
              {allReady ? 'Done' : 'Later'}
            </button>
          )}
          {!allReady && (
            <button
              type="button"
              data-testid="voice-setup-download-btn"
              onClick={() => void handleDownload()}
              disabled={busy || pendingIds.length === 0}
              className="h-10 inline-flex items-center gap-2 px-4 rounded-xl btn-accent text-xs font-medium disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudDownload className="w-4 h-4" />
              )}
              {busy ? 'Downloading...' : 'Download Selected'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
