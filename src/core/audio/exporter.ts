/**
 * Audiobook Export Mastering Engine
 * 1. M4B Audiobook Container (.m4b):
 *    - AAC-LC 64 kbps audio via Mediabunny + FFmpeg libavcodec WASM
 *    - ISO BMFF major_brand = 'M4B '
 *    - Embedded Nero `chpl` chapter table inside `moov -> udta -> chpl`
 *      (UTF-8 chapter titles for both English and বাংলা, 100ns precision,
 *      recognized by Apple Books, VLC, Smart AudioBook Player, Voice, ffprobe)
 * 2. Per-Chapter MP3s (.mp3) + ZIP Archive (.zip):
 *    - MPEG Layer III encoding via @breezystack/lamejs
 *    - UTF-16 ID3v2.3 metadata tags (TIT2, TPE1, TALB, TRCK, TCON)
 */

import {
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  Mp4OutputFormat,
  Output,
  canEncodeAudio
} from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { Mp3Encoder } from '@breezystack/lamejs';
import { zipSync } from 'fflate';
import { Book, ChapterMp3Artifact, M4bExportArtifact } from '../types';
import { UNIFIED_SAMPLE_RATE, decodeWav, resampleLinearOrCubic } from './wav';

let aacInitialized = false;

async function ensureAacEncoder(): Promise<void> {
  if (aacInitialized) return;
  const workerSymbol = Symbol.for('@mediabunny/aac-encoder:workerUrl');
  const g = globalThis as Record<symbol, unknown>;

  if (!g[workerSymbol]) {
    const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined';
    if (isNode) {
      const pathMod = await import('node:path');
      const fsMod = await import('node:fs');
      const candidate = pathMod.resolve(process.cwd(), 'public/wasm/aac-encoder.worker.cjs');
      if (fsMod.existsSync(candidate)) {
        g[workerSymbol] = candidate;
      }
    } else {
      const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
      g[workerSymbol] = `${baseUrl}wasm/aac-encoder.worker.js`;
    }
  }

  const nativeSupported = await canEncodeAudio('aac').catch(() => false);
  if (!nativeSupported) {
    registerAacEncoder();
  }
  aacInitialized = true;
}

export function slugifyFilename(input: string, fallback = 'audiobook'): string {
  const cleaned = input
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70);
  return cleaned || fallback;
}

/**
 * Builds an ID3v2.3 tag header with UTF-16LE BOM frames so English AND Bengali
 * titles/authors display properly in every media player.
 */
export function buildId3v2Tag(meta: {
  title: string;
  artist: string;
  album: string;
  track: string;
  genre?: string;
}): Uint8Array {
  const encodeFrame = (id: string, value: string): Uint8Array => {
    // Text encoding 0x01 = UTF-16 with BOM (0xFF 0xFE)
    const strBytes = new Uint8Array(1 + 2 + value.length * 2);
    strBytes[0] = 0x01;
    strBytes[1] = 0xff;
    strBytes[2] = 0xfe;
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      strBytes[3 + i * 2] = code & 0xff;
      strBytes[3 + i * 2 + 1] = (code >> 8) & 0xff;
    }

    const frame = new Uint8Array(10 + strBytes.length);
    for (let i = 0; i < 4; i++) frame[i] = id.charCodeAt(i);
    const dv = new DataView(frame.buffer);
    dv.setUint32(4, strBytes.length, false);
    // flags 2 bytes = 0
    frame.set(strBytes, 10);
    return frame;
  };

  const frames = [
    encodeFrame('TIT2', meta.title),
    encodeFrame('TPE1', meta.artist),
    encodeFrame('TALB', meta.album),
    encodeFrame('TRCK', meta.track),
    encodeFrame('TCON', meta.genre || 'Audiobook')
  ];

  const bodyLen = frames.reduce((s, f) => s + f.length, 0);
  const out = new Uint8Array(10 + bodyLen);
  out[0] = 0x49; // 'I'
  out[1] = 0x44; // 'D'
  out[2] = 0x33; // '3'
  out[3] = 0x03; // v2.3.0
  out[4] = 0x00;
  out[5] = 0x00;
  // Synchsafe 28-bit integer
  out[6] = (bodyLen >> 21) & 0x7f;
  out[7] = (bodyLen >> 14) & 0x7f;
  out[8] = (bodyLen >> 7) & 0x7f;
  out[9] = bodyLen & 0x7f;

  let offset = 10;
  for (const f of frames) {
    out.set(f, offset);
    offset += f.length;
  }
  return out;
}

export function encodeMp3WithTags(
  samples: Float32Array,
  sampleRate: number,
  meta: { title: string; artist: string; album: string; track: string },
  kbps = 64
): Uint8Array {
  const pcm16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    pcm16[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
  }

  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const mp3Parts: Uint8Array[] = [buildId3v2Tag(meta)];
  const blockSize = 1152;

  for (let i = 0; i < pcm16.length; i += blockSize) {
    const block = pcm16.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(block);
    if (encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded.buffer, encoded.byteOffset, encoded.byteLength).slice());
    }
  }
  const tail = encoder.flush();
  if (tail.length > 0) {
    mp3Parts.push(new Uint8Array(tail.buffer, tail.byteOffset, tail.byteLength).slice());
  }

  const total = mp3Parts.reduce((acc, p) => acc + p.byteLength, 0);
  const merged = new Uint8Array(total);
  let off = 0;
  for (const part of mp3Parts) {
    merged.set(part, off);
    off += part.byteLength;
  }
  return merged;
}

/**
 * Builds a complete `chpl` ISO BMFF atom `[size(4), 'chpl'(4), version=1(1), flags=0(3), reserved=0(1), count(4), entries...]`
 * matching FFmpeg `mov_write_chpl_tag` byte-for-byte.
 */
export function buildChplAtom(chapters: Array<{ startSec: number; title: string }>): Uint8Array {
  const enc = new TextEncoder();
  const items = chapters.map(ch => {
    const rawUtf8 = enc.encode(ch.title);
    const titleBytes = rawUtf8.byteLength <= 255 ? rawUtf8 : rawUtf8.subarray(0, 255);
    const start100ns = BigInt(Math.max(0, Math.round(ch.startSec * 10_000_000)));
    return { start100ns, titleBytes };
  });

  const payloadLen = 9 + items.reduce((s, it) => s + 8 + 1 + it.titleBytes.byteLength, 0);
  const totalLen = 8 + payloadLen;
  const atom = new Uint8Array(totalLen);
  const dv = new DataView(atom.buffer);

  dv.setUint32(0, totalLen, false);
  atom[4] = 0x63; // 'c'
  atom[5] = 0x68; // 'h'
  atom[6] = 0x70; // 'p'
  atom[7] = 0x6c; // 'l'
  atom[8] = 1; // version = 1
  // flags [9..11] = 0, reserved [12] = 0
  dv.setUint32(13, items.length, false);

  let off = 17;
  for (const it of items) {
    dv.setBigUint64(off, it.start100ns, false);
    off += 8;
    atom[off++] = it.titleBytes.byteLength;
    atom.set(it.titleBytes, off);
    off += it.titleBytes.byteLength;
  }
  return atom;
}

/**
 * Injects the `chpl` chapter atom into `moov -> udta -> chpl` of an MP4 buffer
 * where `fastStart: false` places `moov` at the end of the file (so `mdat` sample
 * offsets in `stco`/`co64` remain 100% untouched), and sets `ftyp` brand to `M4B `.
 */
export function finalizeM4bContainer(
  mp4Bytes: Uint8Array,
  chapters: Array<{ startSec: number; title: string }>
): Uint8Array {
  const readFourCC = (buf: Uint8Array, off: number) =>
    String.fromCharCode(buf[off], buf[off + 1], buf[off + 2], buf[off + 3]);

  const dvIn = new DataView(mp4Bytes.buffer, mp4Bytes.byteOffset, mp4Bytes.byteLength);

  // Patch ftyp major_brand -> 'M4B '
  if (mp4Bytes.byteLength >= 16 && readFourCC(mp4Bytes, 4) === 'ftyp') {
    mp4Bytes[8] = 0x4d; // 'M'
    mp4Bytes[9] = 0x34; // '4'
    mp4Bytes[10] = 0x42; // 'B'
    mp4Bytes[11] = 0x20; // ' '
  }

  if (chapters.length === 0) return mp4Bytes;

  // Locate top-level 'moov' box
  let pos = 0;
  let moovOffset = -1;
  let moovSize = 0;
  while (pos + 8 <= mp4Bytes.byteLength) {
    const size = dvIn.getUint32(pos, false);
    const type = readFourCC(mp4Bytes, pos + 4);
    if (size < 8) break;
    if (type === 'moov') {
      moovOffset = pos;
      moovSize = size;
      break;
    }
    pos += size;
  }

  if (moovOffset < 0) return mp4Bytes;

  const chplAtom = buildChplAtom(chapters);

  // Search for 'udta' inside 'moov'
  let subPos = moovOffset + 8;
  const moovEnd = moovOffset + moovSize;
  let udtaOffset = -1;
  let udtaSize = 0;

  while (subPos + 8 <= moovEnd) {
    const sz = dvIn.getUint32(subPos, false);
    const tp = readFourCC(mp4Bytes, subPos + 4);
    if (sz < 8) break;
    if (tp === 'udta') {
      udtaOffset = subPos;
      udtaSize = sz;
      break;
    }
    subPos += sz;
  }

  if (udtaOffset >= 0) {
    // Insert chplAtom at the end of existing udta box
    const insertAt = udtaOffset + udtaSize;
    const out = new Uint8Array(mp4Bytes.byteLength + chplAtom.byteLength);
    out.set(mp4Bytes.subarray(0, insertAt), 0);
    out.set(chplAtom, insertAt);
    out.set(mp4Bytes.subarray(insertAt), insertAt + chplAtom.byteLength);

    const dvOut = new DataView(out.buffer);
    dvOut.setUint32(moovOffset, moovSize + chplAtom.byteLength, false);
    dvOut.setUint32(udtaOffset, udtaSize + chplAtom.byteLength, false);
    return out;
  } else {
    // Wrap chplAtom inside a brand-new udta box at the end of moov
    const newUdtaSize = 8 + chplAtom.byteLength;
    const udtaBox = new Uint8Array(newUdtaSize);
    const dvUdta = new DataView(udtaBox.buffer);
    dvUdta.setUint32(0, newUdtaSize, false);
    udtaBox[4] = 0x75; // 'u'
    udtaBox[5] = 0x64; // 'd'
    udtaBox[6] = 0x74; // 't'
    udtaBox[7] = 0x61; // 'a'
    udtaBox.set(chplAtom, 8);

    const insertAt = moovEnd;
    const out = new Uint8Array(mp4Bytes.byteLength + udtaBox.byteLength);
    out.set(mp4Bytes.subarray(0, insertAt), 0);
    out.set(udtaBox, insertAt);
    out.set(mp4Bytes.subarray(insertAt), insertAt + udtaBox.byteLength);

    const dvOut = new DataView(out.buffer);
    dvOut.setUint32(moovOffset, moovSize + udtaBox.byteLength, false);
    return out;
  }
}

export async function exportBookChapterMp3s(
  book: Book,
  getChunkWav: (audioKey: string) => Promise<ArrayBuffer | undefined>,
  onProgress?: (completedChapters: number, totalChapters: number) => void
): Promise<ChapterMp3Artifact[]> {
  const readyChunks = book.chunks.filter(c => c.status === 'ready');
  if (readyChunks.length === 0) {
    throw new Error('No synthesized audio chunks available to export.');
  }

  const artifacts: ChapterMp3Artifact[] = [];
  const nonEmptyChapters = book.chapters.filter(ch =>
    readyChunks.some(c => c.chapterIndex === ch.index)
  );
  const chaptersToExport = nonEmptyChapters.length > 0
    ? nonEmptyChapters
    : [{ id: 'ch-1', index: 0, title: book.title, level: 1, startPage: 1, endPage: book.pageCount, chunkIndices: readyChunks.map(c => c.index), durationMs: 0 }];

  for (let idx = 0; idx < chaptersToExport.length; idx++) {
    const ch = chaptersToExport[idx];
    const chChunks = nonEmptyChapters.length > 0
      ? readyChunks.filter(c => c.chapterIndex === ch.index).sort((a, b) => a.index - b.index)
      : readyChunks;

    const pcmParts: Float32Array[] = [];
    for (const chunk of chChunks) {
      const wavBuf = await getChunkWav(chunk.audioKey);
      if (!wavBuf) continue;
      const decoded = decodeWav(wavBuf);
      const unified = resampleLinearOrCubic(decoded.samples, decoded.sampleRate, UNIFIED_SAMPLE_RATE);
      pcmParts.push(unified);
    }

    const totalSamples = pcmParts.reduce((s, a) => s + a.length, 0);
    if (totalSamples === 0) continue;

    const merged = new Float32Array(totalSamples);
    let offset = 0;
    for (const p of pcmParts) {
      merged.set(p, offset);
      offset += p.length;
    }

    const trackNum = String(idx + 1).padStart(2, '0');
    const mp3Bytes = encodeMp3WithTags(merged, UNIFIED_SAMPLE_RATE, {
      title: ch.title,
      artist: book.author || 'AudioScribe',
      album: book.title,
      track: `${idx + 1}/${chaptersToExport.length}`
    });

    artifacts.push({
      chapterIndex: ch.index,
      chapterTitle: ch.title,
      fileName: `${trackNum}-${slugifyFilename(ch.title, `chapter-${idx + 1}`)}.mp3`,
      bytes: mp3Bytes,
      durationSec: Number((totalSamples / UNIFIED_SAMPLE_RATE).toFixed(2))
    });

    onProgress?.(idx + 1, chaptersToExport.length);
  }

  return artifacts;
}

export function bundleChapterMp3sAsZip(bookTitle: string, chapters: ChapterMp3Artifact[]): {
  fileName: string;
  bytes: Uint8Array;
} {
  const entries: Record<string, Uint8Array> = {};
  for (const ch of chapters) {
    entries[ch.fileName] = ch.bytes;
  }
  const zipped = zipSync(entries, { level: 0 }); // MP3 is already compressed; store level 0 is instant
  return {
    fileName: `${slugifyFilename(bookTitle)}-chapters-mp3.zip`,
    bytes: zipped
  };
}

export async function exportBookM4b(
  book: Book,
  getChunkWav: (audioKey: string) => Promise<ArrayBuffer | undefined>,
  onProgress?: (doneChunks: number, totalChunks: number) => void
): Promise<M4bExportArtifact> {
  await ensureAacEncoder();

  const readyChunks = book.chunks
    .filter(c => c.status === 'ready')
    .sort((a, b) => a.index - b.index);

  if (readyChunks.length === 0) {
    throw new Error('No synthesized audio chunks available for M4B export.');
  }

  // Group chunks by chapter order so chapter timestamps align monotonically
  const chapterMarkers: Array<{ startSec: number; title: string }> = [];
  const target = new BufferTarget();
  // fastStart: false keeps moov at end of file so appending udta/chpl preserves all mdat offsets
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target
  });

  output.setMetadataTags({
    title: book.title,
    artist: book.author || 'AudioScribe Neural Studio',
    album: book.title,
    genre: 'Audiobook',
    comment: 'Generated locally offline with AudioScribe (Kokoro-82M & Meta MMS-TTS)'
  });

  const audioSource = new AudioSampleSource({
    codec: 'aac',
    bitrate: 64_000
  });
  output.addAudioTrack(audioSource);
  await output.start();

  let cumulativeSamples = 0;
  let lastChapterIdx = -1;

  try {
    for (let i = 0; i < readyChunks.length; i++) {
      const chunk = readyChunks[i];
      const wavBuf = await getChunkWav(chunk.audioKey);
      if (!wavBuf) continue;

      const decoded = decodeWav(wavBuf);
      const samples = resampleLinearOrCubic(decoded.samples, decoded.sampleRate, UNIFIED_SAMPLE_RATE);
      if (samples.length === 0) continue;

      if (chunk.chapterIndex !== lastChapterIdx) {
        const chapterObj = book.chapters.find(c => c.index === chunk.chapterIndex);
        chapterMarkers.push({
          startSec: cumulativeSamples / UNIFIED_SAMPLE_RATE,
          title: chapterObj?.title || `Chapter ${chunk.chapterIndex + 1}`
        });
        lastChapterIdx = chunk.chapterIndex;
      }

      const sample = new AudioSample({
        data: samples,
        format: 'f32',
        numberOfChannels: 1,
        sampleRate: UNIFIED_SAMPLE_RATE,
        timestamp: cumulativeSamples / UNIFIED_SAMPLE_RATE
      });
      await audioSource.add(sample);
      sample.close();

      cumulativeSamples += samples.length;
      onProgress?.(i + 1, readyChunks.length);
    }

    await output.finalize();
  } finally {
    audioSource.close();
  }

  if (!target.buffer) {
    throw new Error('M4B muxer produced an empty buffer.');
  }

  const finalized = finalizeM4bContainer(new Uint8Array(target.buffer), chapterMarkers);

  return {
    fileName: `${slugifyFilename(book.title)}.m4b`,
    bytes: finalized,
    durationSec: Number((cumulativeSamples / UNIFIED_SAMPLE_RATE).toFixed(2)),
    chapterCount: chapterMarkers.length
  };
}
