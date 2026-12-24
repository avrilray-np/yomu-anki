import type {
  Deck,
  LookupHistoryItem,
  SrsData,
  SyncPreferences,
  VocabCard,
} from '../src/types';

interface DeckRow {
  id: string;
  name: string;
  description: string;
  color: string;
  created_at: number;
  updated_at: number;
  deleted: number;
}

interface CardRow {
  id: string;
  word: string;
  reading: string;
  pos: string;
  meaning: string;
  notes: string;
  origin_word: string;
  origin_lang: string;
  deck_ids: string;
  srs: string;
  created_at: number;
  updated_at: number;
  deleted: number;
}

interface HistoryRow {
  key: string;
  word: string;
  reading: string;
  pos: string;
  meaning: string;
  origin_word: string | null;
  origin_lang: string | null;
  surface: string | null;
  reasons: string | null;
  queried_at: number;
}

interface PrefRow {
  key: string;
  value: string;
  updated_at: number;
}

interface TombstonePayload {
  id: string;
  kind: 'deck' | 'card';
  deletedAt: number;
}

interface SyncRequestPayload {
  decks?: Deck[];
  cards?: VocabCard[];
  tombstones?: TombstonePayload[];
  lookupHistory?: LookupHistoryItem[];
  preferences?: SyncPreferences;
}

const MAX_LOOKUP_HISTORY = 30;
let schemaInitialized = false;

async function ensureColumns(
  db: D1Database,
  tableName: 'yomu_cards' | 'yomu_lookup_history',
  columns: ReadonlyArray<readonly [string, string]>
): Promise<void> {
  const info = await db.prepare(`PRAGMA table_info(${tableName})`).all<{
    name: string;
  }>();
  const existing = new Set(info.results.map((r) => r.name));
  for (const [colName, colDef] of columns) {
    if (existing.has(colName)) continue;
    try {
      await db
        .prepare(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef}`)
        .run();
    } catch (err) {
      if (!String(err).toLowerCase().includes('duplicate column')) {
        throw err;
      }
    }
  }
}

async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaInitialized) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS yomu_decks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#C84B31',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS yomu_cards (
      id TEXT PRIMARY KEY,
      word TEXT NOT NULL,
      reading TEXT NOT NULL,
      pos TEXT NOT NULL,
      meaning TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      origin_word TEXT NOT NULL DEFAULT '',
      origin_lang TEXT NOT NULL DEFAULT '',
      deck_ids TEXT NOT NULL DEFAULT '[]',
      srs TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS yomu_lookup_history (
      key TEXT PRIMARY KEY,
      word TEXT NOT NULL,
      reading TEXT NOT NULL,
      pos TEXT NOT NULL,
      meaning TEXT NOT NULL,
      origin_word TEXT,
      origin_lang TEXT,
      surface TEXT,
      reasons TEXT,
      queried_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS yomu_preferences (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
  ]);
  await Promise.all([
    ensureColumns(db, 'yomu_cards', [
      ['origin_word', "TEXT NOT NULL DEFAULT ''"],
      ['origin_lang', "TEXT NOT NULL DEFAULT ''"],
    ]),
    ensureColumns(db, 'yomu_lookup_history', [
      ['origin_word', 'TEXT'],
      ['origin_lang', 'TEXT'],
    ]),
  ]);
  schemaInitialized = true;
}

async function verifyToken(provided: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  if (!origin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Sync-Token, Authorization',
    Vary: 'Origin',
  };
}

function jsonResponse(
  data: unknown,
  status: number,
  request: Request
): Response {
  return Response.json(data, {
    status,
    headers: getCorsHeaders(request),
  });
}

async function handleSync(request: Request, env: Env): Promise<Response> {
  const expectedToken = env.SYNC_TOKEN;
  if (!expectedToken) {
    return jsonResponse(
      { error: '云端同步口令尚未配置，请先设置 Worker Secret: SYNC_TOKEN' },
      503,
      request
    );
  }

  const headerToken =
    request.headers.get('X-Sync-Token') ??
    request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ??
    '';

  if (!headerToken || !(await verifyToken(headerToken.trim(), expectedToken))) {
    return jsonResponse({ error: '同步口令错误或未填写' }, 401, request);
  }

  let body: SyncRequestPayload;
  try {
    body = (await request.json()) as SyncRequestPayload;
  } catch {
    return jsonResponse({ error: '无效的 JSON 请求体' }, 400, request);
  }

  const clientDecks = Array.isArray(body.decks) ? body.decks : [];
  const clientCards = Array.isArray(body.cards) ? body.cards : [];
  const clientTombstones = Array.isArray(body.tombstones) ? body.tombstones : [];
  const clientHistory = Array.isArray(body.lookupHistory) ? body.lookupHistory : [];
  const clientPrefs = body.preferences;

  // 1. Ensure schema exists and read existing D1 rows
  await ensureSchema(env.DB);
  const [deckRowsRes, cardRowsRes, historyRowsRes, prefRow] = await Promise.all([
    env.DB.prepare('SELECT * FROM yomu_decks').all<DeckRow>(),
    env.DB.prepare('SELECT * FROM yomu_cards').all<CardRow>(),
    env.DB.prepare(
      'SELECT * FROM yomu_lookup_history ORDER BY queried_at DESC LIMIT 30'
    ).all<HistoryRow>(),
    env.DB.prepare('SELECT * FROM yomu_preferences WHERE key = ?1')
      .bind('app_prefs')
      .first<PrefRow>(),
  ]);

  // 2. Last-Write-Wins merge for decks (track changed IDs to avoid redundant upserts)
  const existingDeckMap = new Map<string, DeckRow>();
  const mergedDeckMap = new Map<string, DeckRow>();
  const changedDeckIds = new Set<string>();
  for (const r of deckRowsRes.results) {
    existingDeckMap.set(r.id, r);
    mergedDeckMap.set(r.id, r);
  }
  for (const d of clientDecks) {
    if (!d?.id || typeof d.updatedAt !== 'number') continue;
    const existing = mergedDeckMap.get(d.id);
    if (!existing || d.updatedAt > existing.updated_at) {
      mergedDeckMap.set(d.id, {
        id: d.id,
        name: d.name,
        description: d.description ?? '',
        color: d.color || '#C84B31',
        created_at: d.createdAt,
        updated_at: d.updatedAt,
        deleted: 0,
      });
      changedDeckIds.add(d.id);
    }
  }
  for (const t of clientTombstones) {
    if (t.kind !== 'deck' || typeof t.deletedAt !== 'number') continue;
    const deckId = t.id.replace(/^deck:/, '');
    const existing = mergedDeckMap.get(deckId);
    if (!existing || t.deletedAt >= existing.updated_at) {
      const prev = existingDeckMap.get(deckId);
      if (!prev || prev.deleted !== 1 || prev.updated_at < t.deletedAt) {
        changedDeckIds.add(deckId);
      }
      mergedDeckMap.set(deckId, {
        id: deckId,
        name: existing?.name ?? '',
        description: existing?.description ?? '',
        color: existing?.color ?? '#C84B31',
        created_at: existing?.created_at ?? t.deletedAt,
        updated_at: t.deletedAt,
        deleted: 1,
      });
    }
  }

  // 3. Last-Write-Wins merge for cards (track changed IDs)
  const existingCardMap = new Map<string, CardRow>();
  const mergedCardMap = new Map<string, CardRow>();
  const changedCardIds = new Set<string>();
  for (const r of cardRowsRes.results) {
    existingCardMap.set(r.id, r);
    mergedCardMap.set(r.id, r);
  }
  for (const c of clientCards) {
    if (!c?.id || typeof c.updatedAt !== 'number') continue;
    const existing = mergedCardMap.get(c.id);
    if (!existing || c.updatedAt > existing.updated_at) {
      mergedCardMap.set(c.id, {
        id: c.id,
        word: c.word,
        reading: c.reading,
        pos: c.pos,
        meaning: c.meaning,
        notes: c.notes ?? '',
        origin_word: c.originWord ?? '',
        origin_lang: c.originLang ?? '',
        deck_ids: JSON.stringify(Array.isArray(c.deckIds) ? c.deckIds : []),
        srs: JSON.stringify(c.srs),
        created_at: c.createdAt,
        updated_at: c.updatedAt,
        deleted: 0,
      });
      changedCardIds.add(c.id);
    }
  }
  for (const t of clientTombstones) {
    if (t.kind !== 'card' || typeof t.deletedAt !== 'number') continue;
    const cardId = t.id.replace(/^card:/, '');
    const existing = mergedCardMap.get(cardId);
    if (existing && t.deletedAt >= existing.updated_at) {
      const prev = existingCardMap.get(cardId);
      if (!prev || prev.deleted !== 1 || prev.updated_at < t.deletedAt) {
        changedCardIds.add(cardId);
      }
      mergedCardMap.set(cardId, {
        ...existing,
        updated_at: t.deletedAt,
        deleted: 1,
      });
    }
  }

  // 4. Merge recent lookup history (keep newest 30 by queriedAt)
  const mergedHistoryMap = new Map<string, LookupHistoryItem>();
  for (const r of historyRowsRes.results) {
    mergedHistoryMap.set(r.key, {
      key: r.key,
      word: r.word,
      reading: r.reading,
      pos: r.pos,
      meaning: r.meaning,
      ...(r.origin_word ? { originWord: r.origin_word } : {}),
      ...(r.origin_lang ? { originLang: r.origin_lang } : {}),
      surface: r.surface ?? undefined,
      reasons: parseJsonSafe<string[] | undefined>(r.reasons, undefined),
      queriedAt: r.queried_at,
    });
  }
  for (const item of clientHistory) {
    if (!item.key || !item.word) continue;
    const existing = mergedHistoryMap.get(item.key);
    if (!existing || item.queriedAt > existing.queriedAt) {
      mergedHistoryMap.set(item.key, item);
    }
  }
  const mergedHistory = Array.from(mergedHistoryMap.values())
    .sort((a, b) => b.queriedAt - a.queriedAt)
    .slice(0, MAX_LOOKUP_HISTORY);

  // 5. Merge non-sensitive app preferences (AI API key stays local-only)
  const remotePrefs: SyncPreferences | null = prefRow
    ? {
        ...parseJsonSafe<Omit<SyncPreferences, 'updatedAt'>>(prefRow.value, {
          defaultDeckId: 'deck-general',
          showFuriganaInReview: true,
        }),
        updatedAt: prefRow.updated_at,
      }
    : null;

  let mergedPrefs: SyncPreferences | null = remotePrefs;
  if (clientPrefs && (!remotePrefs || clientPrefs.updatedAt > remotePrefs.updatedAt)) {
    mergedPrefs = {
      defaultDeckId: clientPrefs.defaultDeckId,
      showFuriganaInReview: Boolean(clientPrefs.showFuriganaInReview),
      updatedAt: clientPrefs.updatedAt,
    };
  }

  // 6. Persist only changed decks/cards, and keep lookupHistory DELETE+INSERT atomic in one batch
  const entityStatements: D1PreparedStatement[] = [];

  for (const id of changedDeckIds) {
    const d = mergedDeckMap.get(id);
    if (!d) continue;
    entityStatements.push(
      env.DB.prepare(
        `INSERT INTO yomu_decks (id, name, description, color, created_at, updated_at, deleted)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           description = excluded.description,
           color = excluded.color,
           created_at = excluded.created_at,
           updated_at = excluded.updated_at,
           deleted = excluded.deleted`
      ).bind(
        d.id,
        d.name,
        d.description,
        d.color,
        d.created_at,
        d.updated_at,
        d.deleted
      )
    );
  }

  for (const id of changedCardIds) {
    const c = mergedCardMap.get(id);
    if (!c) continue;
    entityStatements.push(
      env.DB.prepare(
        `INSERT INTO yomu_cards (id, word, reading, pos, meaning, notes, origin_word, origin_lang, deck_ids, srs, created_at, updated_at, deleted)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
         ON CONFLICT(id) DO UPDATE SET
           word = excluded.word,
           reading = excluded.reading,
           pos = excluded.pos,
           meaning = excluded.meaning,
           notes = excluded.notes,
           origin_word = excluded.origin_word,
           origin_lang = excluded.origin_lang,
           deck_ids = excluded.deck_ids,
           srs = excluded.srs,
           created_at = excluded.created_at,
           updated_at = excluded.updated_at,
           deleted = excluded.deleted`
      ).bind(
        c.id,
        c.word,
        c.reading,
        c.pos,
        c.meaning,
        c.notes,
        c.origin_word ?? '',
        c.origin_lang ?? '',
        c.deck_ids,
        c.srs,
        c.created_at,
        c.updated_at,
        c.deleted
      )
    );
  }

  for (let i = 0; i < entityStatements.length; i += 100) {
    await env.DB.batch(entityStatements.slice(i, i + 100));
  }

  const metaStatements: D1PreparedStatement[] = [
    env.DB.prepare('DELETE FROM yomu_lookup_history'),
    ...mergedHistory.map((h) =>
      env.DB.prepare(
        `INSERT INTO yomu_lookup_history (key, word, reading, pos, meaning, origin_word, origin_lang, surface, reasons, queried_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
      ).bind(
        h.key,
        h.word,
        h.reading,
        h.pos,
        h.meaning,
        h.originWord ?? null,
        h.originLang ?? null,
        h.surface ?? null,
        h.reasons ? JSON.stringify(h.reasons) : null,
        h.queriedAt
      )
    ),
  ];

  if (mergedPrefs && (!remotePrefs || mergedPrefs.updatedAt > remotePrefs.updatedAt)) {
    metaStatements.push(
      env.DB.prepare(
        `INSERT INTO yomu_preferences (key, value, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`
      ).bind(
        'app_prefs',
        JSON.stringify({
          defaultDeckId: mergedPrefs.defaultDeckId,
          showFuriganaInReview: mergedPrefs.showFuriganaInReview,
        }),
        mergedPrefs.updatedAt
      )
    );
  }

  await env.DB.batch(metaStatements);

  const activeDecks: Deck[] = [];
  const activeCards: VocabCard[] = [];
  const tombstones: TombstonePayload[] = [];

  for (const d of mergedDeckMap.values()) {
    if (d.deleted) {
      tombstones.push({
        id: `deck:${d.id}`,
        kind: 'deck',
        deletedAt: d.updated_at,
      });
    } else {
      activeDecks.push({
        id: d.id,
        name: d.name,
        description: d.description || undefined,
        color: d.color,
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      });
    }
  }

  for (const c of mergedCardMap.values()) {
    if (c.deleted) {
      tombstones.push({
        id: `card:${c.id}`,
        kind: 'card',
        deletedAt: c.updated_at,
      });
    } else {
      activeCards.push({
        id: c.id,
        word: c.word,
        reading: c.reading,
        pos: c.pos,
        meaning: c.meaning,
        notes: c.notes,
        ...(c.origin_word ? { originWord: c.origin_word } : {}),
        ...(c.origin_lang ? { originLang: c.origin_lang } : {}),
        deckIds: parseJsonSafe<string[]>(c.deck_ids, []),
        srs: parseJsonSafe<SrsData>(c.srs, {
          interval: 0,
          easeFactor: 2.5,
          repetitions: 0,
          dueDate: c.created_at,
          state: 'new',
        }),
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      });
    }
  }

  const syncedAt = Date.now();
  console.log(
    JSON.stringify({
      event: 'sync_completed',
      decks: activeDecks.length,
      cards: activeCards.length,
      history: mergedHistory.length,
      syncedAt,
    })
  );

  return jsonResponse(
    {
      decks: activeDecks,
      cards: activeCards,
      tombstones,
      lookupHistory: mergedHistory,
      preferences: mergedPrefs,
      syncedAt,
    },
    200,
    request
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return new Response(null, {
        status: 204,
        headers: getCorsHeaders(request),
      });
    }

    try {
      if (url.pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse({ ok: true }, 200, request);
      }

      if (url.pathname === '/api/sync' && request.method === 'POST') {
        return await handleSync(request, env);
      }

      if (url.pathname.startsWith('/api/')) {
        return jsonResponse({ error: 'Not found' }, 404, request);
      }

      return new Response('Not found', { status: 404 });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(
        JSON.stringify({
          event: 'worker_error',
          path: url.pathname,
          error: message,
        })
      );
      return jsonResponse({ error: '服务器内部错误，请稍后重试' }, 500, request);
    }
  },
} satisfies ExportedHandler<Env>;
