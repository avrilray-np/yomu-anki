import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Edit3, FolderPlus, Trash2, Volume2 } from 'lucide-react';
import type { Deck, VocabCard } from '../types';
import { speakJapanese } from '../lib/speech';
import type { WordModalTarget } from './WordModal';

interface DecksViewProps {
  decks: Deck[];
  cards: VocabCard[];
  defaultDeckId?: string;
  onCreateDeck: (name: string, description: string, color: string) => Promise<Deck>;
  onUpdateDeck: (deck: Deck) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
  onOpenWordModal: (target: WordModalTarget) => void;
}

const DECK_COLORS = [
  '#C84B31',
  '#2D6A4F',
  '#264653',
  '#8B5CF6',
  '#D97706',
  '#0284C7',
  '#BE185D',
];

export const DecksView: React.FC<DecksViewProps> = ({
  decks,
  cards,
  defaultDeckId,
  onCreateDeck,
  onUpdateDeck,
  onDeleteDeck,
  onOpenWordModal,
}) => {
  const [selectedDeckId, setSelectedDeckId] = useState<string | 'all'>(() => {
    if (defaultDeckId && decks.some((d) => d.id === defaultDeckId)) {
      return defaultDeckId;
    }
    return decks[0]?.id ?? 'all';
  });
  const [showForm, setShowForm] = useState(false);
  const [editingDeck, setEditingDeck] = useState<Deck | null>(null);
  const [formName, setFormName] = useState('');
  const [formColor, setFormColor] = useState(DECK_COLORS[0]);
  const [savingDeck, setSavingDeck] = useState(false);
  const sectionScrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    sectionScrollRef.current?.scrollTo(0, 0);
  }, [selectedDeckId]);

  useEffect(() => {
    if (
      selectedDeckId !== 'all' &&
      !decks.some((d) => d.id === selectedDeckId)
    ) {
      setSelectedDeckId(decks[0]?.id ?? 'all');
    }
  }, [decks, selectedDeckId]);

  const deckCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of decks) map.set(d.id, 0);
    for (const c of cards) {
      for (const id of c.deckIds) {
        if (map.has(id)) {
          map.set(id, (map.get(id) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [decks, cards]);

  const activeDeck =
    selectedDeckId === 'all'
      ? null
      : decks.find((d) => d.id === selectedDeckId) ?? null;

  const deckCards = useMemo(() => {
    return cards
      .filter((c) =>
        selectedDeckId === 'all' ? true : c.deckIds.includes(selectedDeckId)
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [cards, selectedDeckId]);

  const openCreateForm = () => {
    setEditingDeck(null);
    setFormName('');
    setFormColor(DECK_COLORS[decks.length % DECK_COLORS.length]);
    setShowForm(true);
  };

  const openEditForm = (deck: Deck) => {
    setEditingDeck(deck);
    setFormName(deck.name);
    setFormColor(deck.color);
    setShowForm(true);
  };

  const handleSaveDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = formName.trim();
    if (!trimmed || savingDeck) return;

    setSavingDeck(true);
    try {
      if (editingDeck) {
        await onUpdateDeck({
          ...editingDeck,
          name: trimmed,
          color: formColor,
          updatedAt: Date.now(),
        });
      } else {
        const created = await onCreateDeck(trimmed, '', formColor);
        setSelectedDeckId(created.id);
      }
      setShowForm(false);
    } finally {
      setSavingDeck(false);
    }
  };

  const handleDelete = async (deck: Deck) => {
    if (decks.length <= 1) {
      alert('至少需要保留一个主题词库');
      return;
    }
    const count = deckCounts.get(deck.id) ?? 0;
    const msg =
      count > 0
        ? `确定删除词库「${deck.name}」吗？仅属于该词库的 ${count} 个单词也会一并移除。`
        : `确定删除词库「${deck.name}」吗？`;
    if (!window.confirm(msg)) return;
    await onDeleteDeck(deck.id);
    if (editingDeck?.id === deck.id) {
      setEditingDeck(null);
      setShowForm(false);
    }
    if (selectedDeckId === deck.id) {
      const remaining = decks.find((d) => d.id !== deck.id);
      setSelectedDeckId(remaining?.id ?? 'all');
    }
  };

  return (
    <div className="flex-1 min-h-0 flex items-stretch sm:border-x sm:border-stone-200/70">
      {/* Left Slim Rail: edge-to-edge light warm surface, title only */}
      <aside className="w-14 sm:w-20 shrink-0 bg-[#F2EDE3] border-r border-stone-200/80 overflow-y-auto overscroll-y-contain divide-y divide-stone-200/60">
        <button
          type="button"
          onClick={() => {
            setSelectedDeckId('all');
            setShowForm(false);
          }}
          className={`sticky top-0 z-10 w-full px-1.5 py-3 text-[11px] sm:text-xs leading-tight text-center transition border-l-[3px] ${
            selectedDeckId === 'all'
              ? 'bg-[#FAF7F2] text-[#1F2421] font-bold border-l-[#C84B31]'
              : 'bg-[#F2EDE3] border-l-transparent text-stone-500 hover:text-stone-800 hover:bg-[#EAE3D6] font-medium'
          }`}
        >
          全部
          <br className="sm:hidden" />
          单词
        </button>

        {decks.map((deck) => {
          const active = selectedDeckId === deck.id;
          return (
            <button
              key={deck.id}
              type="button"
              onClick={() => {
                setSelectedDeckId(deck.id);
                setShowForm(false);
              }}
              className={`w-full px-1.5 py-3 text-[11px] sm:text-xs leading-tight text-center transition border-l-[3px] break-words ${
                active
                  ? 'bg-[#FAF7F2] text-[#1F2421] font-bold border-l-[#C84B31]'
                  : 'border-l-transparent text-stone-500 hover:text-stone-800 hover:bg-[#EAE3D6]/70 font-medium'
              }`}
            >
              <span className="line-clamp-2">{deck.name}</span>
            </button>
          );
        })}
      </aside>

      {/* Right Content Area */}
      <section
        ref={sectionScrollRef}
        className="flex-1 min-w-0 min-h-0 overflow-y-auto overscroll-y-contain px-3 sm:px-4 pt-3 pb-6 space-y-2.5"
      >
        {/* Minimal Deck Header */}
        <div className="flex items-center justify-between gap-2 px-0.5 min-h-[32px]">
          <div className="flex items-center gap-1.5 min-w-0">
            {activeDeck && (
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeDeck.color }}
              />
            )}
            <h2 className="text-sm font-bold text-[#1F2421] truncate">
              {activeDeck ? activeDeck.name : '全部单词'}
            </h2>
            <span className="text-xs text-stone-400 shrink-0">
              共 {deckCards.length} 词
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {activeDeck ? (
              <>
                <button
                  type="button"
                  onClick={() => openEditForm(activeDeck)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-white/80"
                  aria-label="编辑词库"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                {decks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDelete(activeDeck)}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50"
                    aria-label="删除词库"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 bg-white text-stone-700 text-xs font-medium hover:bg-stone-50 active:scale-95 transition"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#C84B31]" />
                <span>新建</span>
              </button>
            )}
          </div>
        </div>

        {/* Create / Edit Deck Form */}
        {showForm && (
          <form
            onSubmit={handleSaveDeck}
            className="rounded-2xl bg-white border border-stone-200 p-3.5 shadow-sm space-y-3"
          >
            <h3 className="text-xs font-bold text-[#1F2421]">
              {editingDeck ? '编辑词库' : '新建词库'}
            </h3>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="词库名称"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40"
            />
            <div className="flex items-center gap-2 flex-wrap">
              {DECK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setFormColor(c)}
                  className={`w-5 h-5 rounded-full transition ${
                    formColor === c
                      ? 'ring-2 ring-offset-2 ring-stone-700 scale-110'
                      : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-stone-600 hover:bg-stone-100"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingDeck}
                className="px-3.5 py-1.5 rounded-xl bg-[#C84B31] text-white text-xs font-semibold disabled:opacity-50"
              >
                {savingDeck ? '保存中...' : '保存'}
              </button>
            </div>
          </form>
        )}

        {/* Word Cards */}
        {deckCards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 py-8 px-4 text-center text-xs text-stone-400">
            暂无单词
          </div>
        ) : (
          <div className="space-y-2">
            {deckCards.map((card) => (
              <div
                key={card.id}
                onClick={() =>
                  onOpenWordModal({
                    existingCard: card,
                    initialEntry: {
                      word: card.word,
                      reading: card.reading,
                      pos: card.pos,
                      meaning: card.meaning,
                    },
                  })
                }
                className="rounded-2xl bg-white border border-stone-200/80 px-3.5 py-3 hover:border-stone-300 active:scale-[0.995] transition cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="text-[15px] font-bold font-jp text-[#1F2421]">
                        {card.word}
                      </span>
                      {card.reading && card.reading !== card.word && (
                        <span className="text-xs font-jp text-stone-500">
                          [{card.reading}]
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 text-[10px]">
                        {card.pos}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-stone-700 mt-1 leading-relaxed">
                      {card.meaning}
                    </p>
                    {card.notes && (
                      <p className="text-[11px] text-stone-500 mt-1.5 whitespace-pre-line line-clamp-2 bg-stone-50 rounded-lg px-2 py-1 border border-stone-100">
                        {card.notes}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      speakJapanese(card.word || card.reading);
                    }}
                    className="p-1.5 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100 shrink-0"
                    aria-label="朗读"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
