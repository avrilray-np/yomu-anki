import type {
  AppSettings,
  Deck,
  LookupHistoryItem,
  SyncPreferences,
  VocabCard,
} from '../types';
import { getDB, getTombstones, type Tombstone } from './db';
import { MAX_LOOKUP_HISTORY } from './lookupHistory';

interface SyncResponsePayload {
  decks: Deck[];
  cards: VocabCard[];
  tombstones: Tombstone[];
  lookupHistory: LookupHistoryItem[];
  preferences: SyncPreferences | null;
  syncedAt: number;
}

export interface SyncSummary {
  decksCount: number;
  cardsCount: number;
  historyCount: number;
  syncedAt: number;
  mergedPreferences: SyncPreferences | null;
  hasNewerLocalMutations: boolean;
}

export async function syncWithCloudflare(
  settings: AppSettings,
  externalSignal?: AbortSignal
): Promise<SyncSummary> {
  const passcode = settings.syncPasscode.trim();
  if (!passcode) {
    throw new Error('请先填写个人同步口令');
  }

  const baseUrl = settings.syncApiUrl.trim().replace(/\/+$/, '');
  const endpoint = `${baseUrl}/api/sync`;
  const syncStartedAt = Date.now();

  const db = await getDB();
  const [localDecks, localCards, localTombstones, historyRow] = await Promise.all([
    db.getAll('decks'),
    db.getAll('cards'),
    getTombstones(),
    db.get('meta', 'lookupHistory'),
  ]);

  const localHistory = Array.isArray(historyRow?.value)
    ? (historyRow.value as LookupHistoryItem[]).slice(0, MAX_LOOKUP_HISTORY)
    : [];

  const localPrefs: SyncPreferences = {
    defaultDeckId: settings.defaultDeckId,
    showFuriganaInReview: settings.showFuriganaInReview,
    updatedAt: settings.preferencesUpdatedAt ?? 0,
  };

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 12000);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  let data: SyncResponsePayload;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sync-Token': passcode,
      },
      body: JSON.stringify({
        decks: localDecks,
        cards: localCards,
        tombstones: localTombstones,
        lookupHistory: localHistory,
        preferences: localPrefs,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let errMsg = `云端同步失败 (${response.status})`;
      try {
        const errJson = (await response.json()) as { error?: string };
        if (errJson?.error) errMsg = errJson.error;
      } catch {
        // keep default status message
      }
      throw new Error(errMsg);
    }

    data = (await response.json()) as SyncResponsePayload;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('云同步超时，请检查网络后重试');
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }

  // Merge server response with any local mutations that occurred while fetch() was in flight
  const tx = db.transaction(['decks', 'cards', 'tombstones', 'meta'], 'readwrite');
  const [curDecks, curCards, curTombstones, curHistoryRow] = await Promise.all([
    tx.objectStore('decks').getAll(),
    tx.objectStore('cards').getAll(),
    tx.objectStore('tombstones').getAll(),
    tx.objectStore('meta').get('lookupHistory'),
  ]);

  let hasNewerLocalMutations = false;

  const deckMap = new Map<string, Deck>();
  for (const d of data.decks) deckMap.set(d.id, d);
  for (const d of curDecks) {
    if (d.updatedAt > syncStartedAt) {
      const remote = deckMap.get(d.id);
      if (!remote || d.updatedAt > remote.updatedAt) {
        deckMap.set(d.id, d);
        hasNewerLocalMutations = true;
      }
    }
  }

  const cardMap = new Map<string, VocabCard>();
  for (const c of data.cards) cardMap.set(c.id, c);
  for (const c of curCards) {
    if (c.updatedAt > syncStartedAt) {
      const remote = cardMap.get(c.id);
      if (!remote || c.updatedAt > remote.updatedAt) {
        cardMap.set(c.id, c);
        hasNewerLocalMutations = true;
      }
    }
  }

  const tombMap = new Map<string, Tombstone>();
  for (const t of data.tombstones ?? []) tombMap.set(t.id, t);
  for (const t of curTombstones) {
    if (t.deletedAt > syncStartedAt) {
      tombMap.set(t.id, t);
      hasNewerLocalMutations = true;
      if (t.kind === 'deck') {
        const deckId = t.id.replace(/^deck:/, '');
        const existingDeck = deckMap.get(deckId);
        if (!existingDeck || t.deletedAt >= existingDeck.updatedAt) {
          deckMap.delete(deckId);
        }
      } else if (t.kind === 'card') {
        const cardId = t.id.replace(/^card:/, '');
        const existingCard = cardMap.get(cardId);
        if (!existingCard || t.deletedAt >= existingCard.updatedAt) {
          cardMap.delete(cardId);
        }
      }
    }
  }

  const histMap = new Map<string, LookupHistoryItem>();
  for (const h of data.lookupHistory ?? []) histMap.set(h.key, h);
  const curHistory = Array.isArray(curHistoryRow?.value)
    ? (curHistoryRow.value as LookupHistoryItem[])
    : [];
  for (const h of curHistory) {
    if (h.queriedAt > syncStartedAt) {
      const remote = histMap.get(h.key);
      if (!remote || h.queriedAt > remote.queriedAt) {
        histMap.set(h.key, h);
        hasNewerLocalMutations = true;
      }
    }
  }
  const mergedHistory = Array.from(histMap.values())
    .sort((a, b) => b.queriedAt - a.queriedAt)
    .slice(0, MAX_LOOKUP_HISTORY);

  await tx.objectStore('decks').clear();
  await tx.objectStore('cards').clear();
  await tx.objectStore('tombstones').clear();

  for (const d of deckMap.values()) await tx.objectStore('decks').put(d);
  for (const c of cardMap.values()) await tx.objectStore('cards').put(c);
  for (const t of tombMap.values()) await tx.objectStore('tombstones').put(t);
  await tx.objectStore('meta').put({
    key: 'lookupHistory',
    value: mergedHistory,
  });
  await tx.done;

  return {
    decksCount: deckMap.size,
    cardsCount: cardMap.size,
    historyCount: mergedHistory.length,
    syncedAt: data.syncedAt || Date.now(),
    mergedPreferences: data.preferences,
    hasNewerLocalMutations,
  };
}
