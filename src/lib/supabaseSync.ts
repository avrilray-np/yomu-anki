import { createClient } from '@supabase/supabase-js';
import type { AppSettings, Deck, VocabCard } from '../types';
import { getDB, getTombstones } from './db';

export const SUPABASE_SETUP_SQL = `-- 在 Supabase SQL Editor 中运行以下建表语句：
create table if not exists public.yomu_decks (
  id text primary key,
  name text not null,
  description text,
  color text not null default '#C84B31',
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false
);

create table if not exists public.yomu_cards (
  id text primary key,
  word text not null,
  reading text not null,
  pos text not null,
  meaning text not null,
  notes text not null default '',
  deck_ids jsonb not null default '[]'::jsonb,
  srs jsonb not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false
);

-- 个人使用最简配置（开启 RLS 并允许匿名密钥读写，仅限私人项目使用）
alter table public.yomu_decks enable row level security;
alter table public.yomu_cards enable row level security;

drop policy if exists "yomu_decks_all" on public.yomu_decks;
create policy "yomu_decks_all" on public.yomu_decks
  for all using (true) with check (true);

drop policy if exists "yomu_cards_all" on public.yomu_cards;
create policy "yomu_cards_all" on public.yomu_cards
  for all using (true) with check (true);`;

interface RemoteDeckRow {
  id: string;
  name: string;
  description: string | null;
  color: string;
  created_at: number;
  updated_at: number;
  deleted: boolean;
}

interface RemoteCardRow {
  id: string;
  word: string;
  reading: string;
  pos: string;
  meaning: string;
  notes: string;
  deck_ids: string[];
  srs: VocabCard['srs'];
  created_at: number;
  updated_at: number;
  deleted: boolean;
}

export interface SyncSummary {
  decksCount: number;
  cardsCount: number;
  syncedAt: number;
}

export async function syncWithSupabase(
  settings: AppSettings
): Promise<SyncSummary> {
  const url = settings.supabaseUrl.trim();
  const key = settings.supabaseAnonKey.trim();
  if (!url || !key) {
    throw new Error('请先填写 Supabase URL 和 Anon Key');
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false },
  });

  const db = await getDB();
  const localDecks = await db.getAll('decks');
  const localCards = await db.getAll('cards');
  const tombstones = await getTombstones();

  const deckTombMap = new Map<string, number>();
  const cardTombMap = new Map<string, number>();
  for (const t of tombstones) {
    if (t.kind === 'deck') deckTombMap.set(t.id.replace(/^deck:/, ''), t.deletedAt);
    if (t.kind === 'card') cardTombMap.set(t.id.replace(/^card:/, ''), t.deletedAt);
  }

  // 1. Fetch remote decks & cards
  const { data: remoteDecksData, error: decksErr } = await supabase
    .from('yomu_decks')
    .select('*');
  if (decksErr) {
    throw new Error(`读取云端词库失败: ${decksErr.message}`);
  }

  const { data: remoteCardsData, error: cardsErr } = await supabase
    .from('yomu_cards')
    .select('*');
  if (cardsErr) {
    throw new Error(`读取云端单词失败: ${cardsErr.message}`);
  }

  const remoteDecks = (remoteDecksData ?? []) as RemoteDeckRow[];
  const remoteCards = (remoteCardsData ?? []) as RemoteCardRow[];

  // 2. Last-Write-Wins merge for decks
  const mergedDeckMap = new Map<string, RemoteDeckRow>();
  for (const r of remoteDecks) {
    mergedDeckMap.set(r.id, r);
  }
  for (const l of localDecks) {
    const r = mergedDeckMap.get(l.id);
    if (!r || l.updatedAt > r.updated_at) {
      mergedDeckMap.set(l.id, {
        id: l.id,
        name: l.name,
        description: l.description ?? '',
        color: l.color,
        created_at: l.createdAt,
        updated_at: l.updatedAt,
        deleted: false,
      });
    }
  }
  for (const [id, deletedAt] of deckTombMap.entries()) {
    const existing = mergedDeckMap.get(id);
    if (!existing || deletedAt >= existing.updated_at) {
      mergedDeckMap.set(id, {
        id,
        name: existing?.name ?? '',
        description: existing?.description ?? '',
        color: existing?.color ?? '#C84B31',
        created_at: existing?.created_at ?? deletedAt,
        updated_at: deletedAt,
        deleted: true,
      });
    }
  }

  // 3. Last-Write-Wins merge for cards
  const mergedCardMap = new Map<string, RemoteCardRow>();
  for (const r of remoteCards) {
    mergedCardMap.set(r.id, r);
  }
  for (const l of localCards) {
    const r = mergedCardMap.get(l.id);
    if (!r || l.updatedAt > r.updated_at) {
      mergedCardMap.set(l.id, {
        id: l.id,
        word: l.word,
        reading: l.reading,
        pos: l.pos,
        meaning: l.meaning,
        notes: l.notes,
        deck_ids: l.deckIds,
        srs: l.srs,
        created_at: l.createdAt,
        updated_at: l.updatedAt,
        deleted: false,
      });
    }
  }
  for (const [id, deletedAt] of cardTombMap.entries()) {
    const existing = mergedCardMap.get(id);
    if (!existing || deletedAt >= existing.updated_at) {
      if (existing) {
        mergedCardMap.set(id, {
          ...existing,
          updated_at: deletedAt,
          deleted: true,
        });
      }
    }
  }

  // 4. Push merged rows back to Supabase
  const decksToUpsert = Array.from(mergedDeckMap.values());
  if (decksToUpsert.length > 0) {
    const { error } = await supabase
      .from('yomu_decks')
      .upsert(decksToUpsert, { onConflict: 'id' });
    if (error) throw new Error(`同步词库到云端失败: ${error.message}`);
  }

  const cardsToUpsert = Array.from(mergedCardMap.values());
  if (cardsToUpsert.length > 0) {
    // Batch in chunks of 200
    for (let i = 0; i < cardsToUpsert.length; i += 200) {
      const chunk = cardsToUpsert.slice(i, i + 200);
      const { error } = await supabase
        .from('yomu_cards')
        .upsert(chunk, { onConflict: 'id' });
      if (error) throw new Error(`同步单词到云端失败: ${error.message}`);
    }
  }

  // 5. Write active records back to IndexedDB
  const activeDecks: Deck[] = decksToUpsert
    .filter((d) => !d.deleted)
    .map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description ?? undefined,
      color: d.color,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
    }));

  const activeCards: VocabCard[] = cardsToUpsert
    .filter((c) => !c.deleted)
    .map((c) => ({
      id: c.id,
      word: c.word,
      reading: c.reading,
      pos: c.pos,
      meaning: c.meaning,
      notes: c.notes,
      deckIds: Array.isArray(c.deck_ids) ? c.deck_ids : [],
      srs: c.srs,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    }));

  const tx = db.transaction(['decks', 'cards'], 'readwrite');
  await tx.objectStore('decks').clear();
  await tx.objectStore('cards').clear();
  for (const d of activeDecks) await tx.objectStore('decks').put(d);
  for (const c of activeCards) await tx.objectStore('cards').put(c);
  await tx.done;

  return {
    decksCount: activeDecks.length,
    cardsCount: activeCards.length,
    syncedAt: Date.now(),
  };
}
