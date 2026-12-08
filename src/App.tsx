import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  FolderKanban,
  GraduationCap,
  RefreshCw,
  Settings,
} from 'lucide-react';
import type { AppSettings, Deck, VocabCard } from './types';
import {
  DEFAULT_SETTINGS,
  deleteCard,
  deleteDeck,
  ensureInitialData,
  replaceAllData,
  saveCard,
  saveDeck,
  saveSettings,
} from './lib/db';
import { offlineDict } from './lib/dictionary';
import { isDue } from './lib/srs';
import { syncWithSupabase } from './lib/supabaseSync';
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

  const reloadLocalData = useCallback(async () => {
    const data = await ensureInitialData();
    setDecks(data.decks);
    setCards(data.cards);
    setSettings(data.settings);
  }, []);

  useEffect(() => {
    reloadLocalData().then(() => setReady(true));

    offlineDict
      .ensureLoaded()
      .then(() => {
        setDictCount(offlineDict.getEntryCount());
        setDictReady(true);
      })
      .catch((err) => {
        console.error('Failed to load offline dictionary:', err);
      });
  }, [reloadLocalData]);

  const dueCount = useMemo(
    () => cards.filter((c) => isDue(c.srs)).length,
    [cards]
  );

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
  };

  const handleDeleteCard = async (cardId: string) => {
    await deleteCard(cardId);
    setCards((prev) => prev.filter((c) => c.id !== cardId));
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
    return deck;
  };

  const handleUpdateDeck = async (deck: Deck) => {
    await saveDeck(deck);
    setDecks((prev) => prev.map((d) => (d.id === deck.id ? deck : d)));
  };

  const handleDeleteDeck = async (deckId: string) => {
    await deleteDeck(deckId);
    await reloadLocalData();
  };

  const handleUpdateSettings = async (next: AppSettings) => {
    await saveSettings(next);
    setSettings(next);
  };

  const handleImportBackup = async (
    importedDecks: Deck[],
    importedCards: VocabCard[]
  ) => {
    await replaceAllData(importedDecks, importedCards);
    await reloadLocalData();
  };

  const handleQuickSync = async () => {
    if (!settings.supabaseUrl || !settings.supabaseAnonKey || quickSyncing) return;
    setQuickSyncing(true);
    try {
      const summary = await syncWithSupabase(settings);
      const next = { ...settings, lastSyncedAt: summary.syncedAt };
      await saveSettings(next);
      setSettings(next);
      await reloadLocalData();
    } catch (err) {
      alert(err instanceof Error ? err.message : '云同步失败');
    } finally {
      setQuickSyncing(false);
    }
  };

  const hasSupabase = Boolean(settings.supabaseUrl && settings.supabaseAnonKey);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] text-stone-500 text-sm">
        正在载入词库...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1F2421] flex flex-col">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF7F2]/90 backdrop-blur-md border-b border-stone-200/80 pt-safe">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#22333B] text-[#FAF7F2] flex items-center justify-center font-jp-serif font-bold text-base shadow-2xs">
              読
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight tracking-tight">
                読ム词
              </h1>
              <p className="text-[11px] text-stone-500 leading-none mt-0.5">
                已收录 {cards.length} 词 · 待复习 {dueCount}
              </p>
            </div>
          </div>

          {hasSupabase && (
            <button
              type="button"
              onClick={handleQuickSync}
              disabled={quickSyncing}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50 active:scale-95 transition"
              title="与 Supabase 同步"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-emerald-600 ${
                  quickSyncing ? 'animate-spin' : ''
                }`}
              />
              {quickSyncing ? '同步中' : '云同步'}
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 pt-4 pb-24">
        {tab === 'lookup' && (
          <LookupView
            dictReady={dictReady}
            dictCount={dictCount}
            cards={cards}
            decks={decks}
            settings={settings}
            onSelectDefaultDeck={(deckId) =>
              handleUpdateSettings({ ...settings, defaultDeckId: deckId })
            }
            onOpenWordModal={setModalTarget}
          />
        )}

        {tab === 'decks' && (
          <DecksView
            decks={decks}
            cards={cards}
            onCreateDeck={handleCreateDeck}
            onUpdateDeck={handleUpdateDeck}
            onDeleteDeck={handleDeleteDeck}
            onStartReview={(deckId) => {
              setReviewDeckId(deckId);
              setTab('review');
            }}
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
            onAfterSync={reloadLocalData}
          />
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-stone-200 pb-safe">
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
        onSaveCard={handleSaveCard}
        onDeleteCard={handleDeleteCard}
        onCreateDeck={(name) => handleCreateDeck(name)}
      />
    </div>
  );
};

export default App;
