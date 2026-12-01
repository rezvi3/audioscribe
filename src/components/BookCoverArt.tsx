import React from 'react';
import { LanguageCode } from '../core/types';

interface BookCoverArtProps {
  title: string;
  languages: LanguageCode[];
  size?: 'sm' | 'md' | 'lg';
}

const PALETTES = [
  { bg1: '#231610', bg2: '#5B2912', accent: '#FF6B2C', ring: '#FBD3B4' },
  { bg1: '#0F1F22', bg2: '#173E43', accent: '#3ECFA5', ring: '#B5F2DF' },
  { bg1: '#1A1526', bg2: '#332652', accent: '#A484F7', ring: '#DDD2FD' },
  { bg1: '#211B11', bg2: '#4A3815', accent: '#E8B042', ring: '#FBE5B6' },
  { bg1: '#1D1419', bg2: '#481E30', accent: '#EC6B9E', ring: '#FAD1E1' }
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
  const badge = hasBn && hasEn ? 'EN·বাং' : hasBn ? 'বাংলা' : 'EN';

  const dims =
    size === 'sm'
      ? 'w-11 h-14 rounded-xl'
      : size === 'lg'
      ? 'w-24 h-32 rounded-2xl'
      : 'w-14 h-[74px] rounded-xl';

  return (
    <div
      className={`relative shrink-0 ${dims} overflow-hidden shadow-md select-none`}
      style={{
        background: `linear-gradient(145deg, ${pal.bg1} 0%, ${pal.bg2} 100%)`,
        border: '1px solid rgba(255,255,255,0.12)'
      }}
      aria-hidden="true"
    >
      <div
        className="absolute inset-y-0 left-0 w-1.5 z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(255,255,255,0.18), rgba(0,0,0,0.32) 65%, transparent)'
        }}
      />

      <svg
        viewBox="0 0 80 108"
        className="absolute inset-0 w-full h-full opacity-80"
        fill="none"
      >
        {pattern === 0 && (
          <>
            <circle cx="45" cy="42" r="22" stroke={pal.accent} strokeWidth="1.3" opacity="0.75" />
            <circle cx="45" cy="42" r="12" stroke={pal.ring} strokeWidth="1" opacity="0.45" />
          </>
        )}
        {pattern === 1 && (
          <>
            <path
              d="M12 58 C 26 34, 40 76, 54 44 S 70 60, 76 42"
              stroke={pal.accent}
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <path
              d="M12 44 C 28 24, 44 64, 58 34 S 72 50, 76 32"
              stroke={pal.ring}
              strokeWidth="1"
              opacity="0.5"
            />
          </>
        )}
        {pattern === 2 && (
          <>
            <rect
              x="24"
              y="24"
              width="34"
              height="34"
              rx="7"
              transform="rotate(14 41 41)"
              stroke={pal.accent}
              strokeWidth="1.3"
            />
            <circle cx="41" cy="41" r="8" fill={pal.accent} opacity="0.35" />
          </>
        )}
      </svg>

      <div className="absolute bottom-1.5 left-2 right-1.5 flex items-center">
        <span
          className="text-[9px] font-semibold tracking-tight px-1.5 py-0.5 rounded-md"
          style={{
            color: pal.ring,
            backgroundColor: 'rgba(0,0,0,0.42)'
          }}
        >
          {badge}
        </span>
      </div>
    </div>
  );
};
