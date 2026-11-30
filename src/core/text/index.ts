/**
 * Bilingual (English & Bengali / বাংলা) Academic Text Cleanup,
 * Mathematical Normalization, Number Verbalizer, and Semantic Chunker.
 */

import { LanguageCode, LanguageMode, MathReadingMode } from '../types';

const BENGALI_CHAR_RE = /[\u0980-\u09FF]/;
const LATIN_CHAR_RE = /[A-Za-z]/;

const GREEK_MAP: Record<string, { en: string; bn: string }> = {
  alpha: { en: 'alpha', bn: 'আলফা' },
  beta: { en: 'beta', bn: 'বিটা' },
  gamma: { en: 'gamma', bn: 'গামা' },
  delta: { en: 'delta', bn: 'ডেল্টা' },
  epsilon: { en: 'epsilon', bn: 'এপসাইলন' },
  zeta: { en: 'zeta', bn: 'জিটা' },
  eta: { en: 'eta', bn: 'ইটা' },
  theta: { en: 'theta', bn: 'থিটা' },
  iota: { en: 'iota', bn: 'আয়োটা' },
  kappa: { en: 'kappa', bn: 'কাপ্পা' },
  lambda: { en: 'lambda', bn: 'ল্যাম্বডা' },
  mu: { en: 'mu', bn: 'মিউ' },
  nu: { en: 'nu', bn: 'নিউ' },
  xi: { en: 'xi', bn: 'জাই' },
  pi: { en: 'pi', bn: 'পাই' },
  rho: { en: 'rho', bn: 'রো' },
  sigma: { en: 'sigma', bn: 'সিগমা' },
  tau: { en: 'tau', bn: 'টাউ' },
  phi: { en: 'phi', bn: 'ফাই' },
  chi: { en: 'chi', bn: 'কাই' },
  psi: { en: 'psi', bn: 'সাই' },
  omega: { en: 'omega', bn: 'ওমেগা' },
  hbar: { en: 'h bar', bn: 'এইচ বার' },
  nabla: { en: 'del', bn: 'নাবলা' },
  infty: { en: 'infinity', bn: 'অসীম' },
  partial: { en: 'partial', bn: 'আংশিক' }
};

const UNICODE_GREEK_TO_NAME: Record<string, string> = {
  'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'ε': 'epsilon',
  'θ': 'theta', 'λ': 'lambda', 'μ': 'mu', 'ν': 'nu', 'π': 'pi',
  'ρ': 'rho', 'σ': 'sigma', 'τ': 'tau', 'φ': 'phi', 'ψ': 'psi', 'ω': 'omega',
  'Δ': 'Delta', 'Σ': 'Sigma', 'Ω': 'Omega', 'Φ': 'Phi', 'Ψ': 'Psi',
  'ℏ': 'hbar', '∞': 'infty', '∇': 'nabla', '∂': 'partial'
};

// Complete 0..99 Bengali number words (essential because Bengali 0..99 are irregular compounds)
const BN_0_TO_99: string[] = [
  'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
  'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'উনিশ',
  'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'ঊনত্রিশ',
  'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ',
  'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ',
  'পঞ্চাশ', 'একান্ন', 'বায়ান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট',
  'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর',
  'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনআশি',
  'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই',
  'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই'
];

const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function bengaliIntegerToWords(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (n < 0) return `ঋণাত্মক ${bengaliIntegerToWords(Math.abs(n))}`;
  const int = Math.floor(n);
  if (int < 100) return BN_0_TO_99[int];
  const parts: string[] = [];
  let rem = int;
  if (rem >= 10_000_000) {
    const koti = Math.floor(rem / 10_000_000);
    parts.push(`${bengaliIntegerToWords(koti)} কোটি`);
    rem %= 10_000_000;
  }
  if (rem >= 100_000) {
    const lakh = Math.floor(rem / 100_000);
    parts.push(`${BN_0_TO_99[lakh]} লক্ষ`);
    rem %= 100_000;
  }
  if (rem >= 1_000) {
    const hajar = Math.floor(rem / 1_000);
    parts.push(`${BN_0_TO_99[hajar]} হাজার`);
    rem %= 1_000;
  }
  if (rem >= 100) {
    const shoto = Math.floor(rem / 100);
    parts.push(`${BN_0_TO_99[shoto]} শত`);
    rem %= 100;
  }
  if (rem > 0) {
    parts.push(BN_0_TO_99[rem]);
  }
  return parts.join(' ');
}

export function bengaliNumberStringToWords(rawDigits: string): string {
  // Convert বাংলা digits ০-৯ to ASCII 0-9 first
  const ascii = rawDigits.replace(/[০-৯]/g, ch => String(ch.charCodeAt(0) - 0x09E6));
  if (ascii.includes('.')) {
    const [whole, frac] = ascii.split('.');
    const wholeWords = whole ? bengaliIntegerToWords(parseInt(whole, 10)) : 'শূন্য';
    const fracWords = frac
      .split('')
      .filter(c => /\d/.test(c))
      .map(d => BN_0_TO_99[parseInt(d, 10)])
      .join(' ');
    return fracWords ? `${wholeWords} দশমিক ${fracWords}` : wholeWords;
  }
  const parsed = parseInt(ascii, 10);
  if (Number.isNaN(parsed)) return rawDigits;
  if (ascii.length > 10) {
    return ascii.split('').map(d => BN_0_TO_99[parseInt(d, 10)]).join(' ');
  }
  return bengaliIntegerToWords(parsed);
}

/**
 * Detects whether a span of text is predominantly Bengali or English.
 */
export function detectLanguage(text: string, mode: LanguageMode = 'auto'): LanguageCode {
  if (mode === 'en' || mode === 'bn') return mode;
  let bnCount = 0;
  let enCount = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0x0980 && code <= 0x09FF) bnCount++;
    else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) enCount++;
  }
  if (bnCount === 0) return 'en';
  if (enCount === 0) return 'bn';
  // Even a moderate Bengali script presence in a mixed sentence indicates Bengali primary syntax
  return bnCount >= enCount * 0.35 ? 'bn' : 'en';
}

function ordinalEn(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1: return `${day}st`;
    case 2: return `${day}nd`;
    case 3: return `${day}rd`;
    default: return `${day}th`;
  }
}

export class TextNormalizer {
  /**
   * Strips repeating page headers/footers across multi-page documents.
   */
  stripRepeatedHeadersFooters(pagesRaw: string[]): string[] {
    if (pagesRaw.length < 3) return pagesRaw;

    const normalizeMarginLine = (line: string) =>
      line.trim().replace(/\b\d+\b/g, '#').replace(/[০-৯]+/g, '#').toLowerCase();

    const topCounts = new Map<string, number>();
    const bottomCounts = new Map<string, number>();

    const pageLines = pagesRaw.map(p => p.split('\n'));

    const isMarginCandidate = (line: string) => {
      if (line.length === 0 || line.length > 72) return false;
      if (/^(?:chapter|section|part|unit|অধ্যায়|পরিচ্ছেদ)/i.test(line)) return false;
      // Full prose sentences ending in period/danda are body text unless explicitly page/header/footer labels
      if (/[.!?।]$/.test(line) && !/\b(?:page|footer|header|draft|পৃষ্ঠা)\b/i.test(line)) {
        return false;
      }
      return true;
    };

    for (const lines of pageLines) {
      const nonEmpty = lines.map((l, idx) => ({ l: l.trim(), idx })).filter(x => x.l.length > 0);
      if (nonEmpty.length < 3) continue;
      const first = nonEmpty[0];
      if (isMarginCandidate(first.l)) {
        const key = normalizeMarginLine(first.l);
        topCounts.set(key, (topCounts.get(key) || 0) + 1);
      }
      const last = nonEmpty[nonEmpty.length - 1];
      if (isMarginCandidate(last.l)) {
        const key = normalizeMarginLine(last.l);
        bottomCounts.set(key, (bottomCounts.get(key) || 0) + 1);
      }
    }

    const threshold = Math.max(2, Math.ceil(pagesRaw.length * 0.5));

    return pageLines.map(lines => {
      const nonEmpty = lines
        .map((l, idx) => ({ l: l.trim(), idx }))
        .filter(x => x.l.length > 0);
      if (nonEmpty.length < 3) return lines.join('\n');
      const drop = new Set<number>();
      const first = nonEmpty[0];
      if (isMarginCandidate(first.l) && (topCounts.get(normalizeMarginLine(first.l)) || 0) >= threshold) {
        drop.add(first.idx);
      }
      const last = nonEmpty[nonEmpty.length - 1];
      if (isMarginCandidate(last.l) && (bottomCounts.get(normalizeMarginLine(last.l)) || 0) >= threshold) {
        drop.add(last.idx);
      }
      return lines.filter((_, idx) => !drop.has(idx)).join('\n');
    });
  }

  /**
   * Cleans PDF artifacts: de-hyphenates broken words, strips ASCII rules, page numbers,
   * ligatures, and normalizes Unicode (NFC for Bengali conjuncts + nukta composition).
   */
  cleanReadingText(raw: string): string {
    if (!raw) return '';
    let s = raw.normalize('NFC');

    // Replace typographic ligatures
    s = s
      .replace(/ﬁ/g, 'fi')
      .replace(/ﬂ/g, 'fl')
      .replace(/ﬀ/g, 'ff')
      .replace(/ﬃ/g, 'ffi')
      .replace(/ﬄ/g, 'ffl');

    // Remove standalone page-number / separator lines
    s = s
      .split('\n')
      .filter(line => {
        const t = line.trim();
        if (!t) return true;
        if (/^[-=_*•·─━]{4,}$/.test(t)) return false;
        if (/^(?:page|পৃষ্ঠা)\s*[\d০-৯]+(?:\s*(?:of|\/)\s*[\d০-৯]+)?$/i.test(t)) return false;
        if (/^footer\s*:.*page\s+\d+/i.test(t)) return false;
        if (/^\[\s*\d+\s*\]$/.test(t) || /^—\s*\d+\s*—$/.test(t)) return false;
        return true;
      })
      .join('\n');

    // Rejoin hyphenated line-wraps in English words (e.g. "fun-\ndamental" -> "fundamental")
    s = s.replace(/([A-Za-z]{2,})-\s*\n\s*([a-z]{2,})/g, '$1$2');

    // Convert tabular pipe rows into clean spoken clauses
    s = s.replace(/^([^|\n]+\|[^|\n]+(?:\|[^|\n]+)*)$/gm, row => {
      if (/^[\s|+\-:]+$/.test(row)) return '';
      return row
        .split('|')
        .map(cell => cell.trim())
        .filter(Boolean)
        .join(', ');
    });

    // Ensure chapter/section headings are isolated as distinct paragraphs so they never merge into adjacent prose
    s = s
      .split('\n')
      .map(line => {
        const t = line.trim();
        if (
          /^(?:chapter|part|unit|lecture|module)\s+(?:[0-9]+|[ivxlcdm]+)\b/i.test(t) ||
          /^(?:অধ্যায়|পরিচ্ছেদ|পর্ব|পাঠ|একক)\s*[\d০-৯]+/u.test(t) ||
          /^(?:প্রথম|দ্বিতীয়|তৃতীয়|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম)\s+(?:অধ্যায়|পরিচ্ছেদ)/u.test(t)
        ) {
          return `\n\n${t}\n\n`;
        }
        return line;
      })
      .join('\n');

    // Preserve paragraph breaks, collapse single mid-paragraph line wraps
    s = s
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .split('\n\n')
      .map(para => para.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim())
      .filter(Boolean)
      .join('\n\n');

    return s.trim();
  }

  /**
   * Normalizes cleaned reading text into natural spoken prose for either English or Bengali TTS.
   */
  normalizeForSpeech(
    cleanedText: string,
    options: { language?: LanguageCode; mathMode?: MathReadingMode } = {}
  ): string {
    if (!cleanedText) return '';
    const lang = options.language ?? detectLanguage(cleanedText, 'auto');
    const mathMode = options.mathMode ?? 'natural';

    let s = cleanedText.normalize('NFC');

    // Strip inline citation brackets like [12] or [3, 4] that disrupt narration
    s = s.replace(/\[\s*\d+(?:\s*[,\-–]\s*\d+)*\s*\]/g, '');

    // Strip surrounding LaTeX math delimiters $...$ and $$...$$
    s = s.replace(/\$\$([^$]+)\$\$/g, ' $1 ');
    s = s.replace(/\$([^$\n]+)\$/g, ' $1 ');

    // Normalize Unicode Greek characters into backslash commands for unified handling
    for (const [glyph, cmd] of Object.entries(UNICODE_GREEK_TO_NAME)) {
      s = s.split(glyph).join(`\\${cmd}`);
    }

    if (lang === 'bn') {
      return this.normalizeBengali(s, mathMode);
    }
    return this.normalizeEnglish(s, mathMode);
  }

  private normalizeEnglish(input: string, mathMode: MathReadingMode): string {
    let s = input;

    // Dates YYYY-MM-DD
    s = s.replace(/\b(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g, (_, y, m, d) => {
      const month = MONTHS_EN[parseInt(m, 10) - 1];
      return `${month} ${ordinalEn(parseInt(d, 10))}, ${y}`;
    });

    // Currency
    s = s.replace(/৳\s*(\d+(?:\.\d+)?)/g, '$1 taka');
    s = s.replace(/\$\s*(\d+(?:\.\d+)?)/g, (_, amt) => `${amt} ${amt === '1' ? 'dollar' : 'dollars'}`);
    s = s.replace(/€\s*(\d+(?:\.\d+)?)/g, '$1 euros');

    // Iconic equations & LaTeX constructs
    s = s.replace(/\bE\s*=\s*mc\^2\b/g, 'E equals m c squared');
    s = s.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, (_, num, den) =>
      mathMode === 'symbolic' ? `fraction ${num} divided by ${den}` : `${num} over ${den}`
    );
    s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, 'square root of $1');
    s = s.replace(/\\int_\{?([^{}\s]+)\}?\^\{?([^{}\s]+)\}?/g, 'the integral from $1 to $2 of');
    s = s.replace(/\\int\b/g, 'the integral of');
    s = s.replace(/\\sum_\{?([^{}\s]+)\}?\^\{?([^{}\s]+)\}?/g, 'the sum from $1 to $2 of');
    s = s.replace(/\\sum\b/g, 'the sum of');

    // Scientific notation: 3.0 \times 10^{-34} or 3.0 x 10^8
    s = s.replace(
      /(\d+(?:\.\d+)?)\s*(?:\\times|×)\s*10\^\{?(-?\d+)\}?/g,
      (_, coeff, exp) => {
        const spokenExp = String(exp).startsWith('-') ? `minus ${String(exp).slice(1)}` : exp;
        return `${coeff} times 10 to the power of ${spokenExp}`;
      }
    );
    s = s.replace(/\\times|×/g, ' times ');
    s = s.replace(/\\pm|±/g, ' plus or minus ');
    s = s.replace(/\\approx|≈/g, ' is approximately ');
    s = s.replace(/\\neq|≠/g, ' is not equal to ');
    s = s.replace(/\\leq|≤/g, ' is less than or equal to ');
    s = s.replace(/\\geq|≥/g, ' is greater than or equal to ');
    s = s.replace(/\\to|\\rightarrow|→/g, ' approaches ');

    // Subscripts & superscripts BEFORE unit expansion or standalone =
    s = s.replace(/\b([A-Za-z])_0\b/g, '$1 naught');
    s = s.replace(/\b([A-Za-z])_\{([^{}]+)\}/g, '$1 sub $2');
    s = s.replace(/\b([A-Za-z])_([A-Za-z0-9])\b/g, '$1 sub $2');

    // Scientific units (before generic ^2/^3)
    s = s.replace(/\bm\/s\^2\b/g, 'meters per second squared');
    s = s.replace(/\bm\/s\b/g, 'meters per second');
    s = s.replace(/\bkHz\b/g, 'kilohertz');
    s = s.replace(/\bMHz\b/g, 'megahertz');
    s = s.replace(/\bGHz\b/g, 'gigahertz');
    s = s.replace(/\bHz\b/g, 'hertz');
    s = s.replace(/\bkW\b/g, 'kilowatts');
    s = s.replace(/\bmV\b/g, 'millivolts');
    s = s.replace(/\bkJ\b/g, 'kilojoules');

    // Powers: ^2, ^3, ^{...}
    s = s.replace(/([A-Za-z0-9)])\^2\b/g, '$1 squared');
    s = s.replace(/([A-Za-z0-9)])\^3\b/g, '$1 cubed');
    s = s.replace(/([A-Za-z0-9)])\^\{([^{}]+)\}/g, (_, base, exp) => {
      const cleanExp = String(exp).startsWith('-') ? `minus ${String(exp).slice(1)}` : exp;
      return `${base} to the power of ${cleanExp}`;
    });
    s = s.replace(/([A-Za-z0-9)])\^(-?\d+)\b/g, (_, base, exp) => {
      const cleanExp = String(exp).startsWith('-') ? `minus ${String(exp).slice(1)}` : exp;
      return `${base} to the power of ${cleanExp}`;
    });

    // Greek commands \alpha, \beta, etc.
    s = s.replace(/\\([A-Za-z]+)/g, (full, name) => {
      const lower = name.toLowerCase();
      if (GREEK_MAP[lower]) return GREEK_MAP[lower].en;
      return name;
    });

    // Standalone equals sign
    s = s.replace(/\s*=\s*/g, ' equals ');

    // Academic abbreviations
    s = s
      .replace(/\bDr\.\s+/g, 'Doctor ')
      .replace(/\bProf\.\s+/g, 'Professor ')
      .replace(/\bFig\.\s+/g, 'Figure ')
      .replace(/\bEq\.\s+/g, 'Equation ')
      .replace(/\bCh\.\s+/g, 'Chapter ')
      .replace(/\be\.g\.,?\s*/gi, 'for example ')
      .replace(/\bi\.e\.,?\s*/gi, 'that is ')
      .replace(/\betc\./gi, 'et cetera.')
      .replace(/\bvs\.\s+/gi, 'versus ');

    return s.replace(/[{}]/g, '').replace(/\s{2,}/g, ' ').trim();
  }

  private normalizeBengali(input: string, _mathMode: MathReadingMode): string {
    let s = input;

    // Currency ৳৫০০ or ৫০০ টাকা
    s = s.replace(/৳\s*([\d০-৯]+(?:\.[\d০-৯]+)?)/g, (_, num) => `${bengaliNumberStringToWords(num)} টাকা`);

    // Fractions & math in Bengali prose
    s = s.replace(/\bE\s*=\s*mc\^2\b/g, 'ই সমান এম সি স্কয়ার');
    s = s.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '$1 ভাগ $2');
    s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, 'বর্গমূল $1');
    s = s.replace(/\\int\b/g, 'সমাকলন ');
    s = s.replace(/\\sum\b/g, 'সমষ্টি ');
    s = s.replace(/\\times|×/g, ' গুণ ');
    s = s.replace(/\\pm|±/g, ' যোগ বা বিয়োগ ');
    s = s.replace(/\\approx|≈/g, ' প্রায় সমান ');
    s = s.replace(/\^2\b/g, ' স্কয়ার');
    s = s.replace(/\^3\b/g, ' কিউব');
    s = s.replace(/\s*=\s*/g, ' সমান ');
    s = s.replace(/\s*\+\s*/g, ' যোগ ');

    // Greek commands in Bengali
    s = s.replace(/\\([A-Za-z]+)/g, (_, name) => {
      const lower = name.toLowerCase();
      return GREEK_MAP[lower]?.bn || name;
    });

    // Common Bengali abbreviations
    s = s
      .replace(/ড\.\s*/g, 'ডক্টর ')
      .replace(/প্রফেসর\s*/g, 'প্রফেসর ')
      .replace(/মোঃ\s*/g, 'মোহাম্মদ ')
      .replace(/মো\.\s*/g, 'মোহাম্মদ ')
      .replace(/পৃ\.\s*/g, 'পৃষ্ঠা ')
      .replace(/নং\s*/g, 'নম্বর ');

    // Verbalize Bengali & ASCII numbers into Bengali words so MMS-TTS (whose vocab
    // models Bengali script phonemes best) pronounces every number clearly and naturally!
    s = s.replace(/[\d০-৯]+(?:\.[\d০-৯]+)?/g, match => ` ${bengaliNumberStringToWords(match)} `);

    // Replace Bengali danda '।' and '॥' with comma/period pauses suitable for MMS VITS
    s = s
      .replace(/[।॥]+/g, '. ')
      .replace(/[“”"«»]/g, ' ')
      .replace(/[()[\]{}]/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    return s;
  }

  /**
   * Splits a paragraph or section into sentence-aligned chunks, tagging each chunk
   * with its detected script ('en' or 'bn') so mixed bilingual documents switch
   * seamlessly between Kokoro-82M (English) and MMS-TTS (Bengali) at sentence boundaries.
   */
  splitIntoTaggedChunks(
    cleanedParagraphs: string[],
    options: {
      maxChars?: number;
      languageMode?: LanguageMode;
      mathMode?: MathReadingMode;
    } = {}
  ): Array<{ originalText: string; speechText: string; language: LanguageCode }> {
    const maxChars = options.maxChars ?? 240;
    const languageMode = options.languageMode ?? 'auto';
    const mathMode = options.mathMode ?? 'natural';

    // 1. Break paragraphs into individual sentences (handling '.', '!', '?', and Bengali danda '।')
    const taggedSentences: Array<{ raw: string; lang: LanguageCode }> = [];

    for (const para of cleanedParagraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      const sentences = trimmed
        .split(/(?<=[.!?।॥])\s+/)
        .map(x => x.trim())
        .filter(Boolean);

      for (const sent of sentences) {
        const lang = detectLanguage(sent, languageMode);
        if (sent.length <= maxChars) {
          taggedSentences.push({ raw: sent, lang });
        } else {
          // Clause-level split for very long academic sentences
          const clauses = sent.split(/(?<=[,;:])\s+/).filter(Boolean);
          let buf = '';
          for (const cl of clauses) {
            if (buf && (buf.length + 1 + cl.length) > maxChars) {
              taggedSentences.push({ raw: buf.trim(), lang: detectLanguage(buf, languageMode) });
              buf = cl;
            } else {
              buf = buf ? `${buf} ${cl}` : cl;
            }
          }
          if (buf.trim()) {
            // Hard word-boundary split if a single clause still exceeds maxChars * 1.3
            let rem = buf.trim();
            while (rem.length > Math.floor(maxChars * 1.3)) {
              let cut = rem.lastIndexOf(' ', maxChars);
              if (cut < 40) cut = maxChars;
              taggedSentences.push({
                raw: rem.slice(0, cut).trim(),
                lang: detectLanguage(rem.slice(0, cut), languageMode)
              });
              rem = rem.slice(cut).trim();
            }
            if (rem) {
              taggedSentences.push({ raw: rem, lang: detectLanguage(rem, languageMode) });
            }
          }
        }
      }
    }

    // 2. Group consecutive same-language sentences up to maxChars for natural prosody
    const grouped: Array<{ originalText: string; speechText: string; language: LanguageCode }> = [];
    let currentRaw = '';
    let currentLang: LanguageCode | null = null;

    const flush = () => {
      if (!currentRaw || !currentLang) return;
      const speechText = this.normalizeForSpeech(currentRaw, {
        language: currentLang,
        mathMode
      });
      if (speechText.trim().length > 0 && (BENGALI_CHAR_RE.test(speechText) || LATIN_CHAR_RE.test(speechText) || /\d/.test(speechText))) {
        grouped.push({
          originalText: currentRaw.trim(),
          speechText: speechText.trim(),
          language: currentLang
        });
      }
      currentRaw = '';
      currentLang = null;
    };

    for (const item of taggedSentences) {
      if (currentLang === null) {
        currentLang = item.lang;
        currentRaw = item.raw;
      } else if (item.lang === currentLang && (currentRaw.length + 1 + item.raw.length) <= maxChars) {
        currentRaw = `${currentRaw} ${item.raw}`;
      } else {
        flush();
        currentLang = item.lang;
        currentRaw = item.raw;
      }
    }
    flush();

    return grouped;
  }

  /**
   * Convenience string splitter for single-language text inputs.
   */
  splitIntoChunks(text: string, maxChars = 240): string[] {
    return this.splitIntoTaggedChunks([text], { maxChars }).map(c => c.speechText);
  }
}

export const defaultNormalizer = new TextNormalizer();
