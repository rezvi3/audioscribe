import React from 'react';
import { Capacitor } from '@capacitor/core';
import {
  BookOpen,
  Cpu,
  Disc3,
  Download,
  FilePlus2,
  SlidersHorizontal,
  Activity
} from 'lucide-react';

const APK_RELEASE_URL =
  'https://github.com/rezvi3/audioscribe/releases/latest/download/AudioScribe-v2.0.0.apk';

export type NavTab = 'library' | 'prep' | 'processing' | 'player' | 'models';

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
      {/* Desktop Editorial Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-ink-900 text-paper-100 border-r border-ink-800 select-none">
        <div className="p-6 border-b border-ink-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-600 flex items-center justify-center text-white font-bold shadow-sm">
              AS
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-paper-50">AudioScribe</h1>
              <p className="text-xs text-ink-400">EN + বাংলা Neural Studio</p>
            </div>
          </div>
          <button
            data-testid="nav-import-btn"
            onClick={onOpenImport}
            className="mt-5 w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition shadow-sm"
          >
            <FilePlus2 className="w-4 h-4" />
            New Audiobook
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {items.map(item => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                data-testid={`nav-${item.id}`}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? 'bg-ink-800 text-paper-50 shadow-inner'
                    : 'text-ink-400 hover:text-paper-100 hover:bg-ink-800/50'
                }`}
              >
                <span className="flex items-center gap-3">
                  {item.icon}
                  {item.label}
                </span>
                {item.badge && (
                  <span className="w-2 h-2 rounded-full bg-amber-600 animate-pulse" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 m-4 rounded-xl bg-ink-800/80 border border-ink-700 text-xs text-ink-400 space-y-2.5">
          <div className="space-y-1">
            <div className="font-medium text-paper-200">100% On-Device Inference</div>
            <div>Kokoro-82M (EN) + MMS-TTS (বাংলা)</div>
            <div>M4B Chapters &amp; MP3 Mastering</div>
          </div>
          {!Capacitor.isNativePlatform() && (
            <a
              href={APK_RELEASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-paper-100/10 hover:bg-paper-100/20 text-paper-50 font-medium transition border border-ink-700"
            >
              <Download className="w-3.5 h-3.5 text-amber-500" />
              Download Android APK
            </a>
          )}
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-30 bg-ink-900 text-paper-50 px-4 py-3 flex items-center justify-between border-b border-ink-800">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-amber-600 flex items-center justify-center text-xs font-bold">
            AS
          </div>
          <span className="font-semibold text-sm">AudioScribe</span>
        </div>
        <button
          onClick={onOpenImport}
          className="flex items-center gap-1.5 bg-amber-600 text-white text-xs font-medium px-3 py-1.5 rounded-lg"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          Import
        </button>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-ink-900 text-paper-100 border-t border-ink-800 grid grid-cols-5 py-1.5 px-1">
        {items.map(item => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center py-1 text-[11px] rounded-lg ${
                active ? 'text-amber-600 font-semibold' : 'text-ink-400'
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
