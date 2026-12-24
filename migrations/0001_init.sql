-- D1 schema for YomuAnki cloud sync
CREATE TABLE IF NOT EXISTS yomu_decks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#C84B31',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS yomu_cards (
  id TEXT PRIMARY KEY,
  word TEXT NOT NULL,
  reading TEXT NOT NULL,
  pos TEXT NOT NULL,
  meaning TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  deck_ids TEXT NOT NULL DEFAULT '[]',
  srs TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS yomu_lookup_history (
  key TEXT PRIMARY KEY,
  word TEXT NOT NULL,
  reading TEXT NOT NULL,
  pos TEXT NOT NULL,
  meaning TEXT NOT NULL,
  surface TEXT,
  reasons TEXT,
  queried_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS yomu_preferences (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
