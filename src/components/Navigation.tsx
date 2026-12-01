import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Activity,
  BookOpen,
  Cpu,
  Disc3,
  Download,
  Moon,
  Plus,
  Sun
} from 'lucide-react';

export type NavTab = 'library' | 'processing' | 'player' | 'models' | 'prep';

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

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('audioscribe-theme', next);
    } catch {
      // ignore
    }
    setTheme(next);
  };

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    dot?: boolean;
  }> = [
    { id: 'library', label: 'Library', icon: <BookOpen className="w-4 h-4" /> },
    ...(hasActiveJob
      ? [
          {
            id: 'processing' as const,
            label: 'Converting',
            icon: <Activity className="w-4 h-4" />,
            dot: true
          }
        ]
      : []),
    {
      id: 'player',
      label: 'Player',
      icon: <Disc3 className="w-4 h-4" />,
      dot: hasPlayableBook && !hasActiveJob
    },
    { id: 'models', label: 'Voices', icon: <Cpu className="w-4 h-4" /> }
  ];

  return (
    <>
      {/* Desktop Clean Sidebar */}
      <aside
        className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 z-30 border-r select-none"
        style={{ backgroundColor: 'var(--sidebar-bg)', borderColor: 'var(--border)' }}
      >
        <div className="p-5 border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg btn-accent flex items-center justify-center font-semibold text-sm text-white">
                AS
              </div>
              <span className="font-semibold text-base text-[var(--text)]">AudioScribe</span>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Switch theme"
              className="w-8 h-8 rounded-lg btn-ghost-studio flex items-center justify-center text-[var(--text-secondary)]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <button
            data-testid="nav-import-btn"
            onClick={onOpenImport}
            className="mt-4 w-full h-10 flex items-center justify-center gap-2 rounded-xl btn-accent text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Import PDF
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map(item => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                data-testid={`nav-${item.id}`}
                onClick={() => onSelectTab(item.id)}
                className={`w-full h-10 flex items-center justify-between px-3 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[var(--surface-2)] text-[var(--text)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className={active ? 'text-[var(--accent)]' : ''}>{item.icon}</span>
                  {item.label}
                </span>
                {item.dot && <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />}
              </button>
            );
          })}
        </nav>

        {!Capacitor.isNativePlatform() && (
          <div className="p-4 border-t" style={{ borderColor: 'var(--border)' }}>
            <a
              href={APK_RELEASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-9 inline-flex items-center justify-center gap-2 rounded-xl btn-ghost-studio text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
              Android APK
            </a>
          </div>
        )}
      </aside>

      {/* Mobile Top App Bar (Safe-Area Aligned) */}
      <header
        className="md:hidden sticky top-0 z-30 pt-safe border-b select-none"
        style={{ backgroundColor: 'var(--sidebar-bg)', borderColor: 'var(--border)' }}
      >
        <div className="h-14 px-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg btn-accent flex items-center justify-center text-xs font-bold text-white">
              AS
            </div>
            <span className="font-semibold text-base text-[var(--text)]">AudioScribe</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Switch theme"
              className="w-9 h-9 rounded-xl btn-ghost-studio flex items-center justify-center text-[var(--text-secondary)]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={onOpenImport}
              className="h-9 px-3.5 rounded-xl btn-accent inline-flex items-center gap-1.5 text-xs font-medium"
            >
              <Plus className="w-4 h-4" />
              Import
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (Safe-Area Aligned) */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe border-t select-none"
        style={{ backgroundColor: 'var(--sidebar-bg)', borderColor: 'var(--border)' }}
      >
        <div
          className={`h-14 grid ${
            navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
          } items-center px-2`}
        >
          {navItems.map(item => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`h-12 flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
