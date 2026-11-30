/**
 * Persistent Local Storage Engine (IndexedDB via `idb` in Browser/WebWorker/Android,
 * with automatic deterministic Map fallback in Node.js test/CLI environments).
 */

import { openDB, IDBPDatabase } from 'idb';
import { Book, Bookmark, PipelineJob, PlaybackProgress } from '../types';

const DB_NAME = 'audioscribe_v2_db';
const DB_VERSION = 1;

class StorageEngine {
  private dbPromise: Promise<IDBPDatabase> | null = null;

  private memBooks = new Map<string, Book>();
  private memJobs = new Map<string, PipelineJob>();
  private memAudio = new Map<string, ArrayBuffer>();
  private memProgress = new Map<string, PlaybackProgress>();
  private memBookmarks = new Map<string, Bookmark>();

  private get hasIndexedDb(): boolean {
    return typeof indexedDB !== 'undefined';
  }

  private getDb(): Promise<IDBPDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('books')) {
            db.createObjectStore('books', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('jobs')) {
            db.createObjectStore('jobs', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('audioChunks')) {
            db.createObjectStore('audioChunks');
          }
          if (!db.objectStoreNames.contains('progress')) {
            db.createObjectStore('progress', { keyPath: 'bookId' });
          }
          if (!db.objectStoreNames.contains('bookmarks')) {
            const bm = db.createObjectStore('bookmarks', { keyPath: 'id' });
            bm.createIndex('by_book', 'bookId');
          }
        }
      });
    }
    return this.dbPromise;
  }

  async saveBook(book: Book): Promise<void> {
    const clone = structuredClone(book);
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      await db.put('books', clone);
    } else {
      this.memBooks.set(clone.id, clone);
    }
  }

  async getBook(bookId: string): Promise<Book | undefined> {
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      return await db.get('books', bookId);
    }
    const found = this.memBooks.get(bookId);
    return found ? structuredClone(found) : undefined;
  }

  async listBooks(): Promise<Book[]> {
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      const all = (await db.getAll('books')) as Book[];
      return all.sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return Array.from(this.memBooks.values())
      .map(b => structuredClone(b))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async deleteBook(bookId: string): Promise<void> {
    const book = await this.getBook(bookId);
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      await db.delete('books', bookId);
      await db.delete('progress', bookId);
      if (book) {
        const tx = db.transaction('audioChunks', 'readwrite');
        for (const chunk of book.chunks) {
          await tx.store.delete(chunk.audioKey);
        }
        await tx.done;
      }
      const bms = await this.getBookmarks(bookId);
      const bmTx = db.transaction('bookmarks', 'readwrite');
      for (const bm of bms) {
        await bmTx.store.delete(bm.id);
      }
      await bmTx.done;
    } else {
      this.memBooks.delete(bookId);
      this.memProgress.delete(bookId);
      if (book) {
        for (const chunk of book.chunks) {
          this.memAudio.delete(chunk.audioKey);
        }
      }
      for (const [id, bm] of this.memBookmarks.entries()) {
        if (bm.bookId === bookId) this.memBookmarks.delete(id);
      }
    }
  }

  async saveJob(job: PipelineJob): Promise<void> {
    const clone = structuredClone(job);
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      await db.put('jobs', clone);
    } else {
      this.memJobs.set(clone.id, clone);
    }
  }

  async getJob(jobId: string): Promise<PipelineJob | undefined> {
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      return await db.get('jobs', jobId);
    }
    const found = this.memJobs.get(jobId);
    return found ? structuredClone(found) : undefined;
  }

  async getLatestJobForBook(bookId: string): Promise<PipelineJob | undefined> {
    const all: PipelineJob[] = this.hasIndexedDb
      ? await (await this.getDb()).getAll('jobs')
      : Array.from(this.memJobs.values());
    return all
      .filter(j => j.bookId === bookId)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  }

  async saveAudioChunk(key: string, wavBuffer: ArrayBuffer): Promise<void> {
    const copy = wavBuffer.slice(0);
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      await db.put('audioChunks', copy, key);
    } else {
      this.memAudio.set(key, copy);
    }
  }

  async getAudioChunk(key: string): Promise<ArrayBuffer | undefined> {
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      return await db.get('audioChunks', key);
    }
    const buf = this.memAudio.get(key);
    return buf ? buf.slice(0) : undefined;
  }

  async hasAudioChunk(key: string): Promise<boolean> {
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      const found = await db.getKey('audioChunks', key);
      return found !== undefined;
    }
    return this.memAudio.has(key);
  }

  async saveProgress(progress: PlaybackProgress): Promise<void> {
    const clone = structuredClone(progress);
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      await db.put('progress', clone);
    } else {
      this.memProgress.set(clone.bookId, clone);
    }
  }

  async getProgress(bookId: string): Promise<PlaybackProgress | undefined> {
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      return await db.get('progress', bookId);
    }
    const found = this.memProgress.get(bookId);
    return found ? structuredClone(found) : undefined;
  }

  async saveBookmark(bookmark: Bookmark): Promise<void> {
    const clone = structuredClone(bookmark);
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      await db.put('bookmarks', clone);
    } else {
      this.memBookmarks.set(clone.id, clone);
    }
  }

  async getBookmarks(bookId: string): Promise<Bookmark[]> {
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      const list = (await db.getAllFromIndex('bookmarks', 'by_book', bookId)) as Bookmark[];
      return list.sort((a, b) => a.chunkIndex - b.chunkIndex || a.offsetSec - b.offsetSec);
    }
    return Array.from(this.memBookmarks.values())
      .filter(b => b.bookId === bookId)
      .sort((a, b) => a.chunkIndex - b.chunkIndex || a.offsetSec - b.offsetSec);
  }

  async deleteBookmark(bookmarkId: string): Promise<void> {
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      await db.delete('bookmarks', bookmarkId);
    } else {
      this.memBookmarks.delete(bookmarkId);
    }
  }

  async getStorageStats(): Promise<{ booksCount: number; audioBytes: number }> {
    const books = await this.listBooks();
    const audioBytes = books.reduce(
      (sum, b) => sum + b.chunks.reduce((cs, c) => cs + (c.sizeBytes || 0), 0),
      0
    );
    return { booksCount: books.length, audioBytes };
  }

  async clearAll(): Promise<void> {
    if (this.hasIndexedDb) {
      const db = await this.getDb();
      await Promise.all([
        db.clear('books'),
        db.clear('jobs'),
        db.clear('audioChunks'),
        db.clear('progress'),
        db.clear('bookmarks')
      ]);
    }
    this.memBooks.clear();
    this.memJobs.clear();
    this.memAudio.clear();
    this.memProgress.clear();
    this.memBookmarks.clear();
  }
}

export const storage = new StorageEngine();
