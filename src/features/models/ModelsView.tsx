import React, { useState } from 'react';
import { CheckCircle2, CloudDownload, Loader2, Volume2 } from 'lucide-react';
import { MODEL_CATALOG, VOICE_CATALOG } from '../../core/speech/catalog';
import { ModelStatus } from '../../core/types';
import { workerClient } from '../../workers/workerClient';

interface ModelsViewProps {
  statuses: Record<string, ModelStatus>;
  onDownloadModel: (modelId: string) => Promise<void>;
}

export const ModelsView: React.FC<ModelsViewProps> = ({ statuses, onDownloadModel }) => {
  const [auditioningVoice, setAuditioningVoice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAudition = async (voiceId: string, lang: 'en' | 'bn') => {
    setAuditioningVoice(voiceId);
    setError(null);
    try {
      const phrase =
        lang === 'bn'
          ? 'আমার সোনার বাংলা, আমি তোমায় ভালোবাসি।'
          : 'Clear, natural offline voice synthesis on your device.';
      const out = await workerClient.previewVoice(phrase, lang, voiceId);
      const url = URL.createObjectURL(new Blob([out.wavBuffer], { type: 'audio/wav' }));
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAuditioningVoice(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">Voices</h1>
        <p className="text-sm text-[var(--text-muted)] mt-0.5">
          Manage offline voice packs &amp; preview narrators
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Offline Voice Packs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {MODEL_CATALOG.map(model => {
          const st = statuses[model.id];
          const isReady = st?.state === 'ready';
          const isDownloading = st?.state === 'downloading';
          const title = model.language === 'bn' ? 'বাংলা Offline Pack' : 'English Offline Pack';

          return (
            <div key={model.id} className="studio-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-sm text-[var(--text)]">{title}</h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {model.approxSizeMb} MB • One-time download
                  </p>
                </div>
                {isReady && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" /> Ready
                  </span>
                )}
              </div>

              {isDownloading && (
                <div className="space-y-1.5">
                  <div className="h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-200"
                      style={{ width: `${Math.max(4, st.progress)}%` }}
                    />
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{st.statusText}</p>
                </div>
              )}

              {!isReady && (
                <button
                  type="button"
                  onClick={() => void onDownloadModel(model.id)}
                  disabled={isDownloading}
                  className="w-full h-10 rounded-xl btn-accent inline-flex items-center justify-center gap-2 text-xs disabled:opacity-50"
                >
                  {isDownloading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CloudDownload className="w-4 h-4" />
                  )}
                  {isDownloading ? 'Downloading...' : `Download (${model.approxSizeMb} MB)`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Narrator List */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--text-secondary)]">Narrators</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {VOICE_CATALOG.map(voice => {
            const busy = auditioningVoice === voice.id;
            return (
              <div
                key={voice.id}
                className="studio-card px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text)] truncate">
                    {voice.name}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">{voice.locale}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleAudition(voice.id, voice.language)}
                  disabled={auditioningVoice !== null}
                  className="h-9 px-3 rounded-xl btn-ghost-studio inline-flex items-center gap-1.5 text-xs shrink-0 disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                  )}
                  Preview
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
