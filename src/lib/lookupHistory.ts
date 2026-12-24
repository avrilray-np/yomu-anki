import type { LookupHistoryItem } from '../types';

export const MAX_LOOKUP_HISTORY = 30;

export function makeLookupHistoryKey(word: string, reading = ''): string {
  return `${word.trim()}\t${reading.trim()}`;
}

/**
 * Inserts or moves a looked-up word to the front of recent history,
 * deduplicating by word + reading and capping at MAX_LOOKUP_HISTORY (30).
 */
export function upsertLookupHistory(
  list: LookupHistoryItem[],
  item: Omit<LookupHistoryItem, 'key' | 'queriedAt'> & { queriedAt?: number },
  limit = MAX_LOOKUP_HISTORY,
  replaceKey?: string
): LookupHistoryItem[] {
  const word = item.word.trim();
  const reading = item.reading.trim();
  if (!word) return list;

  const key = makeLookupHistoryKey(word, reading);
  const nextItem: LookupHistoryItem = {
    ...item,
    word,
    reading,
    key,
    queriedAt: item.queriedAt ?? Date.now(),
  };

  return [
    nextItem,
    ...list.filter((x) => x.key !== key && (!replaceKey || x.key !== replaceKey)),
  ].slice(0, limit);
}
