import React, { useEffect, useState } from 'react';
import { Navigation, NavTab } from './components/Navigation';
import { MiniPlayerDock } from './components/MiniPlayerDock';
import { VoiceSetupModal } from './components/VoiceSetupModal';
import { ImportModal, ImportSubmission } from './features/import/ImportModal';
import { LibraryView } from './features/library/LibraryView';
import { PrepView } from './features/prep/PrepView';
import { ProcessingView } from './features/processing/ProcessingView';
import { PlayerView } from './features/player/PlayerView';
import { ModelsView } from './features/models/ModelsView';
import { Book, ModelStatus, PipelineJob, SynthesisPlaybackMode } from './core/types';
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
    title: 'Action Principles & Relativity',
    author: 'Physics Reader',
    lang: 'en',
    text: `CHAPTER 1: STATIONARY ACTION
In classical and quantum mechanics, physical trajectories render the action functional stationary. Einstein demonstrated mass-energy equivalence via E = mc^2.

CHAPTER 2: NOETHER CONSERVATION LAWS
Prof. Emmy Noether proved that continuous time translation symmetry guarantees conservation of energy.`
  },
  bn: {
    title: 'চিরায়ত বলবিদ্যা ও সংরক্ষণ সূত্র',
    author: 'বাংলা সংস্করণ',
    lang: 'bn',
    text: `অধ্যায় ১: ন্যূনতম ক্রিয়ার নীতি
পদার্থবিজ্ঞানে প্রতিটি গতিশীল কণা এমন পথ অনুসরণ করে যেখানে ক্রিয়ার মান ন্যূনতম থাকে। ১৯০৫ সালে আইনস্টাইন আপেক্ষিকতার তত্ত্ব প্রদান করেন।

অধ্যায় ২: শক্তির সংরক্ষণশীলতা
সময়ের সাপেক্ষে প্রতিসাম্য থাকলে মোট শক্তি সংরক্ষিত থাকে।`
  },
  bilingual: {
    title: 'Electrodynamics Bilingual Guide',
    author: 'Study Companion',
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
  const [voiceSetupOpen, setVoiceSetupOpen] = useState(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [activeJob, setActiveJob] = useState<PipelineJob | null>(null);
  const [synthesisMode, setSynthesisMode] = useState<SynthesisPlaybackMode>('full');
  const [modelStatuses, setModelStatuses] = useState<Record<string, ModelStatus>>({});

  const switchTab = (next: NavTab) => {
    if (next === activeTab) return;
    setActiveTab(next);
    window.scrollTo({ top: 0 });
  };

  const refreshBooks = async () => {
    const list = await storage.listBooks();
    setBooks(list);
    if (selectedBook) {
      const updated = list.find(b => b.id === selectedBook.id);
      if (updated) setSelectedBook(updated);
    }
  };

  const refreshModelStatuses = async () => {
    try {
      const list = await workerClient.getModelStatuses();
      const map: Record<string, ModelStatus> = {};
      for (const s of list) map[s.modelId] = s;
      setModelStatuses(map);

      // Prompt once per session on fresh devices where neither voice pack is installed yet
      const anyReady = list.some(s => s.state === 'ready');
      const isAutomatedWebDriver = typeof navigator !== 'undefined' && navigator.webdriver === true;
      const alreadyPrompted = sessionStorage.getItem('audioscribe-voice-prompted') === '1';
      if (!anyReady && !alreadyPrompted && !isAutomatedWebDriver) {
        sessionStorage.setItem('audioscribe-voice-prompted', '1');
        setVoiceSetupOpen(true);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    attachNativeAudioSession(playerController);
    void refreshBooks();
    void refreshModelStatuses();

    const unsubModel = workerClient.onModelProgress((modelId, progress, statusText) => {
      setModelStatuses(prev => ({
        ...prev,
        [modelId]: {
          modelId,
          state: progress >= 100 ? 'ready' : 'downloading',
          progress,
          loadedInMemory: progress >= 100,
          statusText
        }
      }));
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
      unsubModel();
      unsubJob();
      unsubChunk();
    };
  }, []);

  const handleDownloadModel = async (modelId: string) => {
    setModelStatuses(prev => ({
      ...prev,
      [modelId]: {
        modelId,
        state: 'downloading',
        progress: 2,
        loadedInMemory: false,
        statusText: 'Starting...'
      }
    }));
    const updated = await workerClient.preloadModel(modelId);
    const map: Record<string, ModelStatus> = {};
    for (const s of updated) map[s.modelId] = s;
    setModelStatuses(map);
  };

  const handleDownloadSelectedModels = async (ids: string[]) => {
    for (const id of ids) {
      await handleDownloadModel(id);
    }
  };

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
      switchTab('prep');
    } else {
      switchTab('processing');
      void workerClient
        .runJob(job.id)
        .then(completedBook => {
          void refreshModelStatuses();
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
    switchTab('processing');
    void workerClient
      .runJob(job.id)
      .then(() => void refreshModelStatuses())
      .catch(err => {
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

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      <Navigation
        activeTab={activeTab}
        onSelectTab={switchTab}
        onOpenImport={() => setImportOpen(true)}
        hasActiveJob={activeJob?.status === 'running'}
        hasPlayableBook={Boolean(selectedBook?.isReadyForPlayback)}
      />

      <main className="flex-1 md:pl-60 px-4 sm:px-8 py-5 sm:py-8 pb-28 md:pb-20">
        <div key={activeTab} className="animate-view-enter">
          {activeTab === 'library' && (
            <LibraryView
              books={books}
              modelStatuses={modelStatuses}
              synthesisMode={synthesisMode}
              onChangeSynthesisMode={setSynthesisMode}
              onOpenVoiceSetup={() => setVoiceSetupOpen(true)}
              onOpenImport={() => setImportOpen(true)}
              onListenBook={book => {
                setSelectedBook(book);
                void playerController.loadBook(book, false);
                switchTab('player');
              }}
              onPrepBook={book => {
                setSelectedBook(book);
                switchTab('prep');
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
                switchTab('player');
              }}
            />
          )}

          {activeTab === 'player' && <PlayerView book={selectedBook} />}

          {activeTab === 'models' && (
            <ModelsView statuses={modelStatuses} onDownloadModel={handleDownloadModel} />
          )}
        </div>
      </main>

      <MiniPlayerDock
        visible={activeTab !== 'player'}
        onExpandPlayer={() => switchTab('player')}
      />

      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onSubmit={handleImportSubmit}
      />

      <VoiceSetupModal
        isOpen={voiceSetupOpen}
        statuses={modelStatuses}
        onDownloadSelected={handleDownloadSelectedModels}
        onClose={() => setVoiceSetupOpen(false)}
      />
    </div>
  );
};
