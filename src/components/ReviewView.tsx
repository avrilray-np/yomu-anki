import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { AppSettings, Deck, ReviewRating, VocabCard } from '../types';
import { formatNextInterval, isDue, scheduleReview } from '../lib/srs';
import { speakJapanese } from '../lib/speech';
import type { WordModalTarget } from './WordModal';

interface ReviewViewProps {
  decks: Deck[];
  cards: VocabCard[];
  settings: AppSettings;
  activeDeckId: string | 'all';
  onChangeDeck: (deckId: string | 'all') => void;
  onUpdateSettings: (next: AppSettings) => void;
  onSaveCard: (card: VocabCard) => Promise<void>;
  onOpenWordModal: (target: WordModalTarget) => void;
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  decks,
  cards,
  settings,
  activeDeckId,
  onChangeDeck,
  onUpdateSettings,
  onSaveCard,
  onOpenWordModal,
}) => {
  const [practiceAllMode, setPracticeAllMode] = useState(false);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [speechError, setSpeechError] = useState('');
  const reviewSpeechEpochRef = useRef(0);

  const deckMap = useMemo(
    () => new Map(decks.map((d) => [d.id, d])),
    [decks]
  );

  const cardMap = useMemo(
    () => new Map(cards.map((c) => [c.id, c])),
    [cards]
  );

  const scopeCards = useMemo(() => {
    if (activeDeckId === 'all') return cards;
    return cards.filter((c) => c.deckIds.includes(activeDeckId));
  }, [cards, activeDeckId]);

  const dueCards = useMemo(() => {
    const now = Date.now();
    return scopeCards
      .filter((c) => isDue(c.srs, now))
      .sort((a, b) => a.srs.dueDate - b.srs.dueDate);
  }, [scopeCards]);

  // Rebuild queue when deck changes or practice mode toggles
  useEffect(() => {
    const source = practiceAllMode ? scopeCards : dueCards;
    setQueueIds(source.map((c) => c.id));
    setFlipped(false);
    setReviewedCount(0);
  }, [activeDeckId, practiceAllMode]);

  // Keep queueIds valid if cards are edited/deleted
  const activeQueue = useMemo(
    () => queueIds.filter((id) => cardMap.has(id)),
    [queueIds, cardMap]
  );

  // If queue was empty initially on load before cards arrived, sync once
  useEffect(() => {
    if (!practiceAllMode && queueIds.length === 0 && dueCards.length > 0 && reviewedCount === 0) {
      setQueueIds(dueCards.map((c) => c.id));
    }
  }, [dueCards.length]);

  const currentCard = activeQueue.length > 0 ? cardMap.get(activeQueue[0]) : undefined;

  useEffect(() => {
    reviewSpeechEpochRef.current += 1;
    setSpeechError('');
  }, [currentCard?.id, reviewedCount]);

  const handleRate = async (rating: ReviewRating) => {
    if (!currentCard) return;
    const now = Date.now();
    const nextSrs = scheduleReview(currentCard.srs, rating, now);
    await onSaveCard({
      ...currentCard,
      srs: nextSrs,
      updatedAt: now,
    });

    setFlipped(false);
    setReviewedCount((n) => n + 1);

    setQueueIds((prev) => {
      const rest = prev.slice(1);
      // If user forgot ("again"), re-insert a few cards later in the same session
      if (rating === 'again') {
        const insertAt = Math.min(3, rest.length);
        return [...rest.slice(0, insertAt), currentCard.id, ...rest.slice(insertAt)];
      }
      return rest;
    });
  };

  const resetDueQueue = () => {
    setPracticeAllMode(false);
    const now = Date.now();
    const freshDue = scopeCards
      .filter((c) => isDue(c.srs, now))
      .sort((a, b) => a.srs.dueDate - b.srs.dueDate);
    setQueueIds(freshDue.map((c) => c.id));
    setFlipped(false);
    setReviewedCount(0);
  };

  const startPracticeAll = () => {
    setPracticeAllMode(true);
    setQueueIds(scopeCards.map((c) => c.id));
    setFlipped(false);
    setReviewedCount(0);
  };

  const cardDeckNames = currentCard
    ? currentCard.deckIds
        .map((id) => deckMap.get(id))
        .filter((d): d is Deck => Boolean(d))
    : [];

  return (
    <div className="space-y-4">
      {/* Top Bar: Deck Selector & Furigana Toggle */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <select
            value={activeDeckId}
            onChange={(e) => {
              setPracticeAllMode(false);
              onChangeDeck(e.target.value);
            }}
            className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#1F2421] focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
          >
            <option value="all">全部词库（待复习 {cards.filter((c) => isDue(c.srs)).length}）</option>
            {decks.map((d) => {
              const count = cards.filter(
                (c) => c.deckIds.includes(d.id) && isDue(c.srs)
              ).length;
              return (
                <option key={d.id} value={d.id}>
                  {d.name}（待复习 {count}）
                </option>
              );
            })}
          </select>
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateSettings({
              ...settings,
              showFuriganaInReview: !settings.showFuriganaInReview,
            })
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          {settings.showFuriganaInReview ? (
            <>
              <Eye className="w-3.5 h-3.5 text-[#C84B31]" />
              正面显示假名
            </>
          ) : (
            <>
              <EyeOff className="w-3.5 h-3.5 text-stone-400" />
              正面隐藏假名
            </>
          )}
        </button>
      </div>

      {/* Empty / Completed State */}
      {!currentCard ? (
        <div className="rounded-3xl bg-white border border-stone-200/90 p-8 text-center shadow-2xs space-y-4">
          {scopeCards.length === 0 ? (
            <>
              <Sparkles className="w-9 h-9 text-amber-500 mx-auto" />
              <h3 className="text-sm font-bold text-[#1F2421]">暂无单词</h3>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h3 className="text-base font-bold text-[#1F2421]">
                {reviewedCount > 0
                  ? `已完成 ${reviewedCount} 张`
                  : '暂无待复习卡片'}
              </h3>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={startPracticeAll}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#22333B] text-white text-xs font-semibold active:scale-95 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  提前加练全部 ({scopeCards.length} 词)
                </button>
                {practiceAllMode && dueCards.length > 0 && (
                  <button
                    type="button"
                    onClick={resetDueQueue}
                    className="px-4 py-2.5 rounded-2xl border border-stone-300 text-xs font-medium text-stone-700"
                  >
                    回到待复习队列
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Progress bar */}
          <div className="flex items-center justify-between text-xs text-stone-500 px-1">
            <span>
              {practiceAllMode ? '自由加练模式' : '今日间隔复习'}
            </span>
            <span>
              剩余 <strong className="text-[#1F2421]">{activeQueue.length}</strong> 张
              {reviewedCount > 0 && ` · 已完成 ${reviewedCount}`}
            </span>
          </div>

          {/* Flashcard */}
          <div
            onClick={() => {
              if (!flipped) setFlipped(true);
            }}
            className="rounded-3xl bg-white border border-stone-200/90 shadow-sm p-6 min-h-[320px] flex flex-col justify-between transition select-none cursor-pointer"
          >
            {/* Card top metadata */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {cardDeckNames.map((d) => (
                  <span
                    key={d.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 text-[11px]"
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: d.color }}
                    />
                    {d.name}
                  </span>
                ))}
                <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-500 text-[11px]">
                  {currentCard.pos}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenWordModal({
                    existingCard: currentCard,
                    initialEntry: {
                      word: currentCard.word,
                      reading: currentCard.reading,
                      pos: currentCard.pos,
                      meaning: currentCard.meaning,
                    },
                  });
                }}
                className="p-2 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-100"
                title="编辑该卡片"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            </div>

            {/* Card Center */}
            <div className="my-auto py-6 text-center space-y-3">
              {(settings.showFuriganaInReview || flipped) &&
                currentCard.reading &&
                currentCard.reading !== currentCard.word && (
                  <p className="text-sm font-jp text-stone-500">
                    {currentCard.reading}
                  </p>
                )}

              <h2 className="text-4xl font-bold font-jp-serif text-[#1F2421] tracking-wide">
                {currentCard.word}
              </h2>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSpeechError('');
                    const epoch = reviewSpeechEpochRef.current;
                    speakJapanese(currentCard.reading || currentCard.word, {
                      onError: (msg) => {
                        if (reviewSpeechEpochRef.current === epoch) {
                          setSpeechError(msg);
                        }
                      },
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-stone-100 hover:bg-stone-200/80 text-stone-700 text-xs font-medium active:scale-95 transition"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  发音朗读
                </button>
                {speechError && (
                  <p className="text-[11px] text-amber-700 mt-1.5">{speechError}</p>
                )}
              </div>

              {flipped && (
                <div className="pt-5 mt-4 border-t border-stone-100 text-left space-y-3">
                  <div>
                    <span className="text-[11px] font-medium text-stone-400">
                      中文释义
                    </span>
                    <p className="text-base font-medium text-[#1F2421] mt-0.5 leading-relaxed whitespace-pre-line">
                      {currentCard.meaning}
                    </p>
                  </div>

                  {currentCard.notes && (
                    <div className="rounded-2xl bg-[#FAF7F2] border border-stone-200/80 p-3">
                      <span className="text-[11px] font-medium text-stone-400">
                        个人备注
                      </span>
                      <p className="text-xs text-stone-700 mt-1 leading-relaxed whitespace-pre-line font-jp">
                        {currentCard.notes}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          {!flipped ? (
            <button
              type="button"
              onClick={() => setFlipped(true)}
              className="w-full py-3.5 rounded-2xl bg-[#22333B] hover:bg-[#1b2930] text-white font-semibold text-sm shadow-sm active:scale-[0.99] transition"
            >
              显示释义与备注
            </button>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  {
                    rating: 'again' as ReviewRating,
                    label: '忘记',
                    cls: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100',
                  },
                  {
                    rating: 'hard' as ReviewRating,
                    label: '模糊',
                    cls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
                  },
                  {
                    rating: 'good' as ReviewRating,
                    label: '认识',
                    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
                  },
                  {
                    rating: 'easy' as ReviewRating,
                    label: '简单',
                    cls: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100',
                  },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.rating}
                  type="button"
                  onClick={() => handleRate(btn.rating)}
                  className={`py-2.5 px-2 rounded-2xl border flex flex-col items-center gap-0.5 active:scale-95 transition ${btn.cls}`}
                >
                  <span className="text-sm font-bold">{btn.label}</span>
                  <span className="text-[10px] opacity-80">
                    {formatNextInterval(currentCard.srs, btn.rating)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
