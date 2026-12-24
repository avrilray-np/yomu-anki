import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  FileText,
  Plus,
  Search,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  Deck,
  DictEntry,
  LookupHistoryItem,
  VocabCard,
} from '../types';
import { offlineDict, type LookupMatch } from '../lib/dictionary';
import {
  analyzeNovelPassageWithAI,
  type NovelAnalysisResult,
} from '../lib/aiLookup';
import {
  tokenizeNovelText,
  katakanaToHiragana,
  isKanji,
} from '../lib/japanese';
import { speakJapanese } from '../lib/speech';
import type { WordModalTarget } from './WordModal';

interface LookupViewProps {
  dictReady: boolean;
  cards: VocabCard[];
  decks: Deck[];
  settings: AppSettings;
  query: string;
  onQueryChange: (next: string) => void;
  lookupHistory: LookupHistoryItem[];
  onRecordHistory: (
    item: Omit<LookupHistoryItem, 'key' | 'queriedAt'> & { queriedAt?: number }
  ) => void;
  onOpenWordModal: (target: WordModalTarget) => void;
}

export const LookupView: React.FC<LookupViewProps> = ({
  dictReady,
  cards,
  decks,
  settings,
  query,
  onQueryChange,
  lookupHistory,
  onRecordHistory,
  onOpenWordModal,
}) => {
  const [mode, setMode] = useState<'word' | 'novel'>('word');
  const [novelText, setNovelText] = useState('');
  const [showParticles, setShowParticles] = useState(true);
  const [novelAnalysis, setNovelAnalysis] = useState<NovelAnalysisResult | null>(
    null
  );
  const [novelAiLoading, setNovelAiLoading] = useState(false);
  const [novelAiError, setNovelAiError] = useState('');
  const novelAiReqIdRef = useRef(0);

  const deckMap = useMemo(
    () => new Map(decks.map((d) => [d.id, d])),
    [decks]
  );

  // Global lookup index: separate exact word/reading maps so homophone kanji (e.g. 橋 vs 箸) don't collide
  const savedCardIndex = useMemo(() => {
    const byWord = new Map<string, VocabCard>();
    const byWordAndReading = new Map<string, VocabCard>();
    const byReading = new Map<string, VocabCard>();
    for (const c of cards) {
      if (c.word && !byWord.has(c.word)) byWord.set(c.word, c);
      const hira = katakanaToHiragana(c.reading);
      if (c.word && hira) {
        const wrKey = `${c.word}\t${hira}`;
        if (!byWordAndReading.has(wrKey)) byWordAndReading.set(wrKey, c);
      }
      if (hira && !byReading.has(hira)) byReading.set(hira, c);
    }
    return { byWord, byWordAndReading, byReading };
  }, [cards]);

  const findSavedCard = (word: string, reading?: string): VocabCard | undefined => {
    const hira = reading ? katakanaToHiragana(reading) : '';
    if (word && hira) {
      const exact = savedCardIndex.byWordAndReading.get(`${word}\t${hira}`);
      if (exact) return exact;
    }
    const wordHit = savedCardIndex.byWord.get(word);
    if (wordHit) return wordHit;

    // Only fall back to reading lookup if the target word has no kanji (kana-only word)
    const hasAnyKanji = [...word].some(isKanji);
    if (!hasAnyKanji && hira) {
      return savedCardIndex.byReading.get(hira);
    }
    return undefined;
  };

  // Word search results (offline dict + user custom saved cards)
  const searchResults = useMemo((): Array<{
    entry: DictEntry;
    reasons: string[];
    savedCard?: VocabCard;
  }> => {
    const q = query.trim();
    if (!q || !dictReady) return [];

    const dictMatches: LookupMatch[] = offlineDict.search(q, 35);
    const items: Array<{
      entry: DictEntry;
      reasons: string[];
      savedCard?: VocabCard;
    }> = [];
    const seenKeys = new Set<string>();

    // Also include matching custom user cards first if exact/prefix match
    for (const card of cards) {
      if (
        card.word.includes(q) ||
        card.reading.includes(q) ||
        card.meaning.includes(q)
      ) {
        const key = `${card.word}\t${card.reading}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          items.push({
            entry: {
              word: card.word,
              reading: card.reading,
              pos: card.pos,
              meaning: card.meaning,
            },
            reasons: [],
            savedCard: card,
          });
        }
      }
    }

    for (const m of dictMatches) {
      const key = `${m.entry.word}\t${m.entry.reading}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      items.push({
        entry: m.entry,
        reasons: m.reasons,
        savedCard: findSavedCard(m.entry.word, m.entry.reading),
      });
    }

    return items.slice(0, 40);
  }, [query, dictReady, cards, savedCardIndex]);

  // Tokenized novel text
  const novelTokens = useMemo(() => {
    if (!novelText.trim() || !dictReady) return [];
    return tokenizeNovelText(novelText, (q) => offlineDict.lookupExact(q));
  }, [novelText, dictReady]);

  const novelStats = useMemo(() => {
    const uniqueWords = new Set<string>();
    let savedCount = 0;
    let unsavedCount = 0;
    for (const t of novelTokens) {
      if (!t.isWord) continue;
      if (uniqueWords.has(t.lemma)) continue;
      uniqueWords.add(t.lemma);
      if (findSavedCard(t.lemma, t.reading)) {
        savedCount++;
      } else {
        unsavedCount++;
      }
    }
    return { savedCount, unsavedCount };
  }, [novelTokens, savedCardIndex]);

  const extractSentence = (tokenIdx: number): string => {
    const isBreak = (s: string) => /[。！？\n]/.test(s);
    let start = tokenIdx;
    while (start > 0 && !isBreak(novelTokens[start - 1].surface)) {
      start--;
    }
    let end = tokenIdx;
    while (end < novelTokens.length - 1 && !isBreak(novelTokens[end].surface)) {
      end++;
    }
    return novelTokens
      .slice(start, end + 1)
      .map((t) => t.surface)
      .join('')
      .trim();
  };

  const openCustomWord = (text: string, contextSentence?: string) => {
    const existing = findSavedCard(text);
    onOpenWordModal({
      existingCard: existing,
      initialEntry: {
        word: text,
        reading: '',
        pos: '词汇',
        meaning: '',
      },
      surface: text,
      contextSentence,
      recordInHistory: true,
      autoAiLookup: !existing && Boolean(settings.aiApiKey.trim()),
    });
  };

  const resetNovelAiState = () => {
    novelAiReqIdRef.current += 1;
    setNovelAiLoading(false);
    setNovelAnalysis(null);
    setNovelAiError('');
  };

  const handleAnalyzeNovelPassage = async () => {
    const text = novelText.trim();
    if (!text) return;
    const reqId = ++novelAiReqIdRef.current;
    setNovelAiLoading(true);
    setNovelAiError('');
    try {
      const result = await analyzeNovelPassageWithAI(text, settings);
      if (novelAiReqIdRef.current !== reqId) return;
      setNovelAnalysis(result);
    } catch (err) {
      if (novelAiReqIdRef.current !== reqId) return;
      setNovelAiError(err instanceof Error ? err.message : 'AI 整句解析失败');
    } finally {
      if (novelAiReqIdRef.current === reqId) {
        setNovelAiLoading(false);
      }
    }
  };

  const renderWordCard = (
    item: {
      entry: DictEntry;
      surface?: string;
      reasons?: string[];
      savedCard?: VocabCard;
    },
    key: string,
    recordOnOpen: boolean
  ) => {
    const isSaved = Boolean(item.savedCard);
    const deckNames = (item.savedCard?.deckIds ?? [])
      .map((id) => deckMap.get(id)?.name)
      .filter(Boolean);
    const reasons = item.reasons ?? [];
    const surfaceHint =
      item.surface && item.surface !== item.entry.word ? item.surface : undefined;

    const handleOpen = (promoteHistory: boolean) => {
      if (promoteHistory) {
        onRecordHistory({
          word: item.entry.word,
          reading: item.entry.reading,
          pos: item.entry.pos,
          meaning: item.savedCard ? item.savedCard.meaning : item.entry.meaning,
          originWord: item.savedCard?.originWord ?? item.entry.originWord,
          originLang: item.savedCard?.originLang ?? item.entry.originLang,
          surface: surfaceHint,
          reasons: reasons.length > 0 ? reasons : undefined,
        });
      }
      onOpenWordModal({
        existingCard: item.savedCard,
        initialEntry: item.entry,
        surface: item.surface,
        reasons: reasons.length > 0 ? reasons : undefined,
        recordInHistory: true,
      });
    };

    return (
      <div
        key={key}
        onClick={() => handleOpen(recordOnOpen)}
        className="rounded-2xl bg-white border border-stone-200/90 p-4 shadow-2xs hover:border-stone-300 active:scale-[0.995] transition cursor-pointer"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-lg font-bold font-jp text-[#1F2421]">
                {item.entry.word}
              </span>
              {item.entry.reading && item.entry.reading !== item.entry.word && (
                <span className="text-xs font-jp text-stone-500">
                  [{item.entry.reading}]
                </span>
              )}
              <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 text-[11px] font-medium">
                {item.entry.pos}
              </span>
              {surfaceHint && (
                <span className="text-[11px] text-indigo-600 font-medium">
                  ← {surfaceHint}
                  {reasons.length > 0 ? `（${reasons.join('+')}）` : ''}
                </span>
              )}
            </div>
            <p className="text-sm text-stone-700 mt-1.5 leading-relaxed">
              {item.savedCard ? item.savedCard.meaning : item.entry.meaning}
            </p>
            {item.savedCard?.notes && (
              <p className="text-xs text-stone-500 mt-1 line-clamp-1">
                备注：{item.savedCard.notes}
              </p>
            )}
          </div>

          <div className="flex flex-col items-end gap-2 shrink-0">
            {isSaved ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" />
                已收录
              </span>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpen(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#C84B31] text-white hover:bg-[#b5422a] active:scale-95 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                收录
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                speakJapanese(item.entry.word || item.entry.reading);
              }}
              className="p-1.5 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100"
              title="朗读"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isSaved && deckNames.length > 0 && (
          <div className="flex items-center gap-1.5 mt-2 pt-2 border-t border-stone-100 flex-wrap">
            <span className="text-[11px] text-stone-400">词库：</span>
            {deckNames.map((name) => (
              <span
                key={name}
                className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 text-[11px]"
              >
                {name}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Mode Switcher */}
      <div className="inline-flex p-1 rounded-2xl bg-stone-200/75">
        <button
          type="button"
          onClick={() => setMode('word')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
            mode === 'word'
              ? 'bg-white text-[#1F2421] shadow-sm'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          单词查词
        </button>
        <button
          type="button"
          onClick={() => setMode('novel')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
            mode === 'novel'
              ? 'bg-white text-[#1F2421] shadow-sm'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          粘贴小说原文
        </button>
      </div>

      {!dictReady && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-800">
          正在加载离线词库...
        </div>
      )}

      {/* WORD LOOKUP MODE */}
      {mode === 'word' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="输入日语单词或中文..."
              className="w-full rounded-2xl border border-stone-300 bg-white pl-10 pr-10 py-3 text-sm font-jp shadow-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40 focus:border-[#C84B31]"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-stone-400 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {!query.trim() ? (
            lookupHistory.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 py-8 px-4 text-center space-y-2">
                <BookOpen className="w-7 h-7 text-[#C84B31]/70 mx-auto" />
                <p className="text-xs text-stone-500">暂无查询记录</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="px-1 text-xs font-medium text-stone-500">
                  最近查询记录
                </div>
                {lookupHistory.map((h) => {
                  const savedCard = findSavedCard(h.word, h.reading);
                  return renderWordCard(
                    {
                      entry: {
                        word: savedCard?.word ?? h.word,
                        reading: savedCard?.reading ?? h.reading,
                        pos: savedCard?.pos ?? h.pos,
                        meaning: savedCard?.meaning ?? h.meaning,
                        originWord: savedCard?.originWord ?? h.originWord,
                        originLang: savedCard?.originLang ?? h.originLang,
                      },
                      surface: h.surface,
                      reasons: h.reasons,
                      savedCard,
                    },
                    `history-${h.key}`,
                    false
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-2.5">
              {/* Top AI / manual entry action */}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => openCustomWord(query.trim())}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#22333B] text-white text-xs font-medium active:scale-95 transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  AI 解析 / 手动收录
                </button>
              </div>

              {searchResults.map((item, idx) =>
                renderWordCard(
                  {
                    entry: item.entry,
                    surface: query.trim(),
                    reasons: item.reasons,
                    savedCard: item.savedCard,
                  },
                  `${item.entry.word}-${item.entry.reading}-${idx}`,
                  true
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* NOVEL PARAGRAPH MODE */}
      {mode === 'novel' && (
        <div className="space-y-3">
          <div className="relative">
            <textarea
              rows={4}
              value={novelText}
              onChange={(e) => {
                resetNovelAiState();
                setNovelText(e.target.value);
              }}
              placeholder="在这里粘贴正在读的日语小说片段..."
              className="w-full rounded-2xl border border-stone-300 bg-white p-3.5 pr-10 text-sm font-jp leading-relaxed shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30 focus:border-[#C84B31]"
            />
            {novelText && (
              <button
                type="button"
                onClick={() => {
                  resetNovelAiState();
                  setNovelText('');
                }}
                className="absolute right-2.5 top-2.5 p-1 rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-600"
                aria-label="清空小说原文"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleAnalyzeNovelPassage}
              disabled={!novelText.trim() || novelAiLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-2xs active:scale-95 transition disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {novelAiLoading ? 'AI 解析中...' : 'AI 解析整句'}
            </button>
          </div>

          {novelAiError && (
            <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 [overflow-wrap:anywhere]">
              {novelAiError}
            </div>
          )}

          {novelAnalysis && (
            <div className="rounded-2xl bg-white border border-indigo-200/80 p-4 shadow-2xs space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-700">
                <Sparkles className="w-3.5 h-3.5" />
                AI 整句解析
              </div>

              <div>
                <span className="text-[11px] font-medium text-stone-400">
                  中文翻译
                </span>
                <p className="text-sm sm:text-[15px] font-medium text-[#1F2421] mt-1 leading-relaxed whitespace-pre-line">
                  {novelAnalysis.translation}
                </p>
              </div>

              {novelAnalysis.breakdown.length > 0 && (
                <div className="pt-2 border-t border-stone-100 space-y-2">
                  <span className="text-[11px] font-medium text-stone-400">
                    重点词汇与语法拆解
                  </span>
                  <div className="space-y-1.5">
                    {novelAnalysis.breakdown.map((item, idx) => (
                      <div
                        key={`${item.term}-${idx}`}
                        className="rounded-xl bg-[#FAF7F2] border border-stone-200/70 px-3 py-2 text-xs leading-relaxed"
                      >
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className="font-bold font-jp text-[#1F2421]">
                            {item.term}
                          </span>
                          {item.reading && item.reading !== item.term && (
                            <span className="font-jp text-stone-500">
                              [{item.reading}]
                            </span>
                          )}
                        </div>
                        <p className="text-stone-700 mt-0.5">
                          {item.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {novelAnalysis.nuance && (
                <div className="pt-2 border-t border-stone-100">
                  <span className="text-[11px] font-medium text-stone-400">
                    语境提示
                  </span>
                  <p className="text-xs text-stone-600 mt-0.5 leading-relaxed">
                    {novelAnalysis.nuance}
                  </p>
                </div>
              )}
            </div>
          )}

          {novelTokens.length > 0 && (
            <div className="rounded-2xl bg-white border border-stone-200/90 p-4 shadow-2xs space-y-3">
              {/* Legend & stats */}
              <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-stone-100 text-xs">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-200 border border-emerald-400" />
                    已收录 ({novelStats.savedCount})
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-800 font-medium">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-400 border-dashed" />
                    未收录 ({novelStats.unsavedCount})
                  </span>
                </div>
                <label className="inline-flex items-center gap-1.5 text-stone-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showParticles}
                    onChange={(e) => setShowParticles(e.target.checked)}
                    className="rounded accent-[#C84B31]"
                  />
                  高亮助词
                </label>
              </div>

              {/* Tokenized interactive novel passage */}
              <div className="font-jp text-[17px] leading-[2.15] tracking-wide break-words">
                {novelTokens.map((tok, idx) => {
                  if (!tok.isWord) {
                    if (tok.isParticleOrAux && showParticles) {
                      return (
                        <span
                          key={idx}
                          className="text-stone-400 mx-[1px]"
                        >
                          {tok.surface}
                        </span>
                      );
                    }
                    return <span key={idx}>{tok.surface}</span>;
                  }

                  const saved = findSavedCard(tok.lemma, tok.reading);
                  const sentence = extractSentence(idx);

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (saved) {
                          onOpenWordModal({
                            existingCard: saved,
                            initialEntry: {
                              word: saved.word,
                              reading: saved.reading,
                              pos: saved.pos,
                              meaning: saved.meaning,
                              originWord: saved.originWord,
                              originLang: saved.originLang,
                            },
                            surface: tok.surface,
                            reasons: tok.deinflectionChain,
                            contextSentence: sentence,
                            recordInHistory: true,
                          });
                        } else {
                          onOpenWordModal({
                            initialEntry: {
                              word: tok.lemma,
                              reading: tok.reading ?? '',
                              pos: tok.pos ?? '词汇',
                              meaning: tok.meaning ?? '',
                              originWord: tok.originWord,
                              originLang: tok.originLang,
                            },
                            surface: tok.surface,
                            reasons: tok.deinflectionChain,
                            contextSentence: sentence,
                            recordInHistory: true,
                          });
                        }
                      }}
                      className={`inline-block rounded-lg px-1 mx-[1px] transition active:scale-95 ${
                        saved
                          ? 'bg-emerald-50 text-emerald-900 border-b-2 border-emerald-400 hover:bg-emerald-100'
                          : 'bg-amber-50/90 text-[#1F2421] border-b-2 border-dashed border-amber-400 hover:bg-amber-100'
                      }`}
                    >
                      {tok.surface}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
