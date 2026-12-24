import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  FolderPlus,
  Sparkles,
  Trash2,
  Volume2,
  X,
  Quote,
} from 'lucide-react';
import type { AppSettings, Deck, DictEntry, VocabCard } from '../types';
import { speakJapanese } from '../lib/speech';
import { lookupWithAI } from '../lib/aiLookup';
import { offlineDict } from '../lib/dictionary';
import { createInitialSrs } from '../lib/srs';

export interface WordModalTarget {
  /** Existing saved card if already in global vocab */
  existingCard?: VocabCard;
  /** Dictionary entry or initial query info when not yet saved (or switching sense) */
  initialEntry: DictEntry;
  /** Surface form if clicked from novel text (e.g. 走っていた) */
  surface?: string;
  /** Deinflection reasons if conjugated */
  reasons?: string[];
  /** Surrounding sentence from pasted novel text */
  contextSentence?: string;
  /** Whether saving this modal should record/refresh the word in recent lookup history */
  recordInHistory?: boolean;
  /** Automatically trigger AI lookup when the modal opens (when AI key is configured) */
  autoAiLookup?: boolean;
}

interface WordModalProps {
  target: WordModalTarget | null;
  decks: Deck[];
  settings: AppSettings;
  onClose: () => void;
  onSaveCard: (card: VocabCard) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onCreateDeck: (name: string) => Promise<Deck>;
}

export const WordModal: React.FC<WordModalProps> = ({
  target,
  decks,
  settings,
  onClose,
  onSaveCard,
  onDeleteCard,
  onCreateDeck,
}) => {
  const [word, setWord] = useState('');
  const [reading, setReading] = useState('');
  const [pos, setPos] = useState('');
  const [meaning, setMeaning] = useState('');
  const [notes, setNotes] = useState('');
  const [originWord, setOriginWord] = useState('');
  const [originLang, setOriginLang] = useState('');
  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>([]);
  const [newDeckName, setNewDeckName] = useState('');
  const [showNewDeckInput, setShowNewDeckInput] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const activeTargetRef = useRef<WordModalTarget | null>(null);
  const aiReqIdRef = useRef(0);

  const runAiLookup = async (
    requestTarget: WordModalTarget,
    queryWord: string
  ) => {
    const reqId = ++aiReqIdRef.current;
    setErrorMsg('');
    setAiLoading(true);
    try {
      const aiRes = await lookupWithAI(
        queryWord,
        requestTarget.contextSentence,
        settings
      );
      if (
        activeTargetRef.current !== requestTarget ||
        aiReqIdRef.current !== reqId
      ) {
        return;
      }
      if (aiRes.word) setWord(aiRes.word);
      if (aiRes.reading) setReading(aiRes.reading);
      if (aiRes.pos) setPos(aiRes.pos);
      if (aiRes.meaning) setMeaning(aiRes.meaning);
      const resolvedWord =
        aiRes.word ||
        requestTarget.existingCard?.word ||
        requestTarget.initialEntry.word ||
        queryWord;
      const resolvedReading =
        aiRes.reading ||
        requestTarget.existingCard?.reading ||
        requestTarget.initialEntry.reading ||
        '';
      const dictFallback =
        aiRes.originWord || aiRes.originLang
          ? undefined
          : offlineDict.findOrigin(resolvedWord, resolvedReading);
      setOriginWord(aiRes.originWord ?? dictFallback?.originWord ?? '');
      setOriginLang(aiRes.originLang ?? dictFallback?.originLang ?? '');
    } catch (err) {
      if (
        activeTargetRef.current !== requestTarget ||
        aiReqIdRef.current !== reqId
      ) {
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'AI 解析失败');
    } finally {
      if (
        activeTargetRef.current === requestTarget &&
        aiReqIdRef.current === reqId
      ) {
        setAiLoading(false);
      }
    }
  };

  useEffect(() => {
    activeTargetRef.current = target;
    aiReqIdRef.current += 1;
    if (!target) {
      setAiLoading(false);
      return;
    }
    const { existingCard, initialEntry } = target;
    if (existingCard) {
      setWord(existingCard.word);
      setReading(existingCard.reading);
      setPos(existingCard.pos);
      setMeaning(existingCard.meaning);
      setNotes(existingCard.notes);
      const dictOrigin =
        existingCard.originWord || existingCard.originLang
          ? undefined
          : offlineDict.findOrigin(existingCard.word, existingCard.reading);
      setOriginWord(
        existingCard.originWord ??
          initialEntry.originWord ??
          dictOrigin?.originWord ??
          ''
      );
      setOriginLang(
        existingCard.originLang ??
          initialEntry.originLang ??
          dictOrigin?.originLang ??
          ''
      );
      const primaryDeck =
        existingCard.deckIds.find((id) => decks.some((d) => d.id === id)) ??
        decks.find((d) => d.id === settings.defaultDeckId)?.id ??
        decks[0]?.id ??
        '';
      setSelectedDeckIds(primaryDeck ? [primaryDeck] : []);
    } else {
      setWord(initialEntry.word);
      setReading(initialEntry.reading);
      setPos(initialEntry.pos);
      setMeaning(initialEntry.meaning);
      setNotes('');
      const dictOrigin =
        initialEntry.originWord || initialEntry.originLang
          ? undefined
          : offlineDict.findOrigin(initialEntry.word, initialEntry.reading);
      setOriginWord(initialEntry.originWord ?? dictOrigin?.originWord ?? '');
      setOriginLang(initialEntry.originLang ?? dictOrigin?.originLang ?? '');
      const fallbackDeck =
        decks.find((d) => d.id === settings.defaultDeckId)?.id ??
        decks[0]?.id ??
        '';
      setSelectedDeckIds(fallbackDeck ? [fallbackDeck] : []);
    }
    setShowNewDeckInput(false);
    setNewDeckName('');
    setErrorMsg('');
    setAiLoading(false);

    if (
      target.autoAiLookup &&
      !target.existingCard &&
      settings.aiApiKey.trim()
    ) {
      void runAiLookup(target, target.surface || initialEntry.word);
    }
    // Only re-initialize form fields when switching the modal target (not when decks list updates)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  if (!target) return null;

  const isSaved = Boolean(target.existingCard);

  const selectDeck = (deckId: string) => {
    setSelectedDeckIds([deckId]);
  };

  const handleQuickCreateDeck = async () => {
    const trimmed = newDeckName.trim();
    if (!trimmed) return;
    try {
      const created = await onCreateDeck(trimmed);
      setSelectedDeckIds([created.id]);
      setNewDeckName('');
      setShowNewDeckInput(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '新建词库失败');
    }
  };

  const handleAiLookup = () => {
    void runAiLookup(target, target.surface || word);
  };

  const handleInsertContext = () => {
    if (!target.contextSentence) return;
    const line = `例句：${target.contextSentence}`;
    setNotes((prev) => (prev.trim() ? `${prev.trim()}\n${line}` : line));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim()) {
      setErrorMsg('单词不能为空');
      return;
    }
    if (!meaning.trim()) {
      setErrorMsg('请填写或编辑中文释义');
      return;
    }
    if (selectedDeckIds.length === 0) {
      setErrorMsg('请至少选择一个存放的主题词库');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const now = Date.now();
      const trimmedOriginWord = originWord.trim();
      const trimmedOriginLang = originLang.trim();
      const card: VocabCard = target.existingCard
        ? {
            ...target.existingCard,
            word: word.trim(),
            reading: reading.trim(),
            pos: pos.trim() || '词汇',
            meaning: meaning.trim(),
            notes: notes.trim(),
            originWord: trimmedOriginWord || undefined,
            originLang: trimmedOriginLang || undefined,
            deckIds: selectedDeckIds,
            updatedAt: now,
          }
        : {
            id:
              typeof crypto !== 'undefined' && 'randomUUID' in crypto
                ? crypto.randomUUID()
                : `card-${now}-${Math.random().toString(36).slice(2, 8)}`,
            word: word.trim(),
            reading: reading.trim(),
            pos: pos.trim() || '词汇',
            meaning: meaning.trim(),
            notes: notes.trim(),
            ...(trimmedOriginWord ? { originWord: trimmedOriginWord } : {}),
            ...(trimmedOriginLang ? { originLang: trimmedOriginLang } : {}),
            deckIds: selectedDeckIds,
            srs: createInitialSrs(now),
            createdAt: now,
            updatedAt: now,
          };

      await onSaveCard(card);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!target.existingCard) return;
    if (!window.confirm(`确定从全局词库中移除「${target.existingCard.word}」吗？`)) {
      return;
    }
    setSaving(true);
    try {
      await onDeleteCard(target.existingCard.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-3xl bg-[#FAF7F2] shadow-2xl border border-stone-200/80 p-5 pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                  isSaved
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-100 text-amber-800 border border-amber-200'
                }`}
              >
                {isSaved ? '已收录' : '未收录'}
              </span>
              {target.surface && target.surface !== word && (
                <span className="text-xs text-stone-500 font-jp">
                  原文「{target.surface}」
                  {target.reasons && target.reasons.length > 0
                    ? ` · ${target.reasons.join(' + ')}`
                    : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-2">
              <h2 className="text-2xl font-bold font-jp text-[#1F2421] truncate">
                {word || target.initialEntry.word}
              </h2>
              <button
                type="button"
                onClick={() => speakJapanese(word || reading)}
                className="p-2 rounded-full bg-stone-200/70 hover:bg-stone-300/70 text-stone-700 active:scale-95 transition"
                title="朗读发音"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-200/70 text-stone-500"
            aria-label="关闭"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* AI + Context quick actions */}
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            type="button"
            onClick={handleAiLookup}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 active:scale-95 transition disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiLoading ? 'AI 解析中...' : 'AI 语境解析释义'}
          </button>
          {target.contextSentence && (
            <button
              type="button"
              onClick={handleInsertContext}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-stone-100 text-stone-700 border border-stone-200 hover:bg-stone-200/70 active:scale-95 transition"
            >
              <Quote className="w-3.5 h-3.5" />
              带入小说原句到备注
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Word / Reading / POS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                单词
              </label>
              <input
                type="text"
                value={word}
                onChange={(e) => setWord(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-jp focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40 focus:border-[#C84B31]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                假名
              </label>
              <input
                type="text"
                value={reading}
                onChange={(e) => setReading(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-jp focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40 focus:border-[#C84B31]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                词性
              </label>
              <input
                type="text"
                value={pos}
                onChange={(e) => setPos(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40 focus:border-[#C84B31]"
              />
            </div>
          </div>

          {/* Meaning (editable) */}
          <div>
            <label className="block text-xs font-medium text-stone-500 mb-1">
              中文释义
            </label>
            <textarea
              rows={3}
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40 focus:border-[#C84B31]"
            />
            {(originWord || originLang) && (
              <p className="text-xs text-stone-500 mt-1.5">
                外来词：{originWord}
                {originWord && originLang ? ' ' : ''}
                {originLang ? `【${originLang}】` : ''}
              </p>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-stone-500 mb-1">
              备注
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40 focus:border-[#C84B31]"
            />
          </div>

          {/* Theme Decks */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-stone-500">
                所属词库
              </label>
              <button
                type="button"
                onClick={() => setShowNewDeckInput((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#C84B31] hover:underline"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                新建词库
              </button>
            </div>

            {showNewDeckInput && (
              <div className="flex gap-2 mb-2">
                <input
                  type="text"
                  value={newDeckName}
                  onChange={(e) => setNewDeckName(e.target.value)}
                  placeholder="词库名称"
                  className="flex-1 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#C84B31]/40"
                />
                <button
                  type="button"
                  onClick={handleQuickCreateDeck}
                  className="px-3 py-1.5 rounded-xl bg-[#22333B] text-white text-xs font-medium"
                >
                  创建
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {decks.map((deck) => {
                const active = selectedDeckIds.includes(deck.id);
                return (
                  <button
                    key={deck.id}
                    type="button"
                    onClick={() => selectDeck(deck.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition active:scale-95 ${
                      active
                        ? 'bg-[#22333B] text-white border-[#22333B]'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: deck.color }}
                    />
                    <span>{deck.name}</span>
                    {active && <Check className="w-3 h-3" />}
                  </button>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 [overflow-wrap:anywhere]">
              {errorMsg}
            </p>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center gap-2.5 pt-2">
            {isSaved && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="p-3 rounded-2xl border border-red-200 text-red-600 hover:bg-red-50 active:scale-95 transition"
                title="移出词库"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 px-4 rounded-2xl bg-[#C84B31] hover:bg-[#b5422a] text-white font-semibold text-sm shadow-sm active:scale-[0.99] transition disabled:opacity-60"
            >
              {saving ? '保存中...' : isSaved ? '保存修改' : '确认收录到词库'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
