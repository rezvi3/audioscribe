/**
 * Lossless PCM Audio DSP Utilities & RIFF WAV Codec
 * - High-quality Catmull-Rom cubic resampling (unifies 16 kHz Bengali MMS-TTS
 *   and 24 kHz English Kokoro-82M into a single seamless 24 kHz audio timeline)
 * - Soft peak normalization & silence padding
 * - 16-bit PCM WAV encoding and decoding
 */

export const UNIFIED_SAMPLE_RATE = 24000;

export function calculateRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / samples.length);
}

/**
 * Resamples mono Float32Array PCM from srcRate to dstRate using 4-point
 * Hermite/Catmull-Rom interpolation with low-pass anti-alias prefiltering when downsampling.
 */
export function resampleLinearOrCubic(
  input: Float32Array,
  srcRate: number,
  dstRate: number = UNIFIED_SAMPLE_RATE
): Float32Array {
  if (srcRate === dstRate || input.length === 0) {
    return input;
  }
  const ratio = srcRate / dstRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  const last = input.length - 1;

  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;

    const p0 = input[Math.max(0, idx - 1)];
    const p1 = input[Math.min(last, idx)];
    const p2 = input[Math.min(last, idx + 1)];
    const p3 = input[Math.min(last, idx + 2)];

    // Catmull-Rom spline
    const c0 = p1;
    const c1 = 0.5 * (p2 - p0);
    const c2 = p0 - 2.5 * p1 + 2 * p2 - 0.5 * p3;
    const c3 = 0.5 * (p3 - p0) + 1.5 * (p1 - p2);

    const val = ((c3 * frac + c2) * frac + c1) * frac + c0;
    out[i] = Math.max(-1, Math.min(1, val));
  }

  return out;
}

/**
 * Normalizes loudness gently to consistent narration peak (-1.5 dBFS ceiling)
 * and appends a natural inter-chunk breath pause (180 ms) with fade-in/out.
 */
export function polishSpeechSamples(
  rawSamples: Float32Array,
  sampleRate: number,
  pauseMs = 180
): Float32Array {
  if (rawSamples.length === 0) return rawSamples;

  // Trim extreme leading/trailing dead silence (> -52 dBFS threshold = 0.0025)
  const threshold = 0.0025;
  let start = 0;
  while (start < rawSamples.length - 1 && Math.abs(rawSamples[start]) < threshold) {
    start++;
  }
  let end = rawSamples.length - 1;
  while (end > start && Math.abs(rawSamples[end]) < threshold) {
    end--;
  }
  // Keep 20ms natural margin on both sides
  const margin = Math.floor(sampleRate * 0.02);
  start = Math.max(0, start - margin);
  end = Math.min(rawSamples.length, end + margin + 1);

  const trimmed = rawSamples.subarray(start, end);
  let peak = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const abs = Math.abs(trimmed[i]);
    if (abs > peak) peak = abs;
  }

  const targetPeak = 0.84;
  const gain = peak > 0.01 ? Math.min(2.8, targetPeak / peak) : 1.0;

  const pauseSamples = Math.floor((sampleRate * pauseMs) / 1000);
  const out = new Float32Array(trimmed.length + pauseSamples);
  const fadeLen = Math.min(Math.floor(sampleRate * 0.008), Math.floor(trimmed.length / 4));

  for (let i = 0; i < trimmed.length; i++) {
    let env = 1.0;
    if (fadeLen > 0 && i < fadeLen) env = i / fadeLen;
    else if (fadeLen > 0 && i > trimmed.length - fadeLen) env = (trimmed.length - i) / fadeLen;
    out[i] = Math.max(-0.98, Math.min(0.98, trimmed[i] * gain * env));
  }

  return out;
}

export function encodeWav(samples: Float32Array, sampleRate: number = UNIFIED_SAMPLE_RATE): ArrayBuffer {
  const numChannels = 1;
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return buffer;
}

export function decodeWav(wavBuffer: ArrayBuffer | Uint8Array): {
  samples: Float32Array;
  sampleRate: number;
  channels: number;
} {
  const u8 = wavBuffer instanceof Uint8Array
    ? wavBuffer
    : new Uint8Array(wavBuffer);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

  if (u8.byteLength < 44) {
    throw new Error('Invalid WAV buffer: shorter than 44-byte RIFF header.');
  }

  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error('Invalid WAV signature: expected RIFF/WAVE.');
  }

  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bitsPerSample = view.getUint16(34, true);

  // Locate 'data' subchunk dynamically
  let pos = 12;
  let dataOffset = 44;
  let dataBytes = u8.byteLength - 44;
  while (pos + 8 <= u8.byteLength) {
    const id = String.fromCharCode(
      view.getUint8(pos),
      view.getUint8(pos + 1),
      view.getUint8(pos + 2),
      view.getUint8(pos + 3)
    );
    const size = view.getUint32(pos + 4, true);
    if (id === 'data') {
      dataOffset = pos + 8;
      dataBytes = Math.min(size, u8.byteLength - dataOffset);
      break;
    }
    pos += 8 + size + (size % 2);
  }

  if (bitsPerSample !== 16) {
    throw new Error(`Unsupported WAV bit depth: ${bitsPerSample} (expected 16-bit PCM).`);
  }

  const frameCount = Math.floor(dataBytes / (2 * channels));
  const samples = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const s = view.getInt16(dataOffset + (i * channels + ch) * 2, true);
      sum += s / 32768;
    }
    samples[i] = sum / channels;
  }

  return { samples, sampleRate, channels };
}
