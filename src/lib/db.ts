import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppSettings, Deck, LookupHistoryItem, VocabCard } from '../types';
import { MAX_LOOKUP_HISTORY } from './lookupHistory';
import { normalizeAiSettings } from './aiProviders';

export interface Tombstone {
  id: string;
  kind: 'deck' | 'card';
  deletedAt: number;
}

interface YomuDB extends DBSchema {
  decks: {
    key: string;
    value: Deck;
  };
  cards: {
    key: string;
    value: VocabCard;
    indexes: { 'by-word': string };
  };
  tombstones: {
    key: string;
    value: Tombstone;
  };
  meta: {
    key: string;
    value: { key: string; value: unknown };
  };
}

const DB_NAME = 'yomu-anki-db';
const DB_VERSION = 1;

export const DEFAULT_DECK_ID = 'deck-general';

export const DEFAULT_SETTINGS: AppSettings = {
  defaultDeckId: DEFAULT_DECK_ID,
  syncApiUrl: '',
  syncPasscode: '',
  autoSync: true,
  preferencesUpdatedAt: 0,
  aiApiBase: 'https://api.openai.com/v1',
  aiApiKey: '',
  aiModel: 'gpt-4o-mini',
  showFuriganaInReview: true,
};

let dbPromise: Promise<IDBPDatabase<YomuDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<YomuDB>> {
  if (!dbPromise) {
    dbPromise = openDB<YomuDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('decks')) {
          db.createObjectStore('decks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('cards')) {
          const cardStore = db.createObjectStore('cards', { keyPath: 'id' });
          cardStore.createIndex('by-word', 'word', { unique: false });
        }
        if (!db.objectStoreNames.contains('tombstones')) {
          db.createObjectStore('tombstones', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function ensureInitialData(): Promise<{
  decks: Deck[];
  cards: VocabCard[];
  settings: AppSettings;
  lookupHistory: LookupHistoryItem[];
}> {
  const db = await getDB();
  let decks = await db.getAll('decks');
  if (decks.length === 0) {
    const defaultDeck: Deck = {
      id: DEFAULT_DECK_ID,
      name: '默认小说生词',
      description: '读日语小说时随手收录的生词',
      color: '#C84B31',
      // Use 0 so an explicit cloud deletion tombstone from another device takes precedence on first sync
      createdAt: 0,
      updatedAt: 0,
    };
    await db.put('decks', defaultDeck);
    decks = [defaultDeck];
  }

  const cards = await db.getAll('cards');
  const metaRow = await db.get('meta', 'settings');
  const settings: AppSettings = normalizeAiSettings({
    ...DEFAULT_SETTINGS,
    ...((metaRow?.value as Partial<AppSettings> | undefined) ?? {}),
  });

  if (!decks.some((d) => d.id === settings.defaultDeckId)) {
    settings.defaultDeckId = decks[0].id;
  }

  const historyRow = await db.get('meta', 'lookupHistory');
  const rawHistory = Array.isArray(historyRow?.value)
    ? (historyRow.value as LookupHistoryItem[])
    : [];
  const lookupHistory = rawHistory.slice(0, MAX_LOOKUP_HISTORY);

  return { decks, cards, settings, lookupHistory };
}

export async function saveDeck(deck: Deck): Promise<void> {
  const db = await getDB();
  await db.put('decks', deck);
  await db.delete('tombstones', `deck:${deck.id}`);
}

export async function deleteDeck(deckId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['decks', 'cards', 'tombstones'], 'readwrite');
  await tx.objectStore('decks').delete(deckId);
  await tx.objectStore('tombstones').put({
    id: `deck:${deckId}`,
    kind: 'deck',
    deletedAt: Date.now(),
  });

  // Remove deckId from any cards referencing it
  const cards = await tx.objectStore('cards').getAll();
  const now = Date.now();
  for (const card of cards) {
    if (card.deckIds.includes(deckId)) {
      const nextDeckIds = card.deckIds.filter((id) => id !== deckId);
      if (nextDeckIds.length === 0) {
        // Delete orphan card or keep in uncategorized? Wait: user deletes a theme deck; if word belongs to no other deck, remove it cleanly
        await tx.objectStore('cards').delete(card.id);
        await tx.objectStore('tombstones').put({
          id: `card:${card.id}`,
          kind: 'card',
          deletedAt: now,
        });
      } else {
        await tx.objectStore('cards').put({
          ...card,
          deckIds: nextDeckIds,
          updatedAt: now,
        });
      }
    }
  }
  await tx.done;
}

export async function saveCard(card: VocabCard): Promise<void> {
  const db = await getDB();
  await db.put('cards', card);
  await db.delete('tombstones', `card:${card.id}`);
}

export async function deleteCard(cardId: string): Promise<void> {
  const db = await getDB();
  await db.delete('cards', cardId);
  await db.put('tombstones', {
    id: `card:${cardId}`,
    kind: 'card',
    deletedAt: Date.now(),
  });
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDB();
  await db.put('meta', { key: 'settings', value: settings });
}

export async function saveLookupHistory(history: LookupHistoryItem[]): Promise<void> {
  const db = await getDB();
  await db.put('meta', {
    key: 'lookupHistory',
    value: history.slice(0, MAX_LOOKUP_HISTORY),
  });
}

export async function getTombstones(): Promise<Tombstone[]> {
  const db = await getDB();
  return db.getAll('tombstones');
}

export async function replaceAllData(decks: Deck[], cards: VocabCard[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['decks', 'cards', 'tombstones'], 'readwrite');
  await tx.objectStore('decks').clear();
  await tx.objectStore('cards').clear();
  await tx.objectStore('tombstones').clear();
  for (const deck of decks) {
    await tx.objectStore('decks').put(deck);
  }
  for (const card of cards) {
    await tx.objectStore('cards').put(card);
  }
  await tx.done;
}

export function exportAsJson(decks: Deck[], cards: VocabCard[]): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      decks,
      cards,
    },
    null,
    2
  );
}

export function exportAsCsv(decks: Deck[], cards: VocabCard[]): string {
  const deckMap = new Map(decks.map((d) => [d.id, d.name]));
  const escape = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
  const header = ['单词', '假名', '词性', '释义', '个人备注', '所属词库', '下次复习'].join(',');
  const rows = cards.map((c) => {
    const deckNames = c.deckIds.map((id) => deckMap.get(id) ?? id).join(' / ');
    const due = new Date(c.srs.dueDate).toLocaleDateString('zh-CN');
    return [
      escape(c.word),
      escape(c.reading),
      escape(c.pos),
      escape(c.meaning),
      escape(c.notes),
      escape(deckNames),
      escape(due),
    ].join(',');
  });
  return '\uFEFF' + [header, ...rows].join('\n');
}
