import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PdfEngine } from '../src/core/pdf';
import { defaultNormalizer } from '../src/core/text';

const fixturesDir = path.resolve(import.meta.dirname, 'fixtures');

describe('PDF Extraction, Two-Column Geometry & Bilingual Chapters', () => {
  it('accepts valid PDFs and deterministically rejects corrupted files', () => {
    const valid = fs.readFileSync(path.join(fixturesDir, 'normal-english.pdf'));
    const corrupt = fs.readFileSync(path.join(fixturesDir, 'corrupted.pdf'));

    expect(PdfEngine.validatePdf(valid).valid).toBe(true);
    const bad = PdfEngine.validatePdf(corrupt);
    expect(bad.valid).toBe(false);
    expect(bad.error).toContain('Missing %PDF-');
  });

  it('extracts pages and detects English chapters from normal-english.pdf', async () => {
    const engine = new PdfEngine();
    const data = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'normal-english.pdf')));
    const doc = await engine.extract(data);

    expect(doc.pageCount).toBe(2);
    const chapters = engine.detectChapters(doc.pages, doc.outlineChapters, doc.title);
    expect(chapters.length).toBe(2);
    expect(chapters[0].title).toContain('CHAPTER 1');
    expect(chapters[1].title).toContain('CHAPTER 2');
  });

  it('reconstructs true two-column coordinate reading order (header -> left col -> right col)', async () => {
    const engine = new PdfEngine();
    const data = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'twocolumn-academic.pdf')));
    const doc = await engine.extract(data);

    expect(doc.pageCount).toBe(1);
    expect(doc.pages[0].twoColumnDetected).toBe(true);

    const txt = doc.pages[0].rawText;
    const idxAbstract = txt.indexOf('ABSTRACT:');
    const idxLeftEnd = txt.indexOf('Left column concludes before right starts.');
    const idxRightStart = txt.indexOf('2. EXPERIMENTAL RESULTS');
    const idxRightEnd = txt.indexOf('Right column finishes the discussion.');

    expect(idxAbstract).toBeGreaterThanOrEqual(0);
    expect(idxLeftEnd).toBeGreaterThan(idxAbstract);
    expect(idxRightStart).toBeGreaterThan(idxLeftEnd);
    expect(idxRightEnd).toBeGreaterThan(idxRightStart);
  });

  it('strips repeating headers and footers across a 6-page book', async () => {
    const engine = new PdfEngine();
    const data = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'multipage-book.pdf')));
    const doc = await engine.extract(data);

    expect(doc.pageCount).toBe(6);
    const stripped = defaultNormalizer.stripRepeatedHeadersFooters(doc.pages.map(p => p.rawText));
    const cleaned = stripped.map(s => defaultNormalizer.cleanReadingText(s)).join('\n');

    expect(cleaned).not.toContain('THE OBSERVER JOURNAL - ISSUE 42');
    expect(cleaned).not.toContain('Confidential Draft');
    expect(cleaned).toContain('offline audiobooks empower students');
  });

  it('extracts native বাংলা Unicode text and detects Bengali chapters (অধ্যায় ১, অধ্যায় ২)', async () => {
    const engine = new PdfEngine();
    const data = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'bengali-chapters.pdf')));
    const doc = await engine.extract(data);

    expect(doc.pageCount).toBe(2);
    expect(doc.pages[0].rawText).toContain('ন্যূনতম ক্রিয়ার নীতি');

    const chapters = engine.detectChapters(doc.pages, doc.outlineChapters, doc.title);
    expect(chapters.length).toBe(2);
    expect(chapters[0].title).toContain('অধ্যায় ১');
    expect(chapters[1].title).toContain('অধ্যায় ২');
  });
});
