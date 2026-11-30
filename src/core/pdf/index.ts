/**
 * Geometry-Aware Client-Side PDF Extraction & Chapter Structure Engine
 * Supports single-column books, two-column IEEE/ACM papers (preserving full-width
 * title/abstract headers above split columns), PDF outline bookmarks, and
 * bilingual (English & Bengali) chapter heading detection.
 */

import { Chapter, DocumentPage } from '../types';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined';
      if (isNode) {
        const legacy = await import('pdfjs-dist/legacy/build/pdf.mjs');
        return legacy as unknown as typeof import('pdfjs-dist');
      }
      const mod = await import('pdfjs-dist');
      const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
      if (mod.GlobalWorkerOptions && !mod.GlobalWorkerOptions.workerSrc) {
        mod.GlobalWorkerOptions.workerSrc = `${baseUrl}wasm/pdf.worker.min.mjs`;
      }
      return mod;
    })();
  }
  return pdfjsPromise;
}

export interface TextBoxItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractedPdfDocument {
  title: string;
  author: string;
  pageCount: number;
  pages: DocumentPage[];
  outlineChapters: Array<{ title: string; startPage: number; level: number }>;
}

const HEADING_PATTERNS: RegExp[] = [
  /^(?:chapter|part|unit|lecture|module)\s+(?:[0-9]+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten)\b[:.\-—\s]*.*/i,
  /^(?:অধ্যায়|পরিচ্ছেদ|পর্ব|পাঠ|একক)\s*[\d০-৯]+[:.\-—\s]*.*/u,
  /^(?:প্রথম|দ্বিতীয়|তৃতীয়|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম)\s+(?:অধ্যায়|পরিচ্ছেদ|পাঠ).*$/u,
  /^(?:abstract|introduction|background|methodology|experiments?|results?|discussion|conclusion|acknowledgements?|references|সারসংক্ষেপ|ভূমিকা|উপসংহার)\s*$/i,
  /^\d+(?:\.\d+)?\s+[A-Z][A-Za-z0-9\s,:—\-]{3,75}$/
];

export function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > 110) return false;
  if (/[.!?।]$/.test(trimmed) && !/^(?:chapter|অধ্যায়)/i.test(trimmed)) return false;
  return HEADING_PATTERNS.some(re => re.test(trimmed));
}

export class PdfEngine {
  static validatePdf(data: ArrayBuffer | Uint8Array): { valid: boolean; error?: string } {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (bytes.byteLength < 32) {
      return { valid: false, error: 'File is too small to be a valid PDF document.' };
    }
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(1024, bytes.byteLength)));
    if (!head.includes('%PDF-')) {
      return { valid: false, error: 'Invalid or corrupted PDF: Missing %PDF- header signature.' };
    }
    return { valid: true };
  }

  /**
   * Reconstructs human reading order from positioned text items on a page,
   * handling full-width header bands above two-column academic body layouts.
   */
  reconstructPageReadingOrder(
    items: TextBoxItem[],
    pageWidth: number
  ): { text: string; twoColumn: boolean } {
    if (items.length === 0) return { text: '', twoColumn: false };

    const midX = pageWidth / 2;
    const gutterHalf = Math.max(8, pageWidth * 0.02);

    // Group items into horizontal Y-lines first (tolerance 4pt)
    const sortedByY = [...items].sort((a, b) => b.y - a.y || a.x - b.x);

    // Separate items that clearly belong to left column vs right column vs spanning gutter
    const leftOnly = sortedByY.filter(it => it.x + Math.max(it.width, 10) < midX + gutterHalf && it.x < midX - gutterHalf);
    const rightOnly = sortedByY.filter(it => it.x >= midX - gutterHalf);

    // Also check if single string items contain large internal multi-space column gaps
    // (common in synthetic/typewriter two-column PDFs where both columns share one Tj string)
    const splitEmbeddedColumns = this.trySplitEmbeddedSpaceColumns(sortedByY);
    if (splitEmbeddedColumns) {
      return { text: splitEmbeddedColumns, twoColumn: true };
    }

    const isTwoColumn =
      leftOnly.length >= 4 &&
      rightOnly.length >= 4 &&
      Math.min(leftOnly.length, rightOnly.length) / Math.max(leftOnly.length, rightOnly.length) >= 0.25;

    if (!isTwoColumn) {
      return { text: this.assembleLines(sortedByY), twoColumn: false };
    }

    // Find highest Y where right column begins so full-width title/abstract above it stays on top
    const rightTopY = Math.max(...rightOnly.map(i => i.y));
    const headerItems = sortedByY.filter(i => i.y > rightTopY + 8);
    const bodyItems = sortedByY.filter(i => i.y <= rightTopY + 8);

    const bodyLeft = bodyItems.filter(i => i.x < midX - gutterHalf);
    const bodyRight = bodyItems.filter(i => i.x >= midX - gutterHalf);

    const parts: string[] = [];
    if (headerItems.length > 0) {
      parts.push(this.assembleLines(headerItems));
    }
    if (bodyLeft.length > 0) {
      parts.push(this.assembleLines(bodyLeft));
    }
    if (bodyRight.length > 0) {
      parts.push(this.assembleLines(bodyRight));
    }

    return {
      text: parts.filter(Boolean).join('\n\n').trim(),
      twoColumn: true
    };
  }

  private trySplitEmbeddedSpaceColumns(sortedByY: TextBoxItem[]): string | null {
    // Detects lines where left & right columns were emitted as a single string separated by >= 4 spaces
    const rawLines = this.assembleLines(sortedByY).split('\n');
    const multiGapLines = rawLines.filter(l => /\S\s{4,}\S/.test(l));
    if (multiGapLines.length < 4) return null;

    const headers: string[] = [];
    const col1: string[] = [];
    const col2: string[] = [];
    let enteredColumns = false;

    for (const line of rawLines) {
      const m = line.match(/^(.*?S?)\s{4,}(\S.*)$/);
      if (m && m[1].trim() && m[2].trim() && !line.includes('|')) {
        enteredColumns = true;
        col1.push(m[1].trim());
        col2.push(m[2].trim());
      } else if (!enteredColumns) {
        headers.push(line.trim());
      } else {
        col1.push(line.trim());
      }
    }

    if (col1.length < 3 || col2.length < 3) return null;
    return [headers.filter(Boolean).join('\n'), col1.join('\n'), col2.join('\n')]
      .filter(Boolean)
      .join('\n\n');
  }

  private assembleLines(sortedItems: TextBoxItem[]): string {
    if (sortedItems.length === 0) return '';
    const ordered = [...sortedItems].sort((a, b) => {
      if (Math.abs(b.y - a.y) <= 4) return a.x - b.x;
      return b.y - a.y;
    });

    const lines: string[] = [];
    let currentLine: TextBoxItem[] = [ordered[0]];
    let currentY = ordered[0].y;
    let prevY = ordered[0].y;

    const flushLine = () => {
      currentLine.sort((a, b) => a.x - b.x);
      let text = '';
      for (let i = 0; i < currentLine.length; i++) {
        const cur = currentLine[i];
        if (i > 0) {
          const prev = currentLine[i - 1];
          const gap = cur.x - (prev.x + prev.width);
          if (gap > 2 && !text.endsWith(' ') && !cur.str.startsWith(' ')) {
            text += ' ';
          }
        }
        text += cur.str;
      }
      lines.push(text.trim());
    };

    for (let i = 1; i < ordered.length; i++) {
      const item = ordered[i];
      if (Math.abs(item.y - currentY) <= 4.5) {
        currentLine.push(item);
      } else {
        flushLine();
        const verticalDrop = prevY - item.y;
        if (verticalDrop > 22) {
          lines.push(''); // Paragraph break
        }
        currentLine = [item];
        currentY = item.y;
      }
      prevY = item.y;
    }
    flushLine();

    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  async extract(
    pdfData: ArrayBuffer | Uint8Array,
    options: {
      fallbackTitle?: string;
      onProgress?: (page: number, total: number) => void;
    } = {}
  ): Promise<ExtractedPdfDocument> {
    const check = PdfEngine.validatePdf(pdfData);
    if (!check.valid) {
      throw new Error(check.error);
    }

    const pdfjs = await getPdfJs();
    // Always copy bytes because PDF.js may detach transferred buffers
    const copy = new Uint8Array(pdfData.byteLength);
    copy.set(pdfData instanceof Uint8Array ? pdfData : new Uint8Array(pdfData));

    const loadingTask = pdfjs.getDocument({
      data: copy,
      useSystemFonts: true,
      isEvalSupported: false
    });

    const doc = await loadingTask.promise;
    const pageCount = doc.numPages;

    let metaTitle = '';
    let metaAuthor = '';
    try {
      const meta = await doc.getMetadata();
      const info = meta?.info as Record<string, unknown> | undefined;
      if (info?.Title && typeof info.Title === 'string') metaTitle = info.Title.trim();
      if (info?.Author && typeof info.Author === 'string') metaAuthor = info.Author.trim();
    } catch {
      // Metadata optional
    }

    // Extract PDF outline / bookmarks if present
    const outlineChapters: Array<{ title: string; startPage: number; level: number }> = [];
    try {
      const outline = await doc.getOutline();
      if (outline && outline.length > 0) {
        for (const entry of outline) {
          let pageNum = 1;
          if (entry.dest) {
            const dest = typeof entry.dest === 'string' ? await doc.getDestination(entry.dest) : entry.dest;
            if (Array.isArray(dest) && dest[0]) {
              const pageIdx = await doc.getPageIndex(dest[0]);
              pageNum = pageIdx + 1;
            }
          }
          if (entry.title?.trim()) {
            outlineChapters.push({
              title: entry.title.trim(),
              startPage: pageNum,
              level: 1
            });
          }
        }
      }
    } catch {
      // Outline optional
    }

    const pages: DocumentPage[] = [];

    for (let p = 1; p <= pageCount; p++) {
      options.onProgress?.(p, pageCount);
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1.0 });
      const content = await page.getTextContent();

      const items: TextBoxItem[] = [];
      for (const rawItem of content.items as Array<Record<string, unknown>>) {
        const str = typeof rawItem.str === 'string' ? rawItem.str : '';
        if (!str.trim()) continue;
        const tx = rawItem.transform as number[] | undefined;
        items.push({
          str,
          x: tx ? tx[4] : 0,
          y: tx ? tx[5] : 0,
          width: typeof rawItem.width === 'number' ? rawItem.width : str.length * 5,
          height: typeof rawItem.height === 'number' ? rawItem.height : 12
        });
      }

      const reconstructed = this.reconstructPageReadingOrder(items, viewport.width);
      const nonWsChars = reconstructed.text.replace(/\s+/g, '').length;

      pages.push({
        pageNumber: p,
        rawText: reconstructed.text,
        cleanedText: reconstructed.text,
        width: viewport.width,
        height: viewport.height,
        charCount: nonWsChars,
        twoColumnDetected: reconstructed.twoColumn,
        needsOcr: nonWsChars < 35,
        ocrApplied: false
      });
    }

    // Derive sensible title if PDF metadata lacks one
    let derivedTitle = metaTitle;
    if (!derivedTitle) {
      const firstNonEmptyLine = pages
        .flatMap(p => p.rawText.split('\n'))
        .map(l => l.trim())
        .find(l => l.length >= 4 && l.length <= 100);
      derivedTitle = firstNonEmptyLine || options.fallbackTitle || 'Untitled Audiobook';
    }

    await doc.destroy();

    return {
      title: derivedTitle,
      author: metaAuthor || 'Local Author',
      pageCount,
      pages,
      outlineChapters
    };
  }

  /**
   * Renders a specific PDF page to PNG/RGBA image data in browser/worker environments
   * so selective Tesseract OCR can read scanned pages.
   */
  async renderPageForOcr(pdfData: ArrayBuffer | Uint8Array, pageNumber: number): Promise<Blob | null> {
    if (typeof OffscreenCanvas === 'undefined' && typeof document === 'undefined') {
      return null;
    }
    const pdfjs = await getPdfJs();
    const copy = new Uint8Array(pdfData.byteLength);
    copy.set(pdfData instanceof Uint8Array ? pdfData : new Uint8Array(pdfData));
    const doc = await pdfjs.getDocument({ data: copy, isEvalSupported: false }).promise;
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 2.0 });

    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        await doc.destroy();
        return null;
      }
      await page.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport }).promise;
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      await doc.destroy();
      return blob;
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      await doc.destroy();
      return null;
    }
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'));
    await doc.destroy();
    return blob;
  }

  /**
   * Builds structured Chapters from either PDF outline bookmarks or heading lines
   * detected across cleaned pages.
   */
  detectChapters(
    pages: DocumentPage[],
    outlineChapters: Array<{ title: string; startPage: number; level: number }>,
    bookTitle: string
  ): Chapter[] {
    if (outlineChapters.length >= 2) {
      const sorted = [...outlineChapters].sort((a, b) => a.startPage - b.startPage);
      return sorted.map((oc, idx) => ({
        id: `ch-${idx + 1}`,
        index: idx,
        title: oc.title,
        level: oc.level,
        startPage: oc.startPage,
        endPage: idx + 1 < sorted.length ? Math.max(oc.startPage, sorted[idx + 1].startPage - 1) : pages.length,
        chunkIndices: [],
        durationMs: 0
      }));
    }

    const detected: Array<{ title: string; startPage: number }> = [];
    for (const page of pages) {
      const lines = page.cleanedText.split('\n').map(l => l.trim()).filter(Boolean);
      for (const line of lines.slice(0, 12)) {
        if (isHeadingLine(line)) {
          if (!detected.some(d => d.title.toLowerCase() === line.toLowerCase())) {
            detected.push({ title: line, startPage: page.pageNumber });
          }
          break;
        }
      }
    }

    if (detected.length === 0) {
      return [
        {
          id: 'ch-1',
          index: 0,
          title: bookTitle || 'Full Document',
          level: 1,
          startPage: 1,
          endPage: Math.max(1, pages.length),
          chunkIndices: [],
          durationMs: 0
        }
      ];
    }

    // Ensure page 1 is covered if the first detected heading starts on page > 1
    if (detected[0].startPage > 1) {
      detected.unshift({ title: 'Front Matter & Introduction', startPage: 1 });
    }

    return detected.map((d, idx) => ({
      id: `ch-${idx + 1}`,
      index: idx,
      title: d.title,
      level: 1,
      startPage: d.startPage,
      endPage: idx + 1 < detected.length ? Math.max(d.startPage, detected[idx + 1].startPage - 1) : pages.length,
      chunkIndices: [],
      durationMs: 0
    }));
  }
}

export const pdfEngine = new PdfEngine();
