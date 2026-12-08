import React, { useMemo, useState } from 'react';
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
import type { AppSettings, Deck, DictEntry, VocabCard } from '../types';
import { offlineDict, type LookupMatch } from '../lib/dictionary';
import { tokenizeNovelText, katakanaToHiragana } from '../lib/japanese';
import { speakJapanese } from '../lib/speech';
import type { WordModalTarget } from './WordModal';

interface LookupViewProps {
  dictReady: boolean;
  dictCount: number;
  cards: VocabCard[];
  decks: Deck[];
  settings: AppSettings;
  onSelectDefaultDeck: (deckId: string) => void;
  onOpenWordModal: (target: WordModalTarget) => void;
}

const SAMPLE_NOVEL_TEXT = `雨の夜、古い洋館の廊下を静かに歩いていた彼女は、ふと奇妙な足音を聞いた。振り向くと、誰もいないはずの階段の奥に、淡い光が揺らめいていた。`;

export const LookupView: React.FC<LookupViewProps> = ({
  dictReady,
  dictCount,
  cards,
  decks,
  settings,
  onSelectDefaultDeck,
  onOpenWordModal,
}) => {
  const [mode, setMode] = useState<'word' | 'novel'>('word');
  const [query, setQuery] = useState('');
  const [novelText, setNovelText] = useState('');
  const [showParticles, setShowParticles] = useState(true);

  const deckMap = useMemo(
    () => new Map(decks.map((d) => [d.id, d])),
    [decks]
  );

  // Global lookup map: word / reading -> VocabCard
  const savedCardIndex = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of cards) {
      if (c.word && !map.has(c.word)) map.set(c.word, c);
      const hira = katakanaToHiragana(c.reading);
      if (hira && !map.has(hira)) map.set(hira, c);
    }
    return map;
  }, [cards]);

  const findSavedCard = (word: string, reading?: string): VocabCard | undefined => {
    return (
      savedCardIndex.get(word) ||
      (reading ? savedCardIndex.get(katakanaToHiragana(reading)) : undefined)
    );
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
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Mode Switcher & Target Deck Pill */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="inline-flex p-1 rounded-2xl bg-stone-200/75 self-start">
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

        <div className="flex items-center gap-1.5 text-xs text-stone-600">
          <span>默认收录词库：</span>
          <select
            value={settings.defaultDeckId}
            onChange={(e) => onSelectDefaultDeck(e.target.value)}
            className="rounded-xl border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-[#1F2421] focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
          >
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!dictReady && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-800">
          正在加载离线日汉词库（约 2.2 万词条），请稍候...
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
              onChange={(e) => setQuery(e.target.value)}
              placeholder="输入日语汉字、假名、变形词（如 走っていた）或中文..."
              className="w-full rounded-2xl border border-stone-300 bg-white pl-10 pr-10 py-3 text-sm font-jp shadow-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40 focus:border-[#C84B31]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-stone-400 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {!query.trim() ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-6 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-[#C84B31]/70 mx-auto" />
              <p className="text-sm font-medium text-stone-700">
                离线日汉词库已就绪（{dictCount.toLocaleString()} 词条）
              </p>
              <p className="text-xs text-stone-500 leading-relaxed">
                支持自动识别动词/形容词变形并还原原型。<br />
                点击结果可二次编辑中文释义，并按主题收录到不同词库。
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {searchResults.map((item, idx) => {
                const isSaved = Boolean(item.savedCard);
                const deckNames = (item.savedCard?.deckIds ?? [])
                  .map((id) => deckMap.get(id)?.name)
                  .filter(Boolean);

                return (
                  <div
                    key={`${item.entry.word}-${item.entry.reading}-${idx}`}
                    onClick={() =>
                      onOpenWordModal({
                        existingCard: item.savedCard,
                        initialEntry: item.entry,
                        surface: query.trim(),
                        reasons: item.reasons,
                      })
                    }
                    className="rounded-2xl bg-white border border-stone-200/90 p-4 shadow-2xs hover:border-stone-300 active:scale-[0.995] transition cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-lg font-bold font-jp text-[#1F2421]">
                            {item.entry.word}
                          </span>
                          {item.entry.reading &&
                            item.entry.reading !== item.entry.word && (
                              <span className="text-xs font-jp text-stone-500">
                                [{item.entry.reading}]
                              </span>
                            )}
                          <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 text-[11px] font-medium">
                            {item.entry.pos}
                          </span>
                          {item.reasons.length > 0 && (
                            <span className="text-[11px] text-indigo-600 font-medium">
                              ← {query.trim()}（{item.reasons.join('+')}）
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-stone-700 mt-1.5 leading-relaxed">
                          {item.savedCard
                            ? item.savedCard.meaning
                            : item.entry.meaning}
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
                              onOpenWordModal({
                                initialEntry: item.entry,
                                surface: query.trim(),
                                reasons: item.reasons,
                              });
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
              })}

              {/* Fallback custom / AI entry action */}
              <div className="rounded-2xl bg-stone-100/80 border border-stone-200 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-stone-600">
                  {searchResults.length === 0
                    ? `离线词库暂未找到「${query.trim()}」`
                    : '没找到想要的词条或需要小说语境解释？'}
                </span>
                <button
                  type="button"
                  onClick={() => openCustomWord(query.trim())}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#22333B] text-white text-xs font-medium active:scale-95 transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  AI 解析 / 手动收录「{query.trim()}」
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* NOVEL PARAGRAPH MODE */}
      {mode === 'novel' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-white border border-stone-200/90 p-3 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-stone-500">
                粘贴小说句子或段落（自动分词并标出已收录状态）
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNovelText(SAMPLE_NOVEL_TEXT)}
                  className="text-xs text-[#C84B31] font-medium hover:underline"
                >
                  试一试示例句
                </button>
                {novelText && (
                  <button
                    type="button"
                    onClick={() => setNovelText('')}
                    className="text-xs text-stone-400 hover:text-stone-600"
                  >
                    清空
                  </button>
                )}
              </div>
            </div>
            <textarea
              rows={4}
              value={novelText}
              onChange={(e) => setNovelText(e.target.value)}
              placeholder="在这里粘贴正在读的日语小说片段..."
              className="w-full rounded-xl border border-stone-200 bg-[#FAF7F2]/60 p-3 text-sm font-jp leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30 focus:border-[#C84B31]"
            />
          </div>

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
                            },
                            surface: tok.surface,
                            reasons: tok.deinflectionChain,
                            contextSentence: sentence,
                          });
                        } else {
                          onOpenWordModal({
                            initialEntry: {
                              word: tok.lemma,
                              reading: tok.reading ?? '',
                              pos: tok.pos ?? '词汇',
                              meaning: tok.meaning ?? '',
                            },
                            surface: tok.surface,
                            reasons: tok.deinflectionChain,
                            contextSentence: sentence,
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

              <p className="text-[11px] text-stone-400 pt-1">
                提示：点击任意高亮单词即可查看释义、二次编辑并收录，还能一键把原句填进备注。
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
