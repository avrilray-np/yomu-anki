import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FolderKanban,
  GraduationCap,
  RefreshCw,
  Settings,
} from 'lucide-react';
import type { AppSettings, Deck, LookupHistoryItem, VocabCard } from './types';
import {
  DEFAULT_SETTINGS,
  deleteCard,
  deleteDeck,
  ensureInitialData,
  replaceAllData,
  saveCard,
  saveDeck,
  saveLookupHistory,
  saveSettings,
} from './lib/db';
import {
  MAX_LOOKUP_HISTORY,
  makeLookupHistoryKey,
  upsertLookupHistory,
} from './lib/lookupHistory';
import { offlineDict } from './lib/dictionary';
import { isDue } from './lib/srs';
import { syncWithCloudflare, type SyncSummary } from './lib/cloudflareSync';
import { LookupView } from './components/LookupView';
import { DecksView } from './components/DecksView';
import { ReviewView } from './components/ReviewView';
import { SettingsView } from './components/SettingsView';
import { WordModal, type WordModalTarget } from './components/WordModal';

type TabKey = 'lookup' | 'decks' | 'review' | 'settings';

export const App: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('lookup');
  const [decks, setDecks] = useState<Deck[]>([]);
  const [cards, setCards] = useState<VocabCard[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  const [dictReady, setDictReady] = useState(false);
  const [dictCount, setDictCount] = useState(0);

  const [reviewDeckId, setReviewDeckId] = useState<string | 'all'>('all');
  const [modalTarget, setModalTarget] = useState<WordModalTarget | null>(null);
  const [quickSyncing, setQuickSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupHistory, setLookupHistory] = useState<LookupHistoryItem[]>([]);
  const lookupHistoryRef = useRef<LookupHistoryItem[]>([]);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const syncInFlightRef = useRef<Promise<SyncSummary | undefined> | null>(null);
  const activeSyncControllerRef = useRef<AbortController | null>(null);
  const syncStartedAtRef = useRef<number>(0);
  const pendingSyncRef = useRef(false);
  const autoSyncTimerRef = useRef<number | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    mainScrollRef.current?.scrollTo(0, 0);
  }, [tab]);

  const reloadLocalData = useCallback(async () => {
    const data = await ensureInitialData();
    setDecks(data.decks);
    setCards(data.cards);
    settingsRef.current = data.settings;
    setSettings(data.settings);
    lookupHistoryRef.current = data.lookupHistory;
    setLookupHistory(data.lookupHistory);
    return data.settings;
  }, []);

  const runCloudSync = useCallback(
    async (
      silent = false,
      overrideSettings?: AppSettings
    ): Promise<SyncSummary | undefined> => {
      const current = overrideSettings ?? settingsRef.current;
      if (!current.syncPasscode.trim()) {
        if (!silent) {
          throw new Error('请先填写个人同步口令');
        }
        return undefined;
      }

      if (syncInFlightRef.current) {
        if (!silent) {
          if (Date.now() - syncStartedAtRef.current >= 1500) {
            pendingSyncRef.current = false;
            activeSyncControllerRef.current?.abort();
          }
          await syncInFlightRef.current.catch(() => undefined);
          return runCloudSync(false, overrideSettings);
        }
        pendingSyncRef.current = true;
        return undefined;
      }

      const controller = new AbortController();
      activeSyncControllerRef.current = controller;
      syncStartedAtRef.current = Date.now();
      const watchdogId = window.setTimeout(() => controller.abort(), 15000);

      const task = (async () => {
        setQuickSyncing(true);
        try {
          const summary = await syncWithCloudflare(current, controller.signal);
          const latest = settingsRef.current;
          const remotePrefs = summary.mergedPreferences;
          const shouldApplyRemotePrefs =
            Boolean(remotePrefs) &&
            remotePrefs!.updatedAt > (latest.preferencesUpdatedAt ?? 0);

          const next: AppSettings = {
            ...latest,
            lastSyncedAt: summary.syncedAt,
            ...(shouldApplyRemotePrefs && remotePrefs
              ? {
                  defaultDeckId: remotePrefs.defaultDeckId,
                  showFuriganaInReview: remotePrefs.showFuriganaInReview,
                  preferencesUpdatedAt: remotePrefs.updatedAt,
                }
              : {}),
          };
          await saveSettings(next);
          settingsRef.current = next;
          setSettings(next);
          setSyncError(false);
          await reloadLocalData();

          if (summary.hasNewerLocalMutations) {
            pendingSyncRef.current = true;
          }
          return summary;
        } catch (err) {
          setSyncError(true);
          if (!silent) {
            throw err;
          }
          return undefined;
        } finally {
          window.clearTimeout(watchdogId);
          if (activeSyncControllerRef.current === controller) {
            activeSyncControllerRef.current = null;
          }
          syncInFlightRef.current = null;
          setQuickSyncing(false);
          if (pendingSyncRef.current && settingsRef.current.autoSync) {
            pendingSyncRef.current = false;
            void runCloudSync(true);
          } else {
            pendingSyncRef.current = false;
          }
        }
      })();

      syncInFlightRef.current = task;
      return task;
    },
    [reloadLocalData]
  );

  const scheduleAutoSync = useCallback(() => {
    const current = settingsRef.current;
    if (!current.syncPasscode.trim() || !current.autoSync) return;
    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      autoSyncTimerRef.current = null;
      void runCloudSync(true);
    }, 350);
  }, [runCloudSync]);

  useEffect(() => {
    reloadLocalData().then((loadedSettings) => {
      setReady(true);
      if (loadedSettings.syncPasscode.trim() && loadedSettings.autoSync) {
        void runCloudSync(true);
      }
    });

    offlineDict
      .ensureLoaded()
      .then(() => {
        setDictCount(offlineDict.getEntryCount());
        setDictReady(true);
      })
      .catch((err) => {
        console.error('Failed to load offline dictionary:', err);
      });

    const triggerResumeSync = () => {
      const cur = settingsRef.current;
      if (cur.syncPasscode.trim() && cur.autoSync) {
        if (autoSyncTimerRef.current !== null) {
          window.clearTimeout(autoSyncTimerRef.current);
          autoSyncTimerRef.current = null;
        }
        if (syncInFlightRef.current && Date.now() - syncStartedAtRef.current >= 10000) {
          activeSyncControllerRef.current?.abort();
        }
        void runCloudSync(true);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerResumeSync();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', triggerResumeSync);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', triggerResumeSync);
      if (autoSyncTimerRef.current !== null) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, [reloadLocalData, runCloudSync]);

  const dueCount = useMemo(
    () => cards.filter((c) => isDue(c.srs)).length,
    [cards]
  );

  const handleRecordLookupHistory = useCallback(
    async (
      item: Omit<LookupHistoryItem, 'key' | 'queriedAt'> & { queriedAt?: number },
      replaceKey?: string
    ) => {
      const nextHistory = upsertLookupHistory(
        lookupHistoryRef.current,
        item,
        MAX_LOOKUP_HISTORY,
        replaceKey
      );
      lookupHistoryRef.current = nextHistory;
      setLookupHistory(nextHistory);
      await saveLookupHistory(nextHistory);
      scheduleAutoSync();
    },
    [scheduleAutoSync]
  );

  // Pure card persistence (used by ReviewView SRS updates without touching Lookup state)
  const handleSaveCard = async (card: VocabCard) => {
    await saveCard(card);
    setCards((prev) => {
      const idx = prev.findIndex((c) => c.id === card.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = card;
        return next;
      }
      return [card, ...prev];
    });
    scheduleAutoSync();
  };

  // Modal save handler: clears lookup search input, remembers last chosen deck, and updates lookup history
  const handleSaveCardFromModal = async (card: VocabCard) => {
    await handleSaveCard(card);
    setLookupQuery('');

    const chosenDeckId = card.deckIds[0];
    const deckExplicitlyChosen =
      !modalTarget?.existingCard ||
      modalTarget.existingCard.deckIds[0] !== chosenDeckId;
    if (
      deckExplicitlyChosen &&
      chosenDeckId &&
      chosenDeckId !== settingsRef.current.defaultDeckId
    ) {
      const nextSettings: AppSettings = {
        ...settingsRef.current,
        defaultDeckId: chosenDeckId,
        preferencesUpdatedAt: Date.now(),
      };
      await saveSettings(nextSettings);
      settingsRef.current = nextSettings;
      setSettings(nextSettings);
      scheduleAutoSync();
    }

    if (modalTarget?.recordInHistory) {
      const prevWord = modalTarget.existingCard?.word ?? modalTarget.initialEntry.word;
      const prevReading =
        modalTarget.existingCard?.reading ?? modalTarget.initialEntry.reading;
      const replaceKey = makeLookupHistoryKey(prevWord, prevReading);

      await handleRecordLookupHistory(
        {
          word: card.word,
          reading: card.reading,
          pos: card.pos,
          meaning: card.meaning,
          originWord: card.originWord,
          originLang: card.originLang,
          surface:
            modalTarget.surface && modalTarget.surface !== card.word
              ? modalTarget.surface
              : undefined,
          reasons: modalTarget.reasons,
        },
        replaceKey
      );
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    await deleteCard(cardId);
    setCards((prev) => prev.filter((c) => c.id !== cardId));
    scheduleAutoSync();
  };

  const handleCreateDeck = async (
    name: string,
    description = '',
    color = '#C84B31'
  ): Promise<Deck> => {
    const now = Date.now();
    const deck: Deck = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `deck-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      description,
      color,
      createdAt: now,
      updatedAt: now,
    };
    await saveDeck(deck);
    setDecks((prev) => [...prev, deck]);
    scheduleAutoSync();
    return deck;
  };

  const handleUpdateDeck = async (deck: Deck) => {
    await saveDeck(deck);
    setDecks((prev) => prev.map((d) => (d.id === deck.id ? deck : d)));
    scheduleAutoSync();
  };

  const handleDeleteDeck = async (deckId: string) => {
    await deleteDeck(deckId);
    await reloadLocalData();
    scheduleAutoSync();
  };

  const handleUpdateSettings = useCallback(
    async (next: AppSettings) => {
      const prev = settingsRef.current;
      const prefsChanged =
        prev.defaultDeckId !== next.defaultDeckId ||
        prev.showFuriganaInReview !== next.showFuriganaInReview;
      const stamped: AppSettings = {
        ...next,
        lastSyncedAt: prev.lastSyncedAt ?? next.lastSyncedAt,
        preferencesUpdatedAt: prefsChanged
          ? Date.now()
          : Math.max(
              prev.preferencesUpdatedAt ?? 0,
              next.preferencesUpdatedAt ?? 0
            ),
      };
      settingsRef.current = stamped;
      setSettings(stamped);
      await saveSettings(stamped);
      if (prefsChanged) {
        scheduleAutoSync();
      }
    },
    [scheduleAutoSync]
  );

  const handleImportBackup = async (
    importedDecks: Deck[],
    importedCards: VocabCard[]
  ) => {
    await replaceAllData(importedDecks, importedCards);
    await reloadLocalData();
    scheduleAutoSync();
  };

  const handleQuickSync = async () => {
    if (syncInFlightRef.current && Date.now() - syncStartedAtRef.current < 1500) {
      return;
    }
    try {
      await runCloudSync(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : '云同步失败');
    }
  };

  const hasCloudSync = Boolean(settings.syncPasscode.trim());

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] text-stone-500 text-sm">
        正在载入词库...
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-[#FAF7F2] text-[#1F2421] flex flex-col overflow-hidden">
      {/* Top App Bar */}
      <header className="shrink-0 z-30 bg-[#FAF7F2]/95 backdrop-blur-md border-b border-stone-200/80 pt-safe">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo-96.png"
              alt="読ム词"
              width={36}
              height={36}
              className="w-9 h-9 rounded-lg object-cover shrink-0 select-none"
            />
            <div>
              <h1 className="text-base font-bold leading-tight tracking-tight">
                読ム词
              </h1>
              <p className="text-[11px] text-stone-500 leading-none mt-0.5">
                已收录 {cards.length} 词 · 待复习 {dueCount}
              </p>
            </div>
          </div>

          {hasCloudSync && (
            <button
              type="button"
              onClick={handleQuickSync}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border text-xs font-medium active:scale-95 transition ${
                syncError
                  ? 'border-amber-300 text-amber-700 hover:bg-amber-50'
                  : 'border-stone-200 text-stone-700 hover:bg-stone-50'
              }`}
              title="点击同步或重连 Cloudflare D1"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  syncError ? 'text-amber-600' : 'text-emerald-600'
                } ${quickSyncing ? 'animate-spin' : ''}`}
              />
              {quickSyncing ? '同步中' : syncError ? '同步重试' : '云同步'}
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main
        ref={mainScrollRef}
        className={
          tab === 'decks'
            ? 'flex-1 min-h-0 flex max-w-2xl w-full mx-auto overflow-hidden'
            : 'flex-1 min-h-0 overflow-y-auto overscroll-y-contain'
        }
      >
        {tab === 'decks' ? (
          <DecksView
            decks={decks}
            cards={cards}
            defaultDeckId={settings.defaultDeckId}
            onCreateDeck={handleCreateDeck}
            onUpdateDeck={handleUpdateDeck}
            onDeleteDeck={handleDeleteDeck}
            onOpenWordModal={setModalTarget}
          />
        ) : (
          <div className="max-w-2xl w-full mx-auto px-4 pt-4 pb-6">
            {tab === 'lookup' && (
              <LookupView
                dictReady={dictReady}
                cards={cards}
                decks={decks}
                settings={settings}
                query={lookupQuery}
                onQueryChange={setLookupQuery}
                lookupHistory={lookupHistory}
                onRecordHistory={handleRecordLookupHistory}
                onOpenWordModal={setModalTarget}
              />
            )}

            {tab === 'review' && (
              <ReviewView
                decks={decks}
                cards={cards}
                settings={settings}
                activeDeckId={reviewDeckId}
                onChangeDeck={setReviewDeckId}
                onUpdateSettings={handleUpdateSettings}
                onSaveCard={handleSaveCard}
                onOpenWordModal={setModalTarget}
              />
            )}

            {tab === 'settings' && (
              <SettingsView
                dictCount={dictCount}
                decks={decks}
                cards={cards}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onImportBackup={handleImportBackup}
                onSyncNow={async (overrideSettings) => {
                  const summary = await runCloudSync(false, overrideSettings);
                  if (!summary) {
                    throw new Error('请先填写个人同步口令');
                  }
                  return summary;
                }}
              />
            )}
          </div>
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="shrink-0 z-30 bg-white/95 backdrop-blur-md border-t border-stone-200 pb-safe">
        <div className="max-w-2xl mx-auto grid grid-cols-4 h-16">
          {(
            [
              { key: 'lookup', label: '查词', icon: BookOpen },
              { key: 'decks', label: '词库', icon: FolderKanban },
              {
                key: 'review',
                label: '复习',
                icon: GraduationCap,
                badge: dueCount,
              },
              { key: 'settings', label: '设置', icon: Settings },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`relative flex flex-col items-center justify-center gap-1 transition ${
                  active
                    ? 'text-[#C84B31] font-semibold'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {'badge' in item && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C84B31] text-white text-[10px] font-bold flex items-center justify-center">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[11px]">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Word Inspection / Secondary Editing / Save Modal */}
      <WordModal
        target={modalTarget}
        decks={decks}
        settings={settings}
        onClose={() => setModalTarget(null)}
        onSaveCard={handleSaveCardFromModal}
        onDeleteCard={handleDeleteCard}
        onCreateDeck={(name) => handleCreateDeck(name)}
      />
    </div>
  );
};

export default App;
