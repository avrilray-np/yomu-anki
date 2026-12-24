import type { DictEntry } from '../types';
import { deinflect, isPosCompatible, katakanaToHiragana } from './japanese';

type RawTuple = [
  string,
  string,
  string,
  string,
  (string[] | null)?,
  [string, string]?,
];

export interface LookupMatch {
  entry: DictEntry;
  reasons: string[];
  isDeinflected: boolean;
}

class OfflineDictionary {
  private entries: DictEntry[] = [];
  private index = new Map<string, DictEntry[]>();
  private loadingPromise: Promise<void> | null = null;
  private loaded = false;

  isLoaded(): boolean {
    return this.loaded;
  }

  getEntryCount(): number {
    return this.entries.length;
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      const res = await fetch('/dict/jmdict-zh.json');
      if (!res.ok) {
        throw new Error(`Failed to load dictionary: ${res.status}`);
      }
      const raw: RawTuple[] = await res.json();
      const entries: DictEntry[] = new Array(raw.length);
      const index = new Map<string, DictEntry[]>();

      const addIndex = (key: string, entry: DictEntry) => {
        if (!key) return;
        const norm = key.trim();
        let arr = index.get(norm);
        if (!arr) {
          arr = [];
          index.set(norm, arr);
        }
        if (!arr.includes(entry)) {
          arr.push(entry);
        }
      };

      for (let i = 0; i < raw.length; i++) {
        const [word, reading, pos, meaning, alts, origin] = raw[i];
        const originWord = origin?.[0]?.trim() || undefined;
        const originLang = origin?.[1]?.trim() || undefined;
        const entry: DictEntry = {
          word,
          reading,
          pos,
          meaning,
          ...(originWord ? { originWord } : {}),
          ...(originLang ? { originLang } : {}),
          source: 'offline',
        };
        entries[i] = entry;

        addIndex(word, entry);
        addIndex(reading, entry);
        const hira = katakanaToHiragana(reading);
        if (hira !== reading) addIndex(hira, entry);

        if (alts) {
          for (const alt of alts) {
            addIndex(alt, entry);
            const altHira = katakanaToHiragana(alt);
            if (altHira !== alt) addIndex(altHira, entry);
          }
        }
      }

      this.entries = entries;
      this.index = index;
      this.loaded = true;
    })();

    return this.loadingPromise;
  }

  lookupExact(query: string): DictEntry[] {
    const q = query.trim();
    if (!q) return [];
    const direct = this.index.get(q);
    if (direct && direct.length > 0) return direct;
    const hira = katakanaToHiragana(q);
    if (hira !== q) {
      return this.index.get(hira) ?? [];
    }
    return [];
  }

  /**
   * Look up loanword origin metadata for a saved word or dictionary form.
   */
  findOrigin(
    word: string,
    reading?: string
  ): { originWord?: string; originLang?: string } | undefined {
    const w = word.trim();
    const r = reading?.trim() ?? '';
    if (!w) return undefined;

    const rHira = r ? katakanaToHiragana(r) : '';
    const candidates = this.lookupExact(w);

    // 1. Exact (word, normalized reading) matches take precedence;
    //    if an exact match exists without loanword metadata (e.g. 米[こめ], でも), do not fall back.
    const exactMatches = candidates.filter(
      (e) =>
        e.word === w && (!rHira || katakanaToHiragana(e.reading) === rHira)
    );
    if (exactMatches.length > 0) {
      const exactLoanword = exactMatches.find(
        (e) => e.originWord || e.originLang
      );
      return exactLoanword
        ? {
            originWord: exactLoanword.originWord,
            originLang: exactLoanword.originLang,
          }
        : undefined;
    }

    // 2. For katakana queries (e.g. variant spelling パーティ vs パーティー, or コーヒー vs 珈琲[コーヒー]),
    //    allow matching a loanword entry whose normalized reading matches (or alt-form where reading === w).
    if (/^[ァ-ヶー・]+$/u.test(w)) {
      const targetHira = rHira || katakanaToHiragana(w);
      const katakanaLoanword = candidates.find(
        (e) =>
          (e.originWord || e.originLang) &&
          (!rHira || katakanaToHiragana(e.reading) === targetHira || r === w)
      );
      if (katakanaLoanword) {
        return {
          originWord: katakanaLoanword.originWord,
          originLang: katakanaLoanword.originLang,
        };
      }
    }

    return undefined;
  }

  lookupWithDeinflection(query: string): LookupMatch[] {
    const q = query.trim();
    if (!q) return [];

    const matches: LookupMatch[] = [];
    const seen = new Set<DictEntry>();

    const candidates = deinflect(q);
    for (const cand of candidates) {
      const entries = this.lookupExact(cand.base);
      for (const entry of entries) {
        if (seen.has(entry)) continue;
        const isDeinflected = cand.reasons.length > 0;
        if (isDeinflected && !isPosCompatible(entry.pos, cand.posHints)) {
          continue;
        }
        seen.add(entry);
        matches.push({
          entry,
          reasons: cand.reasons,
          isDeinflected,
        });
      }
    }

    // Prioritize exact headword match, then shorter reason chains
    matches.sort((a, b) => {
      const aExact = a.entry.word === q ? 0 : 1;
      const bExact = b.entry.word === q ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      if (a.reasons.length !== b.reasons.length) {
        return a.reasons.length - b.reasons.length;
      }
      return a.entry.word.length - b.entry.word.length;
    });

    return matches;
  }

  search(query: string, limit = 30): LookupMatch[] {
    const q = query.trim();
    if (!q) return [];

    const results = this.lookupWithDeinflection(q);
    const seen = new Set<DictEntry>(results.map((r) => r.entry));

    if (results.length >= limit) {
      return results.slice(0, limit);
    }

    const qHira = katakanaToHiragana(q);
    // Prefix / substring fallback for Japanese or Chinese search
    for (const entry of this.entries) {
      if (seen.has(entry)) continue;
      if (
        entry.word.startsWith(q) ||
        entry.reading.startsWith(q) ||
        katakanaToHiragana(entry.reading).startsWith(qHira)
      ) {
        seen.add(entry);
        results.push({ entry, reasons: [], isDeinflected: false });
        if (results.length >= limit) break;
      }
    }

    if (results.length < limit && q.length >= 1) {
      for (const entry of this.entries) {
        if (seen.has(entry)) continue;
        if (
          entry.word.includes(q) ||
          entry.reading.includes(qHira) ||
          entry.meaning.includes(q)
        ) {
          seen.add(entry);
          results.push({ entry, reasons: [], isDeinflected: false });
          if (results.length >= limit) break;
        }
      }
    }

    return results.slice(0, limit);
  }
}

export const offlineDict = new OfflineDictionary();
