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
        <h2 className="text-3xl font-semibold text-ink-900">On-Device Neural Models &amp; Voices</h2>
        <p className="text-sm text-ink-500 mt-1">
          Models execute locally via WebAssembly SIMD inside a background worker. Once cached,
          synthesis runs 100% offline with zero cloud telemetry.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {MODEL_CATALOG.map(model => {
          const st = statuses[model.id];
          const isReady = st?.state === 'ready';
          const isDownloading = st?.state === 'downloading';

          return (
            <div
              key={model.id}
              className="bg-white rounded-2xl border border-paper-300 p-6 shadow-sm flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 rounded-xl bg-paper-100 text-amber-600">
                      <Cpu className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-ink-900">{model.name}</h3>
                      <span className="text-xs text-ink-500">
                        {model.dtype.toUpperCase()} ONNX • ~{model.approxSizeMb} MB • {model.license}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                      isReady
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-paper-100 text-ink-600 border border-paper-300'
                    }`}
                  >
                    {isReady ? 'Offline Ready' : isDownloading ? `${st.progress}%` : 'On-Demand'}
                  </span>
                </div>

                <p className="text-sm text-ink-700 mt-3 leading-relaxed">{model.description}</p>
              </div>

              {isDownloading && (
                <div className="space-y-1">
                  <div className="h-2 rounded-full bg-paper-200 overflow-hidden">
                    <div
                      className="h-full bg-amber-600 transition-all"
                      style={{ width: `${st?.progress || 5}%` }}
                    />
                  </div>
                  <p className="text-xs text-ink-500">{st?.statusText}</p>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between border-t border-paper-200">
                <span className="text-xs text-ink-500">Repo: {model.repoId}</span>
                {isReady && st?.loadedInMemory ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" /> Loaded in Worker
                  </span>
                ) : (
                  <button
                    onClick={() => handlePreload(model.id)}
                    disabled={isDownloading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-ink-900 hover:bg-ink-800 text-paper-50 text-xs font-medium transition disabled:opacity-50"
                  >
                    {isDownloading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudDownload className="w-3.5 h-3.5" />
                    )}
                    {isReady ? 'Warm Up in Memory' : 'Download & Cache Offline'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Voice Gallery */}
      <div className="space-y-4">
        <h3 className="text-xl font-semibold text-ink-900">Voice Audition Gallery</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {VOICE_CATALOG.map(voice => {
            const busy = auditioningVoice === voice.id;
            return (
              <div
                key={voice.id}
                className="bg-white rounded-xl border border-paper-200 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-ink-900">{voice.name}</span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-paper-100 text-ink-600">
                      {voice.locale}
                    </span>
                  </div>
                  <p className="text-xs text-ink-500 mt-1">{voice.style}</p>
                </div>
                <button
                  onClick={() => handleAudition(voice.id, voice.language)}
                  disabled={auditioningVoice !== null}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-paper-100 hover:bg-paper-200 text-ink-800 text-xs font-medium transition disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  {busy ? 'Synthesizing Sample...' : 'Play Sample'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
