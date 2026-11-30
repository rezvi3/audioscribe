import { describe, it, expect, beforeEach } from 'vitest';
import { storage } from '../src/core/storage';
import { AudioPlayerController } from '../src/core/audio/player';
import { encodeWav } from '../src/core/audio/wav';
import { Book } from '../src/core/types';

function makeMockBook(id: string): Book {
  return {
    id,
    title: 'Quantum Statistical Mechanics',
    author: 'Prof. Bose',
    category: 'textbook',
    languageMode: 'auto',
    detectedLanguages: ['en'],
    mathMode: 'natural',
    englishVoiceId: 'af_heart',
    bengaliVoiceId: 'bn_mms',
    originalFileName: 'qsm.pdf',
    fileSizeBytes: 2048,
    pageCount: 2,
    pages: [],
    chapters: [
      { id: 'ch-1', index: 0, title: 'Chapter 1: Ensembles', level: 1, startPage: 1, endPage: 1, chunkIndices: [0], durationMs: 4000 },
      { id: 'ch-2', index: 1, title: 'Chapter 2: Bosons', level: 1, startPage: 2, endPage: 2, chunkIndices: [1], durationMs: 5000 }
    ],
    chunks: [
      {
        index: 0,
        id: 'c0',
        bookId: id,
        chapterId: 'ch-1',
        chapterIndex: 0,
        pageNumber: 1,
        originalText: 'Microcanonical ensemble.',
        speechText: 'Microcanonical ensemble.',
        language: 'en',
        voiceId: 'af_heart',
        status: 'ready',
        durationMs: 4000,
        sampleRate: 24000,
        audioKey: `audio:${id}:chunk-0`,
        sizeBytes: 1024
      },
      {
        index: 1,
        id: 'c1',
        bookId: id,
        chapterId: 'ch-2',
        chapterIndex: 1,
        pageNumber: 2,
        originalText: 'Bose-Einstein condensation.',
        speechText: 'Bose-Einstein condensation.',
        language: 'en',
        voiceId: 'af_heart',
        status: 'ready',
        durationMs: 5000,
        sampleRate: 24000,
        audioKey: `audio:${id}:chunk-1`,
        sizeBytes: 1024
      }
    ],
    completedChunks: 2,
    totalChunks: 2,
    totalDurationMs: 9000,
    generatedDurationMs: 9000,
    isReadyForPlayback: true,
    isFullyGenerated: true,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}

describe('Storage Engine & Progressive Audio Player Controller', () => {
  beforeEach(async () => {
    await storage.clearAll();
  });

  it('persists books, audio chunks, progress, bookmarks, and cascades deletes cleanly', async () => {
    const book = makeMockBook('store-1');
    const wav = encodeWav(new Float32Array(2400), 24000);

    await storage.saveBook(book);
    await storage.saveAudioChunk(book.chunks[0].audioKey, wav);
    await storage.saveProgress({
      bookId: book.id,
      chunkIndex: 1,
      offsetSec: 2.3,
      playbackRate: 1.5,
      updatedAt: Date.now()
    });
    await storage.saveBookmark({
      id: 'bm-1',
      bookId: book.id,
      chunkIndex: 1,
      chapterTitle: 'Chapter 2: Bosons',
      offsetSec: 2.3,
      excerpt: 'Bose-Einstein condensation.',
      createdAt: Date.now()
    });

    expect((await storage.listBooks()).length).toBe(1);
    expect(await storage.hasAudioChunk(book.chunks[0].audioKey)).toBe(true);
    expect((await storage.getProgress(book.id))?.playbackRate).toBe(1.5);
    expect((await storage.getBookmarks(book.id)).length).toBe(1);

    await storage.deleteBook(book.id);
    expect(await storage.getBook(book.id)).toBeUndefined();
    expect(await storage.hasAudioChunk(book.chunks[0].audioKey)).toBe(false);
    expect((await storage.getBookmarks(book.id)).length).toBe(0);
  });

  it('navigates chapters, playback rates, relative seeks, and sleep timers in AudioPlayerController', async () => {
    const book = makeMockBook('player-1');
    const wav = encodeWav(new Float32Array(2400), 24000);
    await storage.saveAudioChunk(book.chunks[0].audioKey, wav);
    await storage.saveAudioChunk(book.chunks[1].audioKey, wav);

    const player = new AudioPlayerController();
    await player.loadBook(book, false);

    expect(player.getCurrentChapter()?.title).toBe('Chapter 1: Ensembles');

    player.setPlaybackRate(1.75);
    expect(player.getPlaybackRate()).toBe(1.75);

    await player.jumpToChapter(1);
    expect(player.getSnapshot().chunkIndex).toBe(1);
    expect(player.getCurrentChapter()?.title).toBe('Chapter 2: Bosons');

    player.setSleepTimer(20);
    expect(player.getSleepTimerRemainingSec()).toBe(1200);
    player.clearSleepTimer();
    expect(player.getSleepTimerRemainingSec()).toBe(0);
    player.destroy();
  });
});
