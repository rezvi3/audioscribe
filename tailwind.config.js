/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: {
          50: '#FDFBF7',
          100: '#FAF6EE',
          200: '#F1E9DA',
          300: '#E2D4BC'
        },
        ink: {
          900: '#161412',
          800: '#26221E',
          700: '#3D3730',
          500: '#6E655B',
          400: '#968B7E'
        },
        amber: {
          600: '#C4621A',
          700: '#9E4B10'
        }
      },
      fontFamily: {
        serif: ['"Newsreader"', '"Noto Serif Bengali"', 'Georgia', 'serif'],
        sans: ['"Inter"', '"Noto Sans Bengali"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace']
      }
    }
  },
  plugins: []
};
