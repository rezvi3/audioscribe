import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { unzipSync } from 'fflate';
import { decodeWav, encodeWav, resampleLinearOrCubic } from '../src/core/audio/wav';
import {
  bundleChapterMp3sAsZip,
  exportBookChapterMp3s,
  exportBookM4b
} from '../src/core/audio/exporter';
import { Book } from '../src/core/types';

function makeToneWav(freqHz: number, durationSec: number, sampleRate = 24000): ArrayBuffer {
  const n = Math.floor(sampleRate * durationSec);
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    samples[i] = 0.25 * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return encodeWav(samples, sampleRate);
}

describe('WAV Codec, 16->24 kHz Resampler, ID3v2 MP3s & M4B Chapter Mastering', () => {
  it('round-trips 16-bit PCM WAV and resamples 16 kHz to 24 kHz cleanly', () => {
    const raw16k = new Float32Array(16000);
    for (let i = 0; i < raw16k.length; i++) {
      raw16k[i] = 0.4 * Math.sin((2 * Math.PI * 300 * i) / 16000);
    }
    const resampled = resampleLinearOrCubic(raw16k, 16000, 24000);
    expect(resampled.length).toBe(24000);

    const wav = encodeWav(resampled, 24000);
    const decoded = decodeWav(wav);
    expect(decoded.sampleRate).toBe(24000);
    expect(decoded.channels).toBe(1);
    expect(decoded.samples.length).toBe(24000);
  });

  it('exports M4B with embedded EN + বাংলা chapter markers and per-chapter MP3s verified by ffprobe', async () => {
    const audioMap = new Map<string, ArrayBuffer>([
      ['audio:b1:chunk-0', makeToneWav(440, 1.5, 24000)],
      ['audio:b1:chunk-1', makeToneWav(554, 2.0, 24000)]
    ]);

    const mockBook: Book = {
      id: 'b1',
      title: 'Bilingual Physics Companion',
      author: 'AudioScribe Test',
      category: 'textbook',
      languageMode: 'auto',
      detectedLanguages: ['en', 'bn'],
      mathMode: 'natural',
      englishVoiceId: 'af_heart',
      bengaliVoiceId: 'bn_mms',
      originalFileName: 'companion.pdf',
      fileSizeBytes: 4096,
      pageCount: 2,
      pages: [],
      chapters: [
        {
          id: 'ch-1',
          index: 0,
          title: 'Chapter 1: Minimal Action',
          level: 1,
          startPage: 1,
          endPage: 1,
          chunkIndices: [0],
          durationMs: 1500
        },
        {
          id: 'ch-2',
          index: 1,
          title: 'অধ্যায় ২: সংরক্ষণ সূত্র',
          level: 1,
          startPage: 2,
          endPage: 2,
          chunkIndices: [1],
          durationMs: 2000
        }
      ],
      chunks: [
        {
          index: 0,
          id: 'c0',
          bookId: 'b1',
          chapterId: 'ch-1',
          chapterIndex: 0,
          pageNumber: 1,
          originalText: 'Action is stationary.',
          speechText: 'Action is stationary.',
          language: 'en',
          voiceId: 'af_heart',
          status: 'ready',
          durationMs: 1500,
          sampleRate: 24000,
          audioKey: 'audio:b1:chunk-0',
          sizeBytes: audioMap.get('audio:b1:chunk-0')!.byteLength
        },
        {
          index: 1,
          id: 'c1',
          bookId: 'b1',
          chapterId: 'ch-2',
          chapterIndex: 1,
          pageNumber: 2,
          originalText: 'শক্তি সংরক্ষিত থাকে।',
          speechText: 'শক্তি সংরক্ষিত থাকে.',
          language: 'bn',
          voiceId: 'bn_mms',
          status: 'ready',
          durationMs: 2000,
          sampleRate: 24000,
          audioKey: 'audio:b1:chunk-1',
          sizeBytes: audioMap.get('audio:b1:chunk-1')!.byteLength
        }
      ],
      completedChunks: 2,
      totalChunks: 2,
      totalDurationMs: 3500,
      generatedDurationMs: 3500,
      isReadyForPlayback: true,
      isFullyGenerated: true,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    const m4b = await exportBookM4b(mockBook, async k => audioMap.get(k));
    expect(m4b.chapterCount).toBe(2);
    expect(m4b.fileName.endsWith('.m4b')).toBe(true);

    const tmpFile = path.join(os.tmpdir(), `audioscribe-test-${Date.now()}.m4b`);
    fs.writeFileSync(tmpFile, m4b.bytes);
    try {
      const probe = JSON.parse(
        execFileSync(
          'ffprobe',
          ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_chapters', '-show_streams', tmpFile],
          { encoding: 'utf8' }
        )
      );
      expect(probe.format.tags.major_brand.trim()).toBe('M4B');
      expect(probe.format.tags.title).toBe('Bilingual Physics Companion');
      expect(probe.streams[0].codec_name).toBe('aac');
      expect(probe.chapters.length).toBe(2);
      expect(probe.chapters[0].tags.title).toBe('Chapter 1: Minimal Action');
      expect(probe.chapters[1].tags.title).toBe('অধ্যায় ২: সংরক্ষণ সূত্র');
    } finally {
      fs.unlinkSync(tmpFile);
    }

    const mp3Chapters = await exportBookChapterMp3s(mockBook, async k => audioMap.get(k));
    expect(mp3Chapters.length).toBe(2);
    // Verify ID3v2 header 'ID3'
    expect(String.fromCharCode(mp3Chapters[0].bytes[0], mp3Chapters[0].bytes[1], mp3Chapters[0].bytes[2])).toBe('ID3');

    const zipBundle = bundleChapterMp3sAsZip(mockBook.title, mp3Chapters);
    const unzipped = unzipSync(zipBundle.bytes);
    expect(Object.keys(unzipped).length).toBe(2);
  });
});
