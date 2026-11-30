import React, { useEffect, useState } from 'react';
import { CheckCircle2, CloudDownload, Cpu, Loader2, Volume2 } from 'lucide-react';
import { MODEL_CATALOG, VOICE_CATALOG } from '../../core/speech/catalog';
import { ModelStatus } from '../../core/types';
import { workerClient } from '../../workers/workerClient';

export const ModelsView: React.FC = () => {
  const [statuses, setStatuses] = useState<Record<string, ModelStatus>>({});
  const [auditioningVoice, setAuditioningVoice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    try {
      const list = await workerClient.getModelStatuses();
      const map: Record<string, ModelStatus> = {};
      for (const s of list) map[s.modelId] = s;
      setStatuses(map);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void refresh();
    const unsub = workerClient.onModelProgress((modelId, progress, statusText) => {
      setStatuses(prev => ({
        ...prev,
        [modelId]: {
          modelId,
          state: progress >= 100 ? 'ready' : 'downloading',
          progress,
          loadedInMemory: progress >= 100,
          statusText
        }
      }));
    });
    return unsub;
  }, []);

  const handlePreload = async (modelId: string) => {
    setError(null);
    setStatuses(prev => ({
      ...prev,
      [modelId]: {
        modelId,
        state: 'downloading',
        progress: 2,
        loadedInMemory: false,
        statusText: 'Starting download...'
      }
    }));
    try {
      const updated = await workerClient.preloadModel(modelId);
      const map: Record<string, ModelStatus> = {};
      for (const s of updated) map[s.modelId] = s;
      setStatuses(map);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAudition = async (voiceId: string, lang: 'en' | 'bn') => {
    setAuditioningVoice(voiceId);
    setError(null);
    try {
      const phrase =
        lang === 'bn'
          ? 'আমার সোনার বাংলা, আমি তোমায় ভালোবাসি। পদার্থবিজ্ঞান ও গণিতের প্রতিটি অধ্যায় এখন কথা বলবে।'
          : 'Physical systems follow trajectories of stationary action, and symmetries yield conservation laws.';
      const out = await workerClient.previewVoice(phrase, lang, voiceId);
      const url = URL.createObjectURL(new Blob([out.wavBuffer], { type: 'audio/wav' }));
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAuditioningVoice(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div>
        <div className="text-[11px] font-mono uppercase tracking-widest text-[var(--accent)]">
          Acoustic Architecture
        </div>
        <h2 className="font-display text-3xl sm:text-4xl text-[var(--text)] mt-1">
          On-Device Neural Models &amp; Voices
        </h2>
        <p className="text-sm text-[var(--text-muted)] mt-1.5 max-w-2xl">
          Quantized ONNX acoustic models run inside a dedicated WebAssembly worker. Once cached in
          browser storage, synthesis operates 100% offline.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-400">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {MODEL_CATALOG.map((model, idx) => {
          const st = statuses[model.id];
          const isReady = st?.state === 'ready';
          const isDownloading = st?.state === 'downloading';

          return (
            <div
              key={model.id}
              style={{ ['--i' as string]: idx }}
              className="animate-cascade studio-card studio-card-interactive p-6 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Cpu className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-[var(--text)]">{model.name}</h3>
                      <span className="text-xs font-mono text-[var(--text-muted)]">
                        {model.dtype.toUpperCase()} ONNX • ~{model.approxSizeMb} MB • {model.license}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-mono font-medium ${
                      isReady
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'studio-surface-2 text-[var(--text-muted)]'
                    }`}
                  >
                    {isReady ? 'Offline Ready' : isDownloading ? `${st.progress}%` : 'On-Demand'}
                  </span>
                </div>

                <p className="text-sm text-[var(--text-secondary)] mt-3 leading-relaxed">
                  {model.description}
                </p>
              </div>

              {isDownloading && (
                <div className="space-y-1.5">
                  <div className="relative h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
                    <div
                      className="relative h-full bg-[var(--accent)] transition-all progress-shimmer"
                      style={{ width: `${st?.progress || 5}%` }}
                    />
                  </div>
                  <p className="text-xs font-mono text-[var(--text-muted)]">{st?.statusText}</p>
                </div>
              )}

              <div
                className="pt-3 flex items-center justify-between border-t"
                style={{ borderColor: 'var(--border)' }}
              >
                <span className="text-xs font-mono text-[var(--text-muted)] truncate">
                  {model.repoId}
                </span>
                {isReady && st?.loadedInMemory ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-4 h-4" /> Warm in Worker
                  </span>
                ) : (
                  <button
                    onClick={() => handlePreload(model.id)}
                    disabled={isDownloading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-accent text-xs font-medium shrink-0 disabled:opacity-50"
                  >
                    {isDownloading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudDownload className="w-3.5 h-3.5" />
                    )}
                    {isReady ? 'Warm Up in Memory' : 'Download Offline'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Voice Gallery */}
      <div className="space-y-4">
        <h3 className="font-display text-2xl sm:text-3xl text-[var(--text)]">
          Voice Audition Gallery
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {VOICE_CATALOG.map((voice, idx) => {
            const busy = auditioningVoice === voice.id;
            return (
              <div
                key={voice.id}
                style={{ ['--i' as string]: idx }}
                className="animate-cascade studio-card studio-card-interactive p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-[var(--text)]">{voice.name}</span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded studio-surface-2 text-[var(--text-muted)]">
                      {voice.locale}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-1">{voice.style}</p>
                </div>
                <button
                  onClick={() => handleAudition(voice.id, voice.language)}
                  disabled={auditioningVoice !== null}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl btn-ghost-studio text-xs font-medium disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                  )}
                  {busy ? 'Synthesizing Sample...' : 'Play Audition'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
