import type { DictEntry, NovelToken } from '../types';

export type PosHint = 'v1' | 'v5' | 'vk' | 'vs' | 'adj-i' | 'adj-na' | 'any';

export interface DeinflectCandidate {
  base: string;
  reasons: string[];
  posHints: PosHint[];
}

interface DeinflectRule {
  suffix: string;
  replace: string;
  reason: string;
  fromPos: PosHint[];
  toPos: PosHint[];
}

// Ordered from longer/specific suffixes to shorter ones
const DEINFLECT_RULES: DeinflectRule[] = [
  // Polite compound & negative past
  { suffix: 'ませんでした', replace: 'る', reason: '敬体过去否定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ませんでした', replace: '', reason: '敬体过去否定', fromPos: ['v5'], toPos: ['v5'] },
  { suffix: 'くありませんでした', replace: 'い', reason: '敬体过去否定', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'くなかったです', replace: 'い', reason: '敬体过去否定', fromPos: ['adj-i'], toPos: ['adj-i'] },

  // Progressive / state contractions
  { suffix: 'ていました', replace: 'て', reason: '过去进行', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でいました', replace: 'で', reason: '过去进行', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'ていた', replace: 'て', reason: '过去进行', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でいた', replace: 'で', reason: '过去进行', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'ている', replace: 'て', reason: '进行/状态', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でいる', replace: 'で', reason: '进行/状态', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'ていない', replace: 'て', reason: '进行否定', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でいない', replace: 'で', reason: '进行否定', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'ていなかった', replace: 'て', reason: '过去进行否定', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'てます', replace: 'て', reason: '敬体进行', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でます', replace: 'で', reason: '敬体进行', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'てた', replace: 'て', reason: '口语过去进行', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でた', replace: 'で', reason: '口语过去进行', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'てる', replace: 'て', reason: '口语进行', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でる', replace: 'で', reason: '口语进行', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'てない', replace: 'て', reason: '口语进行否定', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でない', replace: 'で', reason: '口语进行否定', fromPos: ['any'], toPos: ['v5'] },

  // てしまう / ちゃう / ておく / とく
  { suffix: 'てしまった', replace: 'て', reason: '完了', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でしまった', replace: 'で', reason: '完了', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'てしまう', replace: 'て', reason: '完了', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でしまう', replace: 'で', reason: '完了', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'ちゃった', replace: 'て', reason: '口语完了', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'じゃった', replace: 'で', reason: '口语完了', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'ちゃう', replace: 'て', reason: '口语完了', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'じゃう', replace: 'で', reason: '口语完了', fromPos: ['any'], toPos: ['v5'] },
  { suffix: 'ておく', replace: 'て', reason: '预先准备', fromPos: ['any'], toPos: ['v1', 'v5', 'vk', 'vs'] },
  { suffix: 'でおく', replace: 'で', reason: '预先准备', fromPos: ['any'], toPos: ['v5'] },

  // Causative-passive & Passive/Potential/Causative (Ichidan / Godan)
  { suffix: 'させられる', replace: 'る', reason: '使役被动', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'させられた', replace: 'る', reason: '使役被动过去', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'させられない', replace: 'る', reason: '使役被动否定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'られる', replace: 'る', reason: '被动/可能', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'られた', replace: 'る', reason: '被动/可能过去', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'られない', replace: 'る', reason: '被动/可能否定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'させる', replace: 'る', reason: '使役', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'させた', replace: 'る', reason: '使役过去', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'させない', replace: 'る', reason: '使役否定', fromPos: ['v1'], toPos: ['v1'] },

  // Ichidan basic inflections
  { suffix: 'なかった', replace: 'る', reason: '过去否定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ませんでした', replace: 'る', reason: '敬体过去否定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ました', replace: 'る', reason: '敬体过去', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ません', replace: 'る', reason: '敬体否定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ます', replace: 'る', reason: '敬体', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ない', replace: 'る', reason: '否定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ずに', replace: 'る', reason: '否定伴随', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ず', replace: 'る', reason: '否定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'たかった', replace: 'る', reason: '过去愿望', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'たくない', replace: 'る', reason: '否定愿望', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'たい', replace: 'る', reason: '愿望', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'たら', replace: 'る', reason: '假定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'たり', replace: 'る', reason: '列举', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'た', replace: 'る', reason: '过去', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'て', replace: 'る', reason: 'て形', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'れば', replace: 'る', reason: 'ば假定', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'よう', replace: 'る', reason: '意志', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ろ', replace: 'る', reason: '命令', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'よ', replace: 'る', reason: '命令', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'ながら', replace: 'る', reason: '一边…一边', fromPos: ['v1'], toPos: ['v1'] },
  { suffix: 'そう', replace: 'る', reason: '样态', fromPos: ['v1'], toPos: ['v1'] },

  // Irregular する / くる
  { suffix: 'しました', replace: 'する', reason: '敬体过去', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'しません', replace: 'する', reason: '敬体否定', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'します', replace: 'する', reason: '敬体', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'しなかった', replace: 'する', reason: '过去否定', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'しない', replace: 'する', reason: '否定', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'した', replace: 'する', reason: '过去', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'して', replace: 'する', reason: 'て形', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'したかった', replace: 'する', reason: '过去愿望', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'したくない', replace: 'する', reason: '否定愿望', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'したい', replace: 'する', reason: '愿望', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'したら', replace: 'する', reason: '假定', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'される', replace: 'する', reason: '被动', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'された', replace: 'する', reason: '被动过去', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'されない', replace: 'する', reason: '被动否定', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'させる', replace: 'する', reason: '使役', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'させた', replace: 'する', reason: '使役过去', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'させられた', replace: 'する', reason: '使役被动', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'しよう', replace: 'する', reason: '意志', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'すれば', replace: 'する', reason: '假定', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'せず', replace: 'する', reason: '否定', fromPos: ['vs'], toPos: ['vs'] },
  { suffix: 'しろ', replace: 'する', reason: '命令', fromPos: ['vs'], toPos: ['vs'] },

  // 来る
  { suffix: '来ました', replace: '来る', reason: '敬体过去', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: '来ます', replace: '来る', reason: '敬体', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: '来ない', replace: '来る', reason: '否定', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: '来なかった', replace: '来る', reason: '过去否定', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: '来た', replace: '来る', reason: '过去', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: '来て', replace: '来る', reason: 'て形', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: '来られる', replace: '来る', reason: '可能/被动', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: 'きません', replace: 'くる', reason: '敬体否定', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: 'きました', replace: 'くる', reason: '敬体过去', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: 'きます', replace: 'くる', reason: '敬体', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: 'こない', replace: 'くる', reason: '否定', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: 'こなかった', replace: 'くる', reason: '过去否定', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: 'きた', replace: 'くる', reason: '过去', fromPos: ['vk'], toPos: ['vk'] },
  { suffix: 'きて', replace: 'くる', reason: 'て形', fromPos: ['vk'], toPos: ['vk'] },

  // Special Godan 行く -> 行った / 行って
  { suffix: '行った', replace: '行く', reason: '过去', fromPos: ['v5'], toPos: ['v5'] },
  { suffix: '行って', replace: '行く', reason: 'て形', fromPos: ['v5'], toPos: ['v5'] },
  { suffix: '行ったら', replace: '行く', reason: '假定', fromPos: ['v5'], toPos: ['v5'] },
  { suffix: 'いった', replace: 'いく', reason: '过去', fromPos: ['v5'], toPos: ['v5'] },
  { suffix: 'いって', replace: 'いく', reason: 'て形', fromPos: ['v5'], toPos: ['v5'] },

  // i-Adjective inflections
  { suffix: 'くなかった', replace: 'い', reason: '过去否定', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'くない', replace: 'い', reason: '否定', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'かった', replace: 'い', reason: '过去', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'かったら', replace: 'い', reason: '假定', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'ければ', replace: 'い', reason: 'ば假定', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'くて', replace: 'い', reason: 'て形', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'く', replace: 'い', reason: '副词化', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'すぎる', replace: 'い', reason: '过度', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'そう', replace: 'い', reason: '样态', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'さ', replace: 'い', reason: '名词化', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'よかった', replace: 'いい', reason: '过去', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'よくない', replace: 'いい', reason: '否定', fromPos: ['adj-i'], toPos: ['adj-i'] },
  { suffix: 'よく', replace: 'いい', reason: '副词化', fromPos: ['adj-i'], toPos: ['adj-i'] },

  // na-Adjective / copula
  { suffix: 'だった', replace: '', reason: '过去', fromPos: ['adj-na'], toPos: ['adj-na'] },
  { suffix: 'じゃない', replace: '', reason: '否定', fromPos: ['adj-na'], toPos: ['adj-na'] },
  { suffix: 'ではない', replace: '', reason: '否定', fromPos: ['adj-na'], toPos: ['adj-na'] },
  { suffix: 'だ', replace: '', reason: '终止形', fromPos: ['adj-na'], toPos: ['adj-na'] },
  { suffix: 'な', replace: '', reason: '连体形', fromPos: ['adj-na'], toPos: ['adj-na'] },
  { suffix: 'に', replace: '', reason: '副词化', fromPos: ['adj-na'], toPos: ['adj-na'] },
];

// Dynamically generate Godan (v5) stem rules for each row
const GODAN_ROWS: Array<{
  dict: string;
  a: string;
  i: string;
  e: string;
  o: string;
  te: string;
  ta: string;
}> = [
  { dict: 'う', a: 'わ', i: 'い', e: 'え', o: 'おう', te: 'って', ta: 'った' },
  { dict: 'く', a: 'か', i: 'き', e: 'け', o: 'こう', te: 'いて', ta: 'いた' },
  { dict: 'ぐ', a: 'が', i: 'ぎ', e: 'げ', o: 'ごう', te: 'いで', ta: 'いだ' },
  { dict: 'す', a: 'さ', i: 'し', e: 'せ', o: 'そう', te: 'して', ta: 'した' },
  { dict: 'つ', a: 'た', i: 'ち', e: 'て', o: 'とう', te: 'って', ta: 'った' },
  { dict: 'ぬ', a: 'な', i: 'に', e: 'ね', o: 'のう', te: 'んで', ta: 'んだ' },
  { dict: 'ぶ', a: 'ば', i: 'び', e: 'べ', o: 'ぼう', te: 'んで', ta: 'んだ' },
  { dict: 'む', a: 'ま', i: 'み', e: 'め', o: 'もう', te: 'んで', ta: 'んだ' },
  { dict: 'る', a: 'ら', i: 'り', e: 'れ', o: 'ろう', te: 'って', ta: 'った' },
];

for (const row of GODAN_ROWS) {
  const d = row.dict;
  DEINFLECT_RULES.push(
    { suffix: row.te, replace: d, reason: 'て形', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.ta, replace: d, reason: '过去', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.ta + 'ら', replace: d, reason: '假定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.ta + 'り', replace: d, reason: '列举', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'なかった', replace: d, reason: '过去否定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'ない', replace: d, reason: '否定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'ぬ', replace: d, reason: '古语否定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'ん', replace: d, reason: '口语否定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'ず', replace: d, reason: '否定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'れる', replace: d, reason: '被动', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'れた', replace: d, reason: '被动过去', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'れない', replace: d, reason: '被动否定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'せる', replace: d, reason: '使役', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'せた', replace: d, reason: '使役过去', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'される', replace: d, reason: '使役被动', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.a + 'された', replace: d, reason: '使役被动过去', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.i + 'ました', replace: d, reason: '敬体过去', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.i + 'ません', replace: d, reason: '敬体否定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.i + 'ます', replace: d, reason: '敬体', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.i + 'たかった', replace: d, reason: '过去愿望', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.i + 'たくない', replace: d, reason: '否定愿望', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.i + 'たい', replace: d, reason: '愿望', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.i + 'ながら', replace: d, reason: '一边…一边', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.i + 'そう', replace: d, reason: '样态', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.e + 'ば', replace: d, reason: 'ば假定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.e + 'る', replace: d, reason: '可能形', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.e + 'た', replace: d, reason: '可能过去', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.e + 'ない', replace: d, reason: '可能否定', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.e, replace: d, reason: '命令', fromPos: ['v5'], toPos: ['v5'] },
    { suffix: row.o, replace: d, reason: '意志', fromPos: ['v5'], toPos: ['v5'] }
  );
}

// Re-sort rules longest suffix first for predictable priority
DEINFLECT_RULES.sort((a, b) => b.suffix.length - a.suffix.length);

export function katakanaToHiragana(input: string): string {
  return input.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

export function isKanji(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x4e00 && code <= 0x9fff) || code === 0x3005; // 々
}

export function isHiragana(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 0x3040 && code <= 0x309f;
}

export function isKatakana(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x30a0 && code <= 0x30ff) || ch === 'ー';
}

export function isJapaneseChar(ch: string): boolean {
  return isKanji(ch) || isHiragana(ch) || isKatakana(ch);
}

/**
 * Generates deinflection candidates using BFS up to depth 3.
 */
export function deinflect(term: string): DeinflectCandidate[] {
  const results: DeinflectCandidate[] = [
    { base: term, reasons: [], posHints: ['any'] },
  ];
  const seen = new Set<string>([term]);

  // Queue items: [currentForm, reasons, posHints, depth]
  const queue: Array<{
    text: string;
    reasons: string[];
    posHints: PosHint[];
    depth: number;
  }> = [{ text: term, reasons: [], posHints: ['any'], depth: 0 }];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.depth >= 3) continue;

    for (const rule of DEINFLECT_RULES) {
      if (cur.text.length <= rule.suffix.length) continue;
      if (!cur.text.endsWith(rule.suffix)) continue;

      // Check pos compatibility when chained
      if (
        cur.depth > 0 &&
        !cur.posHints.includes('any') &&
        !rule.fromPos.includes('any') &&
        !cur.posHints.some((p) => rule.fromPos.includes(p))
      ) {
        continue;
      }

      const nextBase =
        cur.text.slice(0, cur.text.length - rule.suffix.length) + rule.replace;
      if (nextBase.length === 0) continue;

      const nextReasons = [rule.reason, ...cur.reasons];
      if (!seen.has(nextBase)) {
        seen.add(nextBase);
        results.push({
          base: nextBase,
          reasons: nextReasons,
          posHints: rule.toPos,
        });
        queue.push({
          text: nextBase,
          reasons: nextReasons,
          posHints: rule.toPos,
          depth: cur.depth + 1,
        });
      }
    }
  }

  return results;
}

const PARTICLES_AND_AUX = new Set([
  'は', 'が', 'を', 'に', 'へ', 'と', 'で', 'から', 'まで', 'より',
  'の', 'も', 'や', 'か', 'ね', 'よ', 'わ', 'ぞ', 'ぜ', 'な', 'さ',
  'って', 'て', 'ば', 'だけ', 'しか', 'ほど', 'くらい', 'ぐらい',
  'ばかり', 'など', 'なら', 'たら', 'でも', 'けど', 'けれど', 'けれども',
  'のに', 'ので', 'し', 'たり', 'だ', 'です', 'ます', 'た', 'てい', 'いる',
  'ある', 'ない', 'おる', 'れる', 'られる', 'せる', 'させる', 'そう', 'よう',
  'かも', 'という', 'といった', 'において', 'について', 'にとって',
]);

export function isPosCompatible(entryPos: string, hints: PosHint[]): boolean {
  if (hints.includes('any') || hints.length === 0) return true;
  if (hints.includes('v1') && entryPos.includes('一段')) return true;
  if (hints.includes('v5') && entryPos.includes('五段')) return true;
  if (hints.includes('vs') && (entryPos.includes('サ变') || entryPos.includes('する'))) return true;
  if (hints.includes('vk') && entryPos.includes('カ变')) return true;
  if (hints.includes('adj-i') && entryPos.includes('い形容词')) return true;
  if (hints.includes('adj-na') && entryPos.includes('な形容词')) return true;
  return false;
}

export type DictLookupFn = (query: string) => DictEntry[];

interface BestMatchResult {
  len: number;
  surface: string;
  entry: DictEntry;
  reasons: string[];
  score: number;
}

function findBestDictMatch(
  text: string,
  startIdx: number,
  maxWin: number,
  lookupDict: DictLookupFn
): BestMatchResult | null {
  let bestMatch: BestMatchResult | null = null;
  const limit = Math.min(maxWin, text.length - startIdx);

  for (let len = limit; len >= 1; len--) {
    const sub = text.slice(startIdx, startIdx + len);
    if (![...sub].every(isJapaneseChar)) continue;

    const allHira = [...sub].every(isHiragana);
    const candidates = deinflect(sub);
    for (const cand of candidates) {
      const entries = lookupDict(cand.base);
      if (entries.length === 0) continue;

      for (const entry of entries) {
        const isExact = cand.reasons.length === 0;
        const posOk = isExact || isPosCompatible(entry.pos, cand.posHints);
        if (!posOk) continue;

        // Never match a 1-hiragana slice to a kanji headword via reading (e.g. ら -> 等)
        if (len === 1 && allHira && entry.word !== sub && isKanji(entry.word[0])) {
          continue;
        }

        let score = len * 10;
        if (isExact) score += 2;
        if (entry.word === cand.base) score += 3;
        if (!isExact && cand.posHints.length > 0 && !cand.posHints.includes('any')) {
          score += 4;
        }
        // When surface is all-hiragana, prefer common kana/aux verbs (e.g. 居る over 射る) and penalize kanji-only noun collisions (e.g. 以内)
        if (allHira && entry.word !== cand.base && entry.pos.includes('助动词')) {
          score += 2;
        }
        if (allHira && entry.word !== cand.base && entry.pos.includes('名词') && !entry.pos.includes('动词')) {
          score -= 4;
        }
        if (cand.base.length === 1 && isHiragana(cand.base)) score -= 8;

        if (!bestMatch || score > bestMatch.score) {
          bestMatch = {
            len,
            surface: sub,
            entry,
            reasons: cand.reasons,
            score,
          };
        }
      }
    }

    if (bestMatch !== null && len >= 2) {
      break;
    }
  }

  return bestMatch;
}

/**
 * Dictionary-guided Japanese novel text tokenizer with automatic deinflection.
 * Uses maximal matching + deinflection against the offline dictionary,
 * falling back to Intl.Segmenter('ja', { granularity: 'word' }) for OOV spans.
 */
export function tokenizeNovelText(
  text: string,
  lookupDict: DictLookupFn
): NovelToken[] {
  const tokens: NovelToken[] = [];
  const segmenter =
    typeof Intl !== 'undefined' && 'Segmenter' in Intl
      ? new Intl.Segmenter('ja', { granularity: 'word' })
      : null;

  let i = 0;
  const maxWin = 12;

  while (i < text.length) {
    const ch = text[i];

    // Preserve whitespace / newlines / punctuation directly
    if (!isJapaneseChar(ch)) {
      let j = i + 1;
      while (j < text.length && !isJapaneseChar(text[j])) {
        j++;
      }
      tokens.push({
        surface: text.slice(i, j),
        lemma: text.slice(i, j),
        isWord: false,
      });
      i = j;
      continue;
    }

    // Compute Intl.Segmenter's fallback word at current position first
    let spanEnd = i + 1;
    while (spanEnd < text.length && isJapaneseChar(text[spanEnd])) {
      spanEnd++;
    }
    const span = text.slice(i, spanEnd);
    let segSurface = span.slice(0, 1);

    if (segmenter) {
      const iter = segmenter.segment(span)[Symbol.iterator]();
      const first = iter.next();
      if (!first.done && first.value.segment) {
        segSurface = first.value.segment;
      }
    } else {
      const firstCh = span[0];
      if (isKatakana(firstCh)) {
        let k = 1;
        while (k < span.length && isKatakana(span[k])) k++;
        segSurface = span.slice(0, k);
      } else if (isKanji(firstCh)) {
        let k = 1;
        while (k < span.length && isKanji(span[k])) k++;
        segSurface = span.slice(0, k);
      }
    }

    // Try longest match from maxWin down to 1
    const bestMatch = findBestDictMatch(text, i, maxWin, lookupDict);

    // If dict only matched 1 char while Intl.Segmenter sees a multi-char word (e.g. 洋館, 揺らめい), keep the multi-char word
    const preferSegmenter =
      bestMatch !== null &&
      bestMatch.len === 1 &&
      segSurface.length >= 2 &&
      !PARTICLES_AND_AUX.has(bestMatch.surface);

    if (bestMatch && !preferSegmenter) {
      const isPart =
        PARTICLES_AND_AUX.has(bestMatch.surface) ||
        bestMatch.entry.pos.includes('助词') ||
        bestMatch.entry.pos.includes('助动词');

      tokens.push({
        surface: bestMatch.surface,
        lemma: bestMatch.entry.word,
        reading: bestMatch.entry.reading,
        pos: bestMatch.entry.pos,
        meaning: bestMatch.entry.meaning,
        originWord: bestMatch.entry.originWord,
        originLang: bestMatch.entry.originLang,
        isWord: !isPart,
        isParticleOrAux: isPart,
        deinflectionChain:
          bestMatch.reasons.length > 0 ? bestMatch.reasons : undefined,
      });
      i += bestMatch.len;
      continue;
    }

    const isPart = PARTICLES_AND_AUX.has(segSurface);
    tokens.push({
      surface: segSurface,
      lemma: segSurface,
      isWord: !isPart,
      isParticleOrAux: isPart,
    });
    i += segSurface.length;
  }

  return tokens;
}
