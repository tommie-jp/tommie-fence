import type { LibraryDoc, Section } from './library.ts';
import { sectionsOf } from './library.ts';
import { fold, haystackOf, hits, hitsAll, narrowed, soughtOf } from './words.ts';
import type { Sought } from './words.ts';

/** 手引きの節を、見出しの書き方の揺れと言い換えを受けて探す。 */
export type FoundSection = { readonly doc: LibraryDoc; readonly section: Section };
/** 見出しには無いが、本文に出てくる節と、その行。 */
export type Mention = FoundSection & { readonly lines: readonly string[] };

type Head = FoundSection & { readonly key: string; readonly bare: string; readonly names: readonly string[] };

/** 見出しを比べる形。井桁・バッククォート・空白・コロンの有無を揃える。 */
const keyOf = (title: string): string => fold(title).trim().replace(/^#+\s*/, '').replace(/[`\s:]+/gu, '');
/** 括弧とダッシュの前まで (`配線 (wires:)` → `配線`)。 */
const bareOf = (title: string): string => keyOf(title.replace(/\s*[(（—].*$/u, ''));
/** 見出しの中のキーの名前 (``(`range:` `position:`)`` → range と position)。 */
const namesOf = (title: string): string[] => [...title.matchAll(/`([^`]+)`/g), ...title.matchAll(/[(（]([a-z][a-z -]*)[)）]/g)].map(([, name = '']) => keyOf(name));

const headsOf = (doc: LibraryDoc): Head[] => sectionsOf(doc.text).map((section) => ({ doc, section, key: keyOf(section.title), bare: bareOf(section.title), names: namesOf(section.title) }));

/** 言い換えで当たった見出しは、当たった言葉が前にある物、短い物を先に取る (`題` で「問題の…」を開かない)。 */
const nearFront = (words: readonly Sought[]) => ({ key, section }: Head): number => {
  const at = Math.min(...words.flatMap((word) => word.map((one) => key.indexOf(keyOf(one)))).map((place) => (place < 0 ? key.length : place)));
  return at * 100 + section.title.length;
};

/** 確かな順の当て方。**先の当て方で全部の文書を見てから**、次に緩める。 */
function waysOf(wanted: string): ((heads: readonly Head[]) => Head | undefined)[] {
  const key = keyOf(wanted);
  const bare = bareOf(wanted);
  const words = soughtOf(wanted.replace(/[`#:]/g, ' '));
  const first = (test: (head: Head) => boolean) => (heads: readonly Head[]): Head | undefined => heads.find(test);
  return [
    first((head) => head.key === key),
    first((head) => head.bare === bare && bare !== ''),
    first((head) => head.names.includes(key)),
    first((head) => head.key.startsWith(key)),
    first((head) => head.key.includes(key)),
    (heads) => {
      if (words.length === 0) return undefined;
      const near = nearFront(words);
      return heads.filter(({ section }) => hitsAll(haystackOf(section.title), words)).reduce<Head | undefined>((best, one) => (best === undefined || near(one) < near(best) ? one : best), undefined);
    },
  ];
}

/** 見出しと同じ字・括弧の前まで同じ・キーの名前が同じ、の 3 つ。これより後は、字を含むか言い換えで当てる。 */
const SAME = 3;

/** `isSame` なら、確かな当て方だけで探す。 */
export function findSection(docs: readonly LibraryDoc[], wanted: string, isSame = false): FoundSection | null {
  if (keyOf(wanted) === '') return null;
  const all = docs.map(headsOf);
  for (const way of waysOf(wanted).slice(0, isSame ? SAME : undefined)) {
    for (const heads of all) {
      const found = way(heads);
      if (found !== undefined) return { doc: found.doc, section: found.section };
    }
  }
  return null;
}

/** 本文に出てくる節を見せる数と、1 節の行の数・1 行の字数。 */
const SHOWN = { sections: 6, lines: 4, chars: 400 } as const;

/** 下の見出しを含まない、その節だけの行 (見出しの行は除く)。 */
function ownLines({ text }: Section): string[] {
  const inner = sectionsOf(text)[1]?.text;
  return (inner === undefined ? text : text.slice(0, text.indexOf(inner))).split('\n').slice(1);
}

/** 探した言葉が 1 行に揃っている所。言い換えが多く当たる行 (種類の表の行) を先に見せる。 */
export function mentionsOf(docs: readonly LibraryDoc[], wanted: string): Mention[] {
  const asked = soughtOf(wanted.replace(/[`#:]/g, ' '));
  const words = asked.map(narrowed);
  if (words.length === 0) return [];
  const seen = new Set<string>();
  return docs.flatMap((doc) => sectionsOf(doc.text).flatMap((section): (Mention & { readonly best: number })[] => {
    const lines = ownLines(section).flatMap((line) => {
      const hay = haystackOf(line);
      if (line.trim() === '' || seen.has(line) || !hitsAll(hay, words)) return [];
      seen.add(line);
      // 種類の名前そのもの (`switch` とバッククォートで書いてある) を、文の中の言及より重く見る。
      const quotes = (some: readonly Sought[]): boolean => some.some((word) => word.some((one) => line.includes(`\`${one}\``)));
      const weight = words.flat().filter((word) => hits(hay, word)).length / 10 + (quotes(asked) ? 2 : quotes(words) ? 1 : 0);
      return [{ line: line.trim().slice(0, SHOWN.chars), weight }];
    }).sort((a, b) => b.weight - a.weight);
    return lines.length === 0 ? [] : [{ doc, section, lines: lines.slice(0, SHOWN.lines).map(({ line }) => line), best: lines[0]?.weight ?? 0 }];
  })).sort((a, b) => b.best - a.best).slice(0, SHOWN.sections).map(({ doc, section, lines }) => ({ doc, section, lines }));
}

/** 文書の名前の、ほかの呼び方。 */
const DOC_ALSO: Readonly<Record<string, readonly string[]>> = {
  syntax: ['reference', 'grammar', 'fulldoc', '文法', '文法リファレンス', 'リファレンス', '構文'],
  cheatsheet: ['cheat', '早見表'],
  quickstart: ['gettingstarted', 'tutorial', 'はじめの1枚', 'はじめ'],
  drawing: ['conventions', 'styleguide', '描き方', '描き方の流儀', '流儀'],
};

/** 文書を名前で探す。道のり・番号・拡張子・大文字の書き方と、ほかの呼び方も受ける。 */
export function findDoc(docs: readonly LibraryDoc[], wanted: string): LibraryDoc | undefined {
  const key = fold(wanted).trim().replace(/^.*[/\\]/, '').replace(/\.md$/, '').replace(/^\d+-/, '').replace(/[\s_-]+/g, '');
  const idOf = (id: string): string => fold(id).replace(/[\s_-]+/g, '');
  return docs.find(({ id }) => id === wanted) ?? docs.find(({ id }) => idOf(id) === key)
    ?? docs.find(({ id }) => (Object.hasOwn(DOC_ALSO, id) ? DOC_ALSO[id] ?? [] : []).some((name) => fold(name) === key));
}
