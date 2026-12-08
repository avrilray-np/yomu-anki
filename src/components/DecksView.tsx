import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  Edit3,
  FolderPlus,
  Layers,
  Play,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { Deck, VocabCard } from '../types';
import { isDue } from '../lib/srs';
import { speakJapanese } from '../lib/speech';
import type { WordModalTarget } from './WordModal';

interface DecksViewProps {
  decks: Deck[];
  cards: VocabCard[];
  onCreateDeck: (name: string, description: string, color: string) => Promise<Deck>;
  onUpdateDeck: (deck: Deck) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
  onStartReview: (deckId: string | 'all') => void;
  onOpenWordModal: (target: WordModalTarget) => void;
}

const DECK_COLORS = [
  '#C84B31', // 朱红
  '#2D6A4F', // 森林绿
  '#264653', // 墨蓝
  '#8B5CF6', // 紫藤
  '#D97706', // 琥珀
  '#0284C7', // 晴空
  '#BE185D', // 梅红
];

export const DecksView: React.FC<DecksViewProps> = ({
  decks,
  cards,
  onCreateDeck,
  onUpdateDeck,
  onDeleteDeck,
  onStartReview,
  onOpenWordModal,
}) => {
  const [selectedDeckId, setSelectedDeckId] = useState<string | 'all' | null>(null);
  const [filterText, setFilterText] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingDeck, setEditingDeck] = useState<Deck | null>(null);
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formColor, setFormColor] = useState(DECK_COLORS[0]);

  const now = Date.now();

  const deckStats = useMemo(() => {
    const map = new Map<string, { total: number; due: number }>();
    for (const d of decks) map.set(d.id, { total: 0, due: 0 });
    for (const c of cards) {
      const due = isDue(c.srs, now);
      for (const id of c.deckIds) {
        const s = map.get(id);
        if (s) {
          s.total += 1;
          if (due) s.due += 1;
        }
      }
    }
    return map;
  }, [decks, cards, now]);

  const totalDue = useMemo(
    () => cards.filter((c) => isDue(c.srs, now)).length,
    [cards, now]
  );

  const openCreateForm = () => {
    setEditingDeck(null);
    setFormName('');
    setFormDesc('');
    setFormColor(DECK_COLORS[decks.length % DECK_COLORS.length]);
    setShowForm(true);
  };

  const openEditForm = (deck: Deck, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingDeck(deck);
    setFormName(deck.name);
    setFormDesc(deck.description ?? '');
    setFormColor(deck.color);
    setShowForm(true);
  };

  const handleSaveDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = formName.trim();
    if (!trimmed) return;

    if (editingDeck) {
      await onUpdateDeck({
        ...editingDeck,
        name: trimmed,
        description: formDesc.trim(),
        color: formColor,
        updatedAt: Date.now(),
      });
    } else {
      await onCreateDeck(trimmed, formDesc.trim(), formColor);
    }
    setShowForm(false);
  };

  const handleDelete = async (deck: Deck, e: React.MouseEvent) => {
    e.stopPropagation();
    if (decks.length <= 1) {
      alert('至少需要保留一个主题词库');
      return;
    }
    const count = deckStats.get(deck.id)?.total ?? 0;
    const msg =
      count > 0
        ? `确定删除词库「${deck.name}」吗？仅属于该词库的 ${count} 个单词也会一并移除（同时存在于其他词库的单词会保留）。`
        : `确定删除空词库「${deck.name}」吗？`;
    if (!window.confirm(msg)) return;
    await onDeleteDeck(deck.id);
    if (selectedDeckId === deck.id) setSelectedDeckId(null);
  };

  // Detail View for a chosen deck or all cards
  if (selectedDeckId !== null) {
    const activeDeck =
      selectedDeckId === 'all'
        ? null
        : decks.find((d) => d.id === selectedDeckId);

    const deckCards = cards
      .filter((c) =>
        selectedDeckId === 'all' ? true : c.deckIds.includes(selectedDeckId)
      )
      .filter((c) => {
        const q = filterText.trim().toLowerCase();
        if (!q) return true;
        return (
          c.word.toLowerCase().includes(q) ||
          c.reading.toLowerCase().includes(q) ||
          c.meaning.toLowerCase().includes(q) ||
          c.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedDeckId(null);
              setFilterText('');
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-[#1F2421]"
          >
            <ArrowLeft className="w-4 h-4" />
            返回词库列表
          </button>

          <button
            type="button"
            onClick={() => onStartReview(selectedDeckId)}
            disabled={deckCards.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#C84B31] text-white text-xs font-semibold shadow-xs active:scale-95 transition disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5" />
            复习本组
          </button>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="flex items-center gap-2">
            {activeDeck && (
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: activeDeck.color }}
              />
            )}
            <h2 className="text-lg font-bold text-[#1F2421]">
              {activeDeck ? activeDeck.name : '全部已收录单词'}
            </h2>
            <span className="text-xs text-stone-500 ml-auto">
              共 {deckCards.length} 词
            </span>
          </div>
          {activeDeck?.description && (
            <p className="text-xs text-stone-500 mt-1">{activeDeck.description}</p>
          )}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="在当前词库内筛选单词、释义或备注..."
            className="w-full rounded-2xl border border-stone-300 bg-white pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
          />
        </div>

        {deckCards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-xs text-stone-500">
            还没有符合条件的单词，去「查词」页收录小说生词吧。
          </div>
        ) : (
          <div className="space-y-2.5">
            {deckCards.map((card) => {
              const due = isDue(card.srs, now);
              return (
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
                  className="rounded-2xl bg-white border border-stone-200/90 p-3.5 hover:border-stone-300 active:scale-[0.995] transition cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-base font-bold font-jp text-[#1F2421]">
                          {card.word}
                        </span>
                        {card.reading && card.reading !== card.word && (
                          <span className="text-xs font-jp text-stone-500">
                            [{card.reading}]
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 text-[11px]">
                          {card.pos}
                        </span>
                        {due && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-medium">
                            待复习
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-stone-700 mt-1">{card.meaning}</p>
                      {card.notes && (
                        <p className="text-xs text-stone-500 mt-1 whitespace-pre-line line-clamp-2 bg-stone-50 rounded-lg px-2.5 py-1.5 border border-stone-100">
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
                      className="p-2 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100 shrink-0"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-[#1F2421]">主题词库</h2>
          <p className="text-xs text-stone-500">
            按小说题材或书名分类整理生词
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-[#22333B] text-white text-xs font-semibold shadow-xs active:scale-95 transition"
        >
          <FolderPlus className="w-4 h-4" />
          新建词库
        </button>
      </div>

      {/* Create / Edit Deck Form */}
      {showForm && (
        <form
          onSubmit={handleSaveDeck}
          className="rounded-2xl bg-white border border-stone-200 p-4 shadow-sm space-y-3"
        >
          <h3 className="text-sm font-bold text-[#1F2421]">
            {editingDeck ? '编辑词库' : '新建主题词库'}
          </h3>
          <div>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="词库名称（如：东野圭吾推理、日常对话、奇幻魔法）"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40"
            />
          </div>
          <div>
            <input
              type="text"
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="简短描述（可选）"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-stone-500">标签色：</span>
            {DECK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFormColor(c)}
                className={`w-6 h-6 rounded-full transition ${
                  formColor === c ? 'ring-2 ring-offset-2 ring-stone-700 scale-110' : ''
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-stone-600 hover:bg-stone-100"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl bg-[#C84B31] text-white text-xs font-semibold"
            >
              保存
            </button>
          </div>
        </form>
      )}

      {/* Global All-Words Summary Card */}
      <div
        onClick={() => setSelectedDeckId('all')}
        className="rounded-2xl bg-gradient-to-br from-[#22333B] to-[#324a54] text-white p-4 shadow-sm flex items-center justify-between cursor-pointer active:scale-[0.99] transition"
      >
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-white/15">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm">全部已收录单词（全局）</h3>
            <p className="text-xs text-stone-300 mt-0.5">
              共 {cards.length} 词 · 待复习 {totalDue} 词
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onStartReview('all');
          }}
          disabled={cards.length === 0}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#C84B31] text-white text-xs font-semibold disabled:opacity-40"
        >
          <Play className="w-3.5 h-3.5" />
          复习全部
        </button>
      </div>

      {/* Individual Theme Decks */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {decks.map((deck) => {
          const stats = deckStats.get(deck.id) ?? { total: 0, due: 0 };
          return (
            <div
              key={deck.id}
              onClick={() => setSelectedDeckId(deck.id)}
              className="rounded-2xl bg-white border border-stone-200/90 p-4 shadow-2xs hover:border-stone-300 active:scale-[0.99] transition cursor-pointer flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: deck.color }}
                    />
                    <h3 className="font-bold text-sm text-[#1F2421] truncate">
                      {deck.name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => openEditForm(deck, e)}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100"
                      title="编辑词库"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {decks.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => handleDelete(deck, e)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50"
                        title="删除词库"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {deck.description && (
                  <p className="text-xs text-stone-500 mt-1 line-clamp-2">
                    {deck.description}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-stone-600 font-medium">
                    <BookMarked className="w-3.5 h-3.5 text-stone-400" />
                    {stats.total} 词
                  </span>
                  {stats.due > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-medium text-[11px]">
                      待复习 {stats.due}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartReview(deck.id);
                  }}
                  disabled={stats.total === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-stone-100 hover:bg-[#C84B31] hover:text-white text-stone-700 text-xs font-semibold transition disabled:opacity-40"
                >
                  <Play className="w-3 h-3" />
                  复习
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
