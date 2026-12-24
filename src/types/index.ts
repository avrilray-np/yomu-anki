export type CardState = 'new' | 'learning' | 'review';

export interface SrsData {
  /** Days until next review */
  interval: number;
  /** SM-2 ease factor (starts at 2.5) */
  easeFactor: number;
  /** Consecutive successful reviews */
  repetitions: number;
  /** Next review timestamp (ms) */
  dueDate: number;
  /** Last review timestamp (ms) */
  lastReviewed?: number;
  /** Learning stage */
  state: CardState;
}

export interface VocabCard {
  id: string;
  /** Dictionary / base form, e.g. 食べる, 雰囲気 */
  word: string;
  /** Kana reading, e.g. たべる, ふんいき */
  reading: string;
  /** Part of speech, e.g. 一段动词, 名词 */
  pos: string;
  /** User-editable Chinese meaning */
  meaning: string;
  /** Personal notes (example sentences from novels, nuance, etc.) */
  notes: string;
  /** Loanword source spelling, e.g. ransel, Arbeit */
  originWord?: string;
  /** Concise loanword origin language tag, e.g. 英, 德, 荷 */
  originLang?: string;
  /** Theme deck IDs this word belongs to */
  deckIds: string[];
  /** Spaced repetition scheduling data */
  srs: SrsData;
  createdAt: number;
  updatedAt: number;
}

export interface Deck {
  id: string;
  name: string;
  description?: string;
  color: string;
  createdAt: number;
  updatedAt: number;
}

export interface DictEntry {
  word: string;
  reading: string;
  pos: string;
  meaning: string;
  originWord?: string;
  originLang?: string;
  source?: 'offline' | 'ai';
}

export interface NovelToken {
  surface: string;
  lemma: string;
  reading?: string;
  pos?: string;
  meaning?: string;
  originWord?: string;
  originLang?: string;
  isWord: boolean;
  isParticleOrAux?: boolean;
  deinflectionChain?: string[];
}

export type AiProviderKey = 'deepseek' | 'openai' | 'gemini' | 'custom';

export interface AiProviderProfile {
  apiBase: string;
  apiKey: string;
  model: string;
}

export interface AppSettings {
  defaultDeckId: string;
  /** Optional custom sync endpoint origin; blank = same-origin /api/sync */
  syncApiUrl: string;
  /** Personal sync passcode matching Worker secret SYNC_TOKEN */
  syncPasscode: string;
  /** Automatically sync in background after edits when syncPasscode is set */
  autoSync: boolean;
  lastSyncedAt?: number;
  preferencesUpdatedAt?: number;
  aiProvider?: AiProviderKey;
  aiProfiles?: Partial<Record<AiProviderKey, AiProviderProfile>>;
  aiApiBase: string;
  aiApiKey: string;
  aiModel: string;
  showFuriganaInReview: boolean;
}

export interface SyncPreferences {
  defaultDeckId: string;
  showFuriganaInReview: boolean;
  updatedAt: number;
}

export interface LookupHistoryItem {
  /** Deduplication key: `${word}\t${reading}` */
  key: string;
  word: string;
  reading: string;
  pos: string;
  meaning: string;
  originWord?: string;
  originLang?: string;
  surface?: string;
  reasons?: string[];
  queriedAt: number;
}

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';
