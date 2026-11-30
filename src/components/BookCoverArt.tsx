import React from 'react';
import { LanguageCode } from '../core/types';

interface BookCoverArtProps {
  title: string;
  languages: LanguageCode[];
  size?: 'sm' | 'md' | 'lg';
}

const PALETTES = [
  { bg1: '#231610', bg2: '#5B2912', accent: '#F28B45', ring: '#FBD3B4' },
  { bg1: '#101F22', bg2: '#183D42', accent: '#3ECFA5', ring: '#B5F2DF' },
  { bg1: '#1B1626', bg2: '#352754', accent: '#A484F7', ring: '#DDD2FD' },
  { bg1: '#221C11', bg2: '#4B3915', accent: '#E8B042', ring: '#FBE5B6' },
  { bg1: '#1E1419', bg2: '#4A1F31', accent: '#EC6B9E', ring: '#FAD1E1' }
];

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export const BookCoverArt: React.FC<BookCoverArtProps> = ({
  title,
  languages,
  size = 'md'
}) => {
  const h = hashString(title || 'AudioScribe');
  const pal = PALETTES[h % PALETTES.length];
  const pattern = h % 3;
  const hasBn = languages.includes('bn');
  const hasEn = languages.includes('en');
  const badge = hasBn && hasEn ? 'EN·বাং' : hasBn ? 'বাংলা' : 'ENG';

  const dims =
    size === 'sm'
      ? 'w-11 h-14 rounded-lg'
      : size === 'lg'
      ? 'w-24 h-32 rounded-xl'
      : 'w-16 h-[84px] rounded-xl';

  return (
    <div
      className={`book-jacket relative shrink-0 ${dims} overflow-hidden shadow-lg select-none`}
      style={{
        background: `linear-gradient(145deg, ${pal.bg1} 0%, ${pal.bg2} 100%)`,
        border: '1px solid rgba(255,255,255,0.14)'
      }}
      aria-hidden="true"
    >
      {/* Tactile hardcover spine crease */}
      <div
        className="absolute inset-y-0 left-0 w-2 z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(255,255,255,0.18), rgba(0,0,0,0.35) 60%, transparent)'
        }}
      />

      {/* Generative scientific/acoustic vector motif */}
      <svg
        viewBox="0 0 80 108"
        className="absolute inset-0 w-full h-full opacity-80"
        fill="none"
      >
        {pattern === 0 && (
          <>
            <circle cx="46" cy="44" r="24" stroke={pal.accent} strokeWidth="1.2" opacity="0.7" />
            <circle cx="46" cy="44" r="14" stroke={pal.ring} strokeWidth="0.9" opacity="0.45" />
            <ellipse
              cx="46"
              cy="44"
              rx="28"
              ry="10"
              transform="rotate(-28 46 44)"
              stroke={pal.accent}
              strokeWidth="1.1"
            />
          </>
        )}
        {pattern === 1 && (
          <>
            <path
              d="M10 62 C 24 34, 38 82, 52 46 S 70 64, 78 44"
              stroke={pal.accent}
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M10 48 C 26 24, 42 68, 58 34 S 72 52, 78 32"
              stroke={pal.ring}
              strokeWidth="1"
              opacity="0.5"
            />
          </>
        )}
        {pattern === 2 && (
          <>
            <rect
              x="22"
              y="22"
              width="38"
              height="38"
              rx="6"
              transform="rotate(15 41 41)"
              stroke={pal.accent}
              strokeWidth="1.2"
            />
            <circle cx="41" cy="41" r="9" fill={pal.accent} opacity="0.32" />
          </>
        )}
      </svg>

      {/* Edition Foil Stamp */}
      <div className="absolute bottom-1.5 left-2.5 right-1.5 flex items-center justify-between">
        <span
          className="text-[8px] font-mono font-semibold tracking-wider px-1 py-0.5 rounded"
          style={{
            color: pal.ring,
            backgroundColor: 'rgba(0,0,0,0.38)'
          }}
        >
          {badge}
        </span>
      </div>
    </div>
  );
};
