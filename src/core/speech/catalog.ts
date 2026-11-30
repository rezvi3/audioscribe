/**
 * Curated Neural Model & Voice Catalog for AudioScribe
 * - English: Hexgrad Kokoro-82M v1.0 ONNX (q8 quantized, 24 kHz)
 * - Bengali: Meta MMS-TTS Bengali VITS ONNX (q8 quantized, 16 kHz -> unified 24 kHz)
 */

import { LanguageCode, ModelCatalogEntry, VoiceDefinition } from '../types';

export const MODEL_CATALOG: ModelCatalogEntry[] = [
  {
    id: 'kokoro-82m-en-q8',
    repoId: 'onnx-community/Kokoro-82M-v1.0-ONNX',
    name: 'Kokoro-82M v1.0 (English Neural TTS)',
    engine: 'kokoro',
    language: 'en',
    dtype: 'q8',
    approxSizeMb: 89,
    sampleRate: 24000,
    license: 'Apache-2.0',
    description:
      'State-of-the-art 82M StyleTTS2-based neural model delivering studio-grade US & British English narration directly on CPU/WASM.'
  },
  {
    id: 'mms-tts-ben-q8',
    repoId: 'payam1394/traxlate-mms-tts-ben',
    name: 'Meta MMS-TTS Bengali (বাংলা VITS)',
    engine: 'mms-vits',
    language: 'bn',
    dtype: 'q8',
    approxSizeMb: 37,
    sampleRate: 16000,
    license: 'CC-BY-NC-4.0 (Meta MMS)',
    description:
      'Quantized ONNX conversion of Meta Massively Multilingual Speech VITS acoustic model for native বাংলা script synthesis.'
  }
];

export const VOICE_CATALOG: VoiceDefinition[] = [
  {
    id: 'af_heart',
    name: 'Heart (Warm Editorial)',
    language: 'en',
    locale: 'en-US',
    gender: 'female',
    modelId: 'kokoro-82m-en-q8',
    style: 'Flagship warm, natural long-form audiobook narrator',
    sampleRate: 24000
  },
  {
    id: 'af_bella',
    name: 'Bella (Expressive Literary)',
    language: 'en',
    locale: 'en-US',
    gender: 'female',
    modelId: 'kokoro-82m-en-q8',
    style: 'Expressive cadence ideal for essays and narrative chapters',
    sampleRate: 24000
  },
  {
    id: 'af_nicole',
    name: 'Nicole (Calm Studio)',
    language: 'en',
    locale: 'en-US',
    gender: 'female',
    modelId: 'kokoro-82m-en-q8',
    style: 'Soft, articulate studio delivery for late-night study',
    sampleRate: 24000
  },
  {
    id: 'am_michael',
    name: 'Michael (Academic Baritone)',
    language: 'en',
    locale: 'en-US',
    gender: 'male',
    modelId: 'kokoro-82m-en-q8',
    style: 'Clear, authoritative baritone suited to physics & math textbooks',
    sampleRate: 24000
  },
  {
    id: 'am_fenrir',
    name: 'Fenrir (Deep Resonant)',
    language: 'en',
    locale: 'en-US',
    gender: 'male',
    modelId: 'kokoro-82m-en-q8',
    style: 'Rich, grounded voice for technical monographs',
    sampleRate: 24000
  },
  {
    id: 'bf_emma',
    name: 'Emma (British Editorial)',
    language: 'en',
    locale: 'en-GB',
    gender: 'female',
    modelId: 'kokoro-82m-en-q8',
    style: 'Crisp Received Pronunciation for classic literature & papers',
    sampleRate: 24000
  },
  {
    id: 'bm_george',
    name: 'George (British Lecturer)',
    language: 'en',
    locale: 'en-GB',
    gender: 'male',
    modelId: 'kokoro-82m-en-q8',
    style: 'Measured British academic delivery',
    sampleRate: 24000
  },
  {
    id: 'bm_fable',
    name: 'Fable (British Storyteller)',
    language: 'en',
    locale: 'en-GB',
    gender: 'male',
    modelId: 'kokoro-82m-en-q8',
    style: 'Engaging narrative tone',
    sampleRate: 24000
  },
  {
    id: 'bn_mms',
    name: 'প্রজ্ঞা • Progga (বাংলা Neural)',
    language: 'bn',
    locale: 'bn-BD',
    gender: 'male',
    modelId: 'mms-tts-ben-q8',
    style: 'Native বাংলা VITS neural articulation for Bengali books & bilingual guides',
    sampleRate: 24000
  }
];

export function getVoicesForLanguage(lang: LanguageCode): VoiceDefinition[] {
  return VOICE_CATALOG.filter(v => v.language === lang);
}

export function getVoiceById(voiceId: string): VoiceDefinition {
  return VOICE_CATALOG.find(v => v.id === voiceId) || VOICE_CATALOG[0];
}

export function getModelById(modelId: string): ModelCatalogEntry | undefined {
  return MODEL_CATALOG.find(m => m.id === modelId);
}
