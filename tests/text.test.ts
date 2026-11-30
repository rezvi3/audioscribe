import { describe, it, expect } from 'vitest';
import {
  TextNormalizer,
  bengaliIntegerToWords,
  bengaliNumberStringToWords,
  detectLanguage
} from '../src/core/text';

describe('Bilingual Text Normalizer & Math Verbalizer', () => {
  const normalizer = new TextNormalizer();

  it('rejoins hyphenated line breaks and removes standalone page markers', () => {
    const raw = 'In quantum electro-\ndynamics, interactions are local.\nPage 4 of 12\n--------\nNext paragraph.';
    const cleaned = normalizer.cleanReadingText(raw);

    expect(cleaned).toContain('electrodynamics, interactions are local.');
    expect(cleaned).not.toContain('Page 4 of 12');
    expect(cleaned).not.toContain('--------');
  });

  it('verbalizes English equations, fractions, Greek symbols, units, dates, and currency', () => {
    const input =
      'On 2026-11-05, Dr. Curie measured E = mc^2 and \\frac{a}{b} (with \\alpha, \\beta) at 44.1 kHz, 9.8 m/s^2, rest mass m_0, for $50.';
    const natural = normalizer.normalizeForSpeech(input, { language: 'en', mathMode: 'natural' });
    const symbolic = normalizer.normalizeForSpeech('\\frac{x}{y}', {
      language: 'en',
      mathMode: 'symbolic'
    });

    expect(natural).toContain('November 5th, 2026');
    expect(natural).toContain('Doctor Curie');
    expect(natural).toContain('E equals m c squared');
    expect(natural).toContain('a over b');
    expect(natural).toContain('alpha, beta');
    expect(natural).toContain('44.1 kilohertz');
    expect(natural).toContain('9.8 meters per second squared');
    expect(natural).toContain('m naught');
    expect(natural).toContain('50 dollars');
    expect(symbolic).toContain('fraction x divided by y');
  });

  it('converts বাংলা numerals, years, decimals, currency, and math into natural বাংলা words', () => {
    expect(bengaliIntegerToWords(71)).toBe('একাত্তর');
    expect(bengaliIntegerToWords(1971)).toBe('এক হাজার নয় শত একাত্তর');
    expect(bengaliNumberStringToWords('৩.১৪')).toBe('তিন দশমিক এক চার');

    const bnRaw = '১৯০৫ সালে বইটির মূল্য ছিল ৳৫০০ এবং সমীকরণটি ছিল E = mc^2।';
    const bnSpoken = normalizer.normalizeForSpeech(bnRaw, { language: 'bn' });

    expect(bnSpoken).toContain('এক হাজার নয় শত পাঁচ');
    expect(bnSpoken).toContain('পাঁচ শত টাকা');
    expect(bnSpoken).toContain('ই সমান এম সি স্কয়ার');
    expect(bnSpoken).not.toContain('১৯০৫');
    expect(bnSpoken).not.toContain('।');
  });

  it('auto-detects and segments mixed English + বাংলা paragraphs at sentence boundaries', () => {
    expect(detectLanguage('Faraday law of electromagnetic induction.')).toBe('en');
    expect(detectLanguage('আবিষ্ট তড়িৎ প্রবাহ সর্বদা বাধা প্রদান করে।')).toBe('bn');

    const chunks = normalizer.splitIntoTaggedChunks(
      [
        'Faraday discovered electromagnetic induction in 1831. আবিষ্ট তড়িৎ প্রবাহ সর্বদা তার উৎপত্তির কারণকে বাধা দেয়।'
      ],
      { languageMode: 'auto', maxChars: 200 }
    );

    expect(chunks.length).toBe(2);
    expect(chunks[0].language).toBe('en');
    expect(chunks[1].language).toBe('bn');
  });
});
