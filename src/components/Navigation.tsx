import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Activity,
  BookOpen,
  Cpu,
  Disc3,
  Download,
  FilePlus2,
  Moon,
  SlidersHorizontal,
  Sun
} from 'lucide-react';

export type NavTab = 'library' | 'prep' | 'processing' | 'player' | 'models';

const APK_RELEASE_URL =
  'https://github.com/rezvi3/audioscribe/releases/latest/download/AudioScribe-v2.0.0.apk';

interface NavigationProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenImport: () => void;
  hasActiveJob: boolean;
  hasPlayableBook: boolean;
}

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  onSelectTab,
  onOpenImport,
  hasActiveJob,
  hasPlayableBook
}) => {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof document === 'undefined') return 'dark';
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const handleThemeToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next: 'dark' | 'light' = theme === 'dark' ? 'light' : 'dark';
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const commit = () => {
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('audioscribe-theme', next);
      } catch {
        // ignore
      }
      setTheme(next);
    };

    if (!doc.startViewTransition || reduceMotion) {
      commit();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const vt = doc.startViewTransition(commit);
    vt.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${radius}px at ${x}px ${y}px)`
            ]
          },
          {
            duration: 620,
            easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
            pseudoElement: '::view-transition-new(root)'
          }
        );
      })
      .catch(() => {});
  };

  const items: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: boolean;
  }> = [
    { id: 'library', label: 'Library', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'prep', label: 'Prep Studio', icon: <SlidersHorizontal className="w-4 h-4" /> },
    {
      id: 'processing',
      label: 'Pipeline',
      icon: <Activity className="w-4 h-4" />,
      badge: hasActiveJob
    },
    {
      id: 'player',
      label: 'Player & Export',
      icon: <Disc3 className="w-4 h-4" />,
      badge: hasPlayableBook
    },
    { id: 'models', label: 'Neural Models', icon: <Cpu className="w-4 h-4" /> }
  ];

  return (
    <>
      {/* Desktop Glassmorphic Studio Sidebar */}
      <aside
        className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 z-30 select-none backdrop-blur-xl border-r"
        style={{
          background: 'var(--sidebar-bg)',
          borderColor: 'var(--border)'
        }}
      >
        <div className="p-6 border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="relative w-10 h-10 rounded-xl btn-accent flex items-center justify-center text-white font-bold shadow-md">
                <span className="font-display text-xl italic tracking-normal">A</span>
              </div>
              <div>
                <h1 className="text-base font-semibold tracking-tight text-[var(--text)]">
                  AudioScribe
                </h1>
                <p className="text-[11px] font-mono text-[var(--text-muted)]">
                  EN + বাংলা Studio
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleThemeToggle}
              aria-label={theme === 'dark' ? 'Switch to warm paper theme' : 'Switch to dark studio theme'}
              title={theme === 'dark' ? 'Warm Paper Mode' : 'Dark Studio Mode'}
              className="p-2 rounded-xl btn-ghost-studio text-[var(--text-secondary)] hover:text-[var(--accent)]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <button
            data-testid="nav-import-btn"
            onClick={onOpenImport}
            className="mt-5 w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl btn-accent text-sm font-medium"
          >
            <FilePlus2 className="w-4 h-4" />
            New Audiobook
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1.5">
          {items.map(item => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                data-testid={`nav-${item.id}`}
                onClick={() => onSelectTab(item.id)}
                className={`group relative w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-300 ${
                  active
                    ? 'text-[var(--text)] bg-[var(--surface-2)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]/50'
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[var(--accent)]"
                    aria-hidden="true"
                  />
                )}
                <span className="flex items-center gap-3">
                  <span
                    className={`transition-transform duration-300 group-hover:scale-110 ${
                      active ? 'text-[var(--accent)]' : ''
                    }`}
                  >
                    {item.icon}
                  </span>
                  {item.label}
                </span>
                {item.badge && (
                  <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 m-4 rounded-2xl studio-surface-2 text-xs space-y-2.5">
          <div className="space-y-1 text-[var(--text-muted)]">
            <div className="flex items-center gap-1.5 font-medium text-[var(--text)]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              100% On-Device CPU
            </div>
            <div>Kokoro-82M (EN) + MMS-TTS (বাংলা)</div>
            <div>M4B Chapters &amp; MP3 Mastering</div>
          </div>
          {!Capacitor.isNativePlatform() && (
            <a
              href={APK_RELEASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl btn-ghost-studio text-[var(--text)] font-medium text-xs"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
              Download Android APK
            </a>
          )}
        </div>
      </aside>

      {/* Mobile Glass Top Bar */}
      <header
        className="md:hidden sticky top-0 z-30 px-4 py-3 flex items-center justify-between backdrop-blur-xl border-b"
        style={{
          background: 'var(--sidebar-bg)',
          borderColor: 'var(--border)'
        }}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg btn-accent flex items-center justify-center font-display italic text-base text-white">
            A
          </div>
          <div>
            <div className="font-semibold text-sm leading-none text-[var(--text)]">AudioScribe</div>
            <div className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5">
              EN + বাংলা Neural
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleThemeToggle}
            aria-label="Toggle theme"
            className="p-2 rounded-lg btn-ghost-studio text-[var(--text-secondary)]"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={onOpenImport}
            className="flex items-center gap-1.5 btn-accent text-xs font-medium px-3 py-1.5 rounded-lg"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Import
          </button>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 backdrop-blur-xl border-t grid grid-cols-5 py-1.5 px-1"
        style={{
          background: 'var(--sidebar-bg)',
          borderColor: 'var(--border)'
        }}
      >
        {items.map(item => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center py-1 text-[11px] rounded-lg transition-colors ${
                active ? 'text-[var(--accent)] font-semibold' : 'text-[var(--text-muted)]'
              }`}
            >
              {item.icon}
              <span className="mt-0.5 truncate max-w-[64px]">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
