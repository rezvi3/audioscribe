#!/usr/bin/env node
/**
 * Deterministic PDF 1.4 Fixture Generator for AudioScribe
 * Generates:
 * 1. normal-english.pdf      — 2-page, 2-chapter English physics text
 * 2. twocolumn-academic.pdf  — True X/Y coordinate 2-column academic layout
 * 3. math-equations.pdf      — LaTeX/scientific formulas, Greek letters, units
 * 4. multipage-book.pdf      — 6-page book with repeating headers & footers
 * 5. bengali-chapters.pdf    — Standards-compliant Type0/ToUnicode বাংলা Unicode PDF
 * 6. bilingual-guide.pdf     — Mixed English + বাংলা Viva Study Guide PDF
 * 7. corrupted.pdf           — Intentionally malformed byte sequence
 * 8. golden-expectations.json
 */

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'tests', 'fixtures');
fs.mkdirSync(outDir, { recursive: true });

function escapePdfLiteral(str) {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Builds a valid PDF 1.4 from positioned text commands per page:
 * pages: Array<Array<{ x: number, y: number, text: string, size?: number }>>
 */
function buildAsciiPositionedPdf(pages, title = '') {
  const objects = [];

  // 1: Catalog
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');

  // 2: Pages
  const pageObjNums = pages.map((_, i) => `${5 + i * 2} 0 R`);
  objects.push(`<< /Type /Pages /Kids [${pageObjNums.join(' ')}] /Count ${pages.length} >>`);

  // 3: Font
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  // 4: Info
  objects.push(`<< /Title (${escapePdfLiteral(title)}) /Author (AudioScribe Fixture) >>`);

  for (let i = 0; i < pages.length; i++) {
    const ops = ['BT'];
    for (const item of pages[i]) {
      const sz = item.size || 11;
      ops.push(`/F1 ${sz} Tf`);
      ops.push(`1 0 0 1 ${item.x} ${item.y} Tm (${escapePdfLiteral(item.text)}) Tj`);
    }
    ops.push('ET');
    const stream = ops.join('\n');
    const streamObjNum = 6 + i * 2;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamObjNum} 0 R >>`
    );
    objects.push(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
  }

  return serializePdfObjects(objects, 4);
}

/**
 * Builds a standards-compliant Unicode PDF (Type0 Identity-H + ToUnicode CMap)
 * capable of encoding full Bengali (U+0980..U+09FF) and ASCII (U+0020..U+007E) text
 * as UTF-16BE hex strings `<0985...>` so PDF.js extracts exact UTF-8 বাংলা!
 */
function buildUnicodePdf(pagesLines, title = 'Unicode Document') {
  const toUtf16Hex = str => {
    let hex = '';
    for (let i = 0; i < str.length; i++) {
      hex += str.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
    }
    return `<${hex}>`;
  };

  const cmapStream = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    '2 beginbfrange',
    '<0020> <007E> <0020>',
    '<0980> <09FF> <0980>',
    'endbfrange',
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end'
  ].join('\n');

  const objects = [];
  // 1: Catalog
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  // 2: Pages
  const pageRefs = pagesLines.map((_, i) => `${7 + i * 2} 0 R`);
  objects.push(`<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${pagesLines.length} >>`);
  // 3: Type0 Font with Identity-H & ToUnicode CMap (obj 6)
  objects.push(
    '<< /Type /Font /Subtype /Type0 /BaseFont /NotoSansBengali /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 6 0 R >>'
  );
  // 4: CIDFontType2
  objects.push(
    '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /NotoSansBengali /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 5 0 R /DW 600 >>'
  );
  // 5: FontDescriptor
  objects.push(
    '<< /Type /FontDescriptor /FontName /NotoSansBengali /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >>'
  );
  // 6: ToUnicode CMap stream
  objects.push(
    `<< /Length ${Buffer.byteLength(cmapStream, 'latin1')} >>\nstream\n${cmapStream}\nendstream`
  );

  for (let p = 0; p < pagesLines.length; p++) {
    const ops = ['BT', '/F1 12 Tf'];
    let y = 740;
    for (const line of pagesLines[p]) {
      if (line.trim().length > 0) {
        ops.push(`1 0 0 1 50 ${y} Tm ${toUtf16Hex(line)} Tj`);
      }
      y -= 22;
    }
    ops.push('ET');
    const content = ops.join('\n');
    const contentObjNum = 8 + p * 2;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjNum} 0 R >>`
    );
    objects.push(
      `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`
    );
  }

  void title;
  return serializePdfObjects(objects);
}

function serializePdfObjects(objects, infoObjIndex = null) {
  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefStart = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const infoRef = infoObjIndex ? ` /Info ${infoObjIndex} 0 R` : '';
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${infoRef} >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function linesToSingleCol(pagesLines) {
  return pagesLines.map(lines => {
    let y = 740;
    const items = [];
    for (const line of lines) {
      if (line.trim()) items.push({ x: 52, y, text: line });
      y -= line.trim() ? 18 : 14;
    }
    return items;
  });
}

// 1. normal-english.pdf
fs.writeFileSync(
  path.join(outDir, 'normal-english.pdf'),
  buildAsciiPositionedPdf(
    linesToSingleCol([
      [
        'CHAPTER 1: THE PRINCIPLE OF MINIMAL ACTION',
        '',
        'In classical mechanics, physical systems follow trajectories that render the action stationary.',
        'This foundational principle unifies Newtonian dynamics with modern quantum field theory.',
        'Through the Euler-Lagrange equations, equations of motion emerge with mathematical clarity.'
      ],
      [
        'CHAPTER 2: CONTINUOUS SYMMETRIES AND CONSERVATION',
        '',
        'Emmy Noether demonstrated that every continuous symmetry yields a conserved physical quantity.',
        'Time translation invariance implies conservation of total energy across isolated systems.',
        'Rotational invariance produces conservation of angular momentum.'
      ]
    ]),
    'Principles of Variational Mechanics'
  )
);

// 2. twocolumn-academic.pdf (real left x=48 & right x=322 coordinates + spanning header!)
fs.writeFileSync(
  path.join(outDir, 'twocolumn-academic.pdf'),
  buildAsciiPositionedPdf(
    [
      [
        { x: 90, y: 750, size: 14, text: 'Localized Neural Speech Synthesis on Edge Processors' },
        { x: 60, y: 724, size: 10, text: 'ABSTRACT: We evaluate quantized neural text-to-speech inference on consumer CPUs.' },
        // Left column (x=48)
        { x: 48, y: 680, text: '1. INTRODUCTION' },
        { x: 48, y: 660, text: 'On-device synthesis eliminates network' },
        { x: 48, y: 642, text: 'round-trip latency and preserves full' },
        { x: 48, y: 624, text: 'reader privacy across offline sessions.' },
        { x: 48, y: 606, text: 'Left column concludes before right starts.' },
        // Right column (x=322)
        { x: 322, y: 680, text: '2. EXPERIMENTAL RESULTS' },
        { x: 322, y: 660, text: 'Quantized INT8 acoustic models achieve' },
        { x: 322, y: 642, text: 'real-time factors below unity on modern' },
        { x: 322, y: 624, text: 'mobile and laptop WebAssembly runtimes.' },
        { x: 322, y: 606, text: 'Right column finishes the discussion.' }
      ]
    ],
    'Localized Neural Speech Synthesis'
  )
);

// 3. math-equations.pdf
fs.writeFileSync(
  path.join(outDir, 'math-equations.pdf'),
  buildAsciiPositionedPdf(
    linesToSingleCol([
      [
        'CHAPTER 1: RELATIVISTIC FIELD FORMULAS',
        '',
        'Einstein stated mass-energy equivalence as E = mc^2.',
        'For rest mass m_0, fractions such as \\frac{a}{b} are spoken naturally.',
        'Key constants include \\alpha, \\beta, and \\gamma in quantum electrodynamics.',
        'Light propagates at 3.0 \\times 10^8 m/s with gravitational acceleration 9.8 m/s^2.'
      ]
    ]),
    'Relativistic Field Formulas'
  )
);

// 4. multipage-book.pdf (6 pages with repeating header & footer)
const multiPages = [];
for (let p = 1; p <= 6; p++) {
  multiPages.push([
    `THE OBSERVER JOURNAL - ISSUE 42`,
    ...(p === 1
      ? ['CHAPTER 1: AUTONOMOUS KNOWLEDGE ARCHIVES']
      : p === 4
      ? ['CHAPTER 2: LONG-TERM DIGITAL DURABILITY']
      : []),
    `Paragraph on page ${p} explaining how offline audiobooks empower students everywhere.`,
    `Readers retain permanent access to synthesized audio chapters without subscriptions.`,
    `Footer: Confidential Draft - Page ${p} of 6`
  ]);
}
fs.writeFileSync(
  path.join(outDir, 'multipage-book.pdf'),
  buildAsciiPositionedPdf(linesToSingleCol(multiPages), 'Autonomous Knowledge Archives')
);

// 5. bengali-chapters.pdf (Real বাংলা Unicode PDF)
fs.writeFileSync(
  path.join(outDir, 'bengali-chapters.pdf'),
  buildUnicodePdf([
    [
      'অধ্যায় ১: ন্যূনতম ক্রিয়ার নীতি',
      'পদার্থবিজ্ঞানে প্রতিটি গতিশীল কণা এমন পথ অনুসরণ করে যেখানে ক্রিয়ার মান সর্বনিম্ন থাকে।',
      '১৯০৫ সালে বিজ্ঞানী আইনস্টাইন আপেক্ষিকতার বিশেষ তত্ত্ব প্রকাশ করেন।'
    ],
    [
      'অধ্যায় ২: শক্তির সংরক্ষণশীলতা',
      'সময়ের সাপেক্ষে প্রতিসাম্য বজায় থাকলে কোনো বিচ্ছিন্ন ব্যবস্থার মোট শক্তি সংরক্ষিত থাকে।'
    ]
  ])
);

// 6. bilingual-guide.pdf (Mixed English + বাংলা PDF)
fs.writeFileSync(
  path.join(outDir, 'bilingual-guide.pdf'),
  buildUnicodePdf([
    [
      'CHAPTER 1: ELECTROMAGNETIC INDUCTION',
      'Faraday demonstrated that a changing magnetic flux induces an electromotive force.',
      'অধ্যায় ২: লেনজের সূত্র',
      'আবিষ্ট তড়িৎ প্রবাহ সর্বদা তার উৎপত্তির কারণকে বাধা প্রদান করে।'
    ]
  ])
);

// 7. corrupted.pdf
fs.writeFileSync(
  path.join(outDir, 'corrupted.pdf'),
  Buffer.from('CORRUPTED_NON_PDF_PAYLOAD_0xBADF00D_NO_HEADER')
);

// 8. golden-expectations.json
fs.writeFileSync(
  path.join(outDir, 'golden-expectations.json'),
  JSON.stringify(
    {
      'normal-english.pdf': {
        pages: 2,
        chapters: [
          'CHAPTER 1: THE PRINCIPLE OF MINIMAL ACTION',
          'CHAPTER 2: CONTINUOUS SYMMETRIES AND CONSERVATION'
        ]
      },
      'twocolumn-academic.pdf': {
        pages: 1,
        twoColumn: true,
        orderedSequence: [
          'ABSTRACT:',
          'Left column concludes before right starts.',
          '2. EXPERIMENTAL RESULTS',
          'Right column finishes the discussion.'
        ]
      },
      'bengali-chapters.pdf': {
        pages: 2,
        chapters: ['অধ্যায় ১: ন্যূনতম ক্রিয়ার নীতি', 'অধ্যায় ২: শক্তির সংরক্ষণশীলতা']
      }
    },
    null,
    2
  )
);

console.log(`[generate-fixtures] Generated 7 PDF fixtures + golden-expectations.json in ${outDir}`);
