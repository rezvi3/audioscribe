import React, { useEffect, useState } from 'react';
import { Navigation, NavTab } from './components/Navigation';
import { AmbientField } from './components/AmbientField';
import { MiniPlayerDock } from './components/MiniPlayerDock';
import { ImportModal, ImportSubmission } from './features/import/ImportModal';
import { LibraryView } from './features/library/LibraryView';
import { PrepView } from './features/prep/PrepView';
import { ProcessingView } from './features/processing/ProcessingView';
import { PlayerView } from './features/player/PlayerView';
import { ModelsView } from './features/models/ModelsView';
import { Book, PipelineJob, SynthesisPlaybackMode } from './core/types';
import { storage } from './core/storage';
import { pipelineOrchestrator } from './core/pipeline';
import { workerClient } from './workers/workerClient';
import { playerController } from './core/audio/player';
import { attachNativeAudioSession } from './native/bridge';

const DEMO_PRESETS: Record<
  'en' | 'bn' | 'bilingual',
  { title: string; author: string; lang: 'en' | 'bn' | 'auto'; text: string }
> = {
  en: {
    title: 'Action Principles & Relativistic Symmetry',
    author: 'AudioScribe Physics Reader',
    lang: 'en',
    text: `CHAPTER 1: STATIONARY ACTION
In classical and quantum mechanics, physical trajectories render the action functional stationary. Einstein demonstrated mass-energy equivalence via E = mc^2.

CHAPTER 2: NOETHER CONSERVATION LAWS
Prof. Emmy Noether proved that continuous time translation symmetry guarantees conservation of energy.`
  },
  bn: {
    title: 'চিরায়ত বলবিদ্যা ও সংরক্ষণ সূত্র',
    author: 'অডিওস্ক্রাইব বাংলা সংস্করণ',
    lang: 'bn',
    text: `অধ্যায় ১: ন্যূনতম ক্রিয়ার নীতি
পদার্থবিজ্ঞানে প্রতিটি গতিশীল কণা এমন পথ অনুসরণ করে যেখানে ক্রিয়ার মান ন্যূনতম থাকে। ১৯০৫ সালে আইনস্টাইন আপেক্ষিকতার তত্ত্ব প্রদান করেন।

অধ্যায় ২: শক্তির সংরক্ষণশীলতা
সময়ের সাপেক্ষে প্রতিসাম্য থাকলে মোট শক্তি সংরক্ষিত থাকে।`
  },
  bilingual: {
    title: 'Electrodynamics Bilingual Viva Guide',
    author: 'PHY-302 Study Companion',
    lang: 'auto',
    text: `CHAPTER 1: FARADAY LAW OF INDUCTION
A time-varying magnetic flux induces an electromotive force across any closed conducting loop.
অধ্যায় ২: লেনজের সূত্র এবং শক্তির সংরক্ষণ
আবিষ্ট তড়িৎ প্রবাহ সবসময় এমন দিকে প্রবাহিত হয় যা তার উৎপত্তির কারণকে বাধা দেয়।`
  }
};

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('library');
  const [importOpen, setImportOpen] = useState(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [activeJob, setActiveJob] = useState<PipelineJob | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [synthesisMode, setSynthesisMode] = useState<SynthesisPlaybackMode>('full');

  const switchTabSmoothly = (next: NavTab) => {
    if (next === activeTab) return;
    setActiveTab(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const refreshBooks = async () => {
    const list = await storage.listBooks();
    setBooks(list);
    if (selectedBook) {
      const updated = list.find(b => b.id === selectedBook.id);
      if (updated) setSelectedBook(updated);
    }
  };

  useEffect(() => {
    attachNativeAudioSession(playerController);
    void refreshBooks();

    const unsubPlayer = playerController.subscribe(snap => {
      setIsAudioPlaying(snap.isPlaying);
    });

    const unsubJob = workerClient.onJobUpdate((job, book) => {
      setActiveJob(job);
      if (book) {
        setSelectedBook(prev => (!prev || prev.id === book.id ? book : prev));
        setBooks(prev => {
          const rest = prev.filter(b => b.id !== book.id);
          return [book, ...rest].sort((a, b) => b.updatedAt - a.updatedAt);
        });
      }
    });

    const unsubChunk = workerClient.onChunkReady((_chunk, book) => {
      setSelectedBook(prev => (!prev || prev.id === book.id ? book : prev));
      void playerController.updateLiveBook(book);
      setBooks(prev => {
        const rest = prev.filter(b => b.id !== book.id);
        return [book, ...rest].sort((a, b) => b.updatedAt - a.updatedAt);
      });
    });

    return () => {
      unsubPlayer();
      unsubJob();
      unsubChunk();
    };
  }, []);

  const handleImportSubmit = async (sub: ImportSubmission) => {
    const bookId = `book-${Date.now()}`;
    const { book, job } = await pipelineOrchestrator.prepareBook(bookId, {
      title: sub.title,
      author: sub.author,
      fileName: sub.fileName,
      category: sub.category,
      languageMode: sub.languageMode,
      mathMode: sub.mathMode,
      englishVoiceId: sub.englishVoiceId,
      bengaliVoiceId: sub.bengaliVoiceId,
      pdfData: sub.pdfBytes,
      rawTextInput: sub.rawText
    });

    setSelectedBook(book);
    setActiveJob(job);
    setSynthesisMode(sub.synthesisMode);
    await refreshBooks();

    if (sub.inspectFirst) {
      switchTabSmoothly('prep');
    } else {
      switchTabSmoothly('processing');
      void workerClient
        .runJob(job.id)
        .then(completedBook => {
          if (sub.synthesisMode === 'full' && completedBook.isFullyGenerated) {
            setSelectedBook(completedBook);
            void playerController.loadBook(completedBook, false);
          }
        })
        .catch(err => {
          console.error('[App] Synthesis job failed:', err);
        });
    }
  };

  const handleLaunchDemo = async (presetKey: 'en' | 'bn' | 'bilingual') => {
    const p = DEMO_PRESETS[presetKey];
    await handleImportSubmit({
      mode: 'text',
      rawText: p.text,
      fileName: `${presetKey}-demo.txt`,
      title: p.title,
      author: p.author,
      category: 'lecture_notes',
      languageMode: p.lang,
      mathMode: 'natural',
      englishVoiceId: 'af_heart',
      bengaliVoiceId: 'bn_mms',
      inspectFirst: false,
      synthesisMode
    });
  };

  const handleStartOrResumeSynthesis = async (book: Book, existingJob?: PipelineJob) => {
    const job =
      existingJob ||
      (await storage.getLatestJobForBook(book.id)) ||
      pipelineOrchestrator.createJob(book.id);
    await storage.saveJob(job);
    setSelectedBook(book);
    setActiveJob(job);
    switchTabSmoothly('processing');
    void workerClient.runJob(job.id).catch(err => {
      console.error('[App] Resume job failed:', err);
    });
  };

  const handleDeleteBook = async (bookId: string) => {
    if (playerController.getBook()?.id === bookId) {
      playerController.pause();
    }
    await storage.deleteBook(bookId);
    if (selectedBook?.id === bookId) {
      setSelectedBook(null);
    }
    await refreshBooks();
  };

  const isEnergized = isAudioPlaying || activeJob?.status === 'running';

  return (
    <div className="relative min-h-screen flex flex-col md:flex-row">
      <AmbientField isEnergized={isEnergized} />

      <Navigation
        activeTab={activeTab}
        onSelectTab={switchTabSmoothly}
        onOpenImport={() => setImportOpen(true)}
        hasActiveJob={activeJob?.status === 'running'}
        hasPlayableBook={Boolean(selectedBook?.isReadyForPlayback)}
      />

      <main className="relative z-10 flex-1 md:pl-64 px-4 sm:px-8 py-6 sm:py-10 pb-32 md:pb-24">
        <div key={activeTab} className="animate-view-enter">
          {activeTab === 'library' && (
            <LibraryView
              books={books}
              synthesisMode={synthesisMode}
              onChangeSynthesisMode={setSynthesisMode}
              onOpenImport={() => setImportOpen(true)}
              onListenBook={book => {
                setSelectedBook(book);
                void playerController.loadBook(book, false);
                switchTabSmoothly('player');
              }}
              onPrepBook={book => {
                setSelectedBook(book);
                switchTabSmoothly('prep');
              }}
              onResumeBook={book => void handleStartOrResumeSynthesis(book)}
              onDeleteBook={id => void handleDeleteBook(id)}
              onLaunchDemo={preset => void handleLaunchDemo(preset)}
            />
          )}

          {activeTab === 'prep' && (
            <PrepView
              book={selectedBook}
              onBookUpdated={updated => {
                setSelectedBook(updated);
                void refreshBooks();
              }}
              onStartSynthesis={book => void handleStartOrResumeSynthesis(book)}
            />
          )}

          {activeTab === 'processing' && (
            <ProcessingView
              job={activeJob}
              book={selectedBook}
              synthesisMode={synthesisMode}
              onChangeSynthesisMode={setSynthesisMode}
              onPause={jobId => void workerClient.pauseJob(jobId)}
              onResume={(job, book) => void handleStartOrResumeSynthesis(book, job)}
              onCancel={jobId => void workerClient.cancelJob(jobId)}
              onOpenPlayer={book => {
                setSelectedBook(book);
                void playerController.loadBook(book, false);
                switchTabSmoothly('player');
              }}
            />
          )}

          {activeTab === 'player' && <PlayerView book={selectedBook} />}

          {activeTab === 'models' && <ModelsView />}
        </div>
      </main>

      <MiniPlayerDock
        visible={activeTab !== 'player'}
        onExpandPlayer={() => switchTabSmoothly('player')}
      />

      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onSubmit={handleImportSubmit}
      />
    </div>
  );
};
