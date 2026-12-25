import { FENCE_NAME } from './kinds.ts';
import type { Kind } from './kinds.ts';
import type { LibraryExample } from './library.ts';
import { fold, haystackOf, hitsAny, hitsWhole, narrowed, soughtOf } from './words.ts';
import type { Haystack, Sought } from './words.ts';

/**
 * 例を言葉で探す。例は節ごとに見て、**探した言葉が同じ図に揃っている所**を先に出す — 写したいのは、
 * スイッチと LED が 1 枚に入った図で、本文のどこかに両方の字がある例ではない。
 */
export type Found = {
  readonly kind: Kind;
  readonly example: LibraryExample;
  /** 当たった節の見出し。前置きなら null。 */
  readonly heading: string | null;
  /** 当たった行。図の中の行を先に。 */
  readonly lines: readonly string[];
};

export type Searched = {
  readonly found: readonly Found[];
  /** どの例にも無い言葉。`found` があれば、外して探した物。 */
  readonly dropped: readonly string[];
  /** 当たらなかったとき、残りの言葉だけなら当たる例の名前。 */
  readonly instead: readonly string[];
};

/** 探される側の 1 か所に、その言葉があるか。書いた言葉なら 1、それに入る物 (`capacitor` で `capacitor-var`) なら `NARROW`、無ければ 0。 */
type Seek = (hay: Haystack) => number;
const NARROW = 0.6;

type Unit = { readonly heading: string | null; readonly fence: string; readonly prose: readonly string[]; readonly figure: readonly string[] };

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/;

/** 例を、図 1 枚ごとの塊に分ける。図の前の文は、その図の文。 */
function unitsOf(text: string): Unit[] {
  const units: Unit[] = [];
  let [heading, isTop, open, fence]: [string | null, boolean, boolean, string] = [null, true, false, ''];
  let prose: string[] = [];
  let figure: string[] = [];
  const close = (): void => {
    if (prose.length + figure.length > 0) units.push({ heading, fence, prose, figure });
    [prose, figure, fence] = [[], [], ''];
  };
  for (const line of text.split('\n')) {
    if (FENCE.test(line)) {
      if (open) close(); else fence = line.replace(/^[\s`~]+/, '').split(/\s/)[0] ?? '';
      open = !open;
    } else if (open) {
      figure.push(line);
    } else {
      const title = HEADING.exec(line)?.[1];
      if (title === undefined) {
        if (line.trim() !== '') prose.push(line);
      } else {
        close();
        [heading, isTop] = [isTop ? null : title, false];
      }
    }
  }
  close();
  return units;
}

/** 当たった所の重さ。題と見出しは「何の例か」、図の行は「写せる物があるか」、本文は触れているだけ。 */
const WEIGHT = { title: 6, heading: 5, figure: 4, prose: 1 } as const;
/** 探した言葉が 1 枚の図に揃っているときに足す点。 */
const TOGETHER = 4;
/** 部品を並べただけの見本帳 (`19-gallery-symbols`)。回路として写す例より後に出す。 */
const GALLERY = { pattern: /gallery/, minus: 5 } as const;
/** 実体配線図の例に添えた回路図のように、頼まれた種類でない図。 */
const OTHER_KIND = 4;
/** 長い図ほど写しにくい。何行で 1 点下げるかと、下げる上限。 */
const LENGTH = { lines: 25, most: 3 } as const;
/** 1 つの例から見せる行の数と、1 行の字数。 */
const SHOWN = { lines: 4, chars: 110 } as const;

type Read = { readonly unit: Unit; readonly heading: Haystack; readonly figure: Haystack; readonly prose: Haystack };
type Indexed = { readonly kind: Kind; readonly example: LibraryExample; readonly title: Haystack; readonly units: readonly Read[] };

const cache = new WeakMap<LibraryExample, Omit<Indexed, 'kind'>>();

/** 例は起動のあと変わらないので、分けた形を 1 度だけ作る。 */
function indexed(kind: Kind, example: LibraryExample): Indexed {
  const known = cache.get(example);
  if (known !== undefined) return { kind, ...known };
  const made = {
    example,
    title: haystackOf(`${example.name}\n${example.title}`),
    units: unitsOf(example.text).map((unit) => ({
      unit, heading: haystackOf(unit.heading ?? ''), figure: haystackOf(unit.figure.join('\n')), prose: haystackOf(unit.prose.join('\n')),
    })),
  };
  cache.set(example, made);
  return { kind, ...made };
}

const weigh = (title: Haystack, read: Read, isIn: Seek): number => Math.max(
  isIn(title) * WEIGHT.title,
  isIn(read.heading) * WEIGHT.heading,
  isIn(read.figure) * WEIGHT.figure,
  isIn(read.prose) * WEIGHT.prose,
);

/** その図の点。探した言葉の 1 つでも無ければ null。 */
function scoreOf({ kind, title, example }: Indexed, read: Read, words: readonly Seek[]): number | null {
  const each = words.map((word) => weigh(title, read, word));
  if (each.some((weight) => weight === 0)) return null;
  const together = TOGETHER * Math.min(...words.map((isIn) => isIn(read.figure)));
  return each.reduce((sum, weight) => sum + weight, 0) / words.length + together
    - (read.unit.fence !== '' && read.unit.fence !== FENCE_NAME[kind] && read.unit.fence !== kind ? OTHER_KIND : 0)
    - (GALLERY.pattern.test(example.name) ? GALLERY.minus : 0) - Math.min(LENGTH.most, read.unit.figure.length / LENGTH.lines);
}

/** 部品を置く行 (`D1: led 3,1 3,3 red`)。写したいのはまずこれ。題は、ほかに見せる行が無いときだけ。 */
const PLACED = /^\s+[^\s:#]+:\s+[a-z]/;
const TITLE = /^\s*(?:title|caption):/;

/** 言葉ごとに、最初に当たった行。置いた部品の行・図のほかの行・本文の順に見る。字下げはそのまま (YAML なので意味がある)。 */
function linesOf({ unit }: Read, words: readonly Seek[]): string[] {
  const placed = unit.figure.filter((line) => PLACED.test(line) && !TITLE.test(line));
  const others = unit.figure.filter((line) => !placed.includes(line) && !TITLE.test(line) && !/^\s*(?:#|$)/.test(line));
  const candidates = [placed, others, unit.figure.filter((line) => TITLE.test(line)), unit.prose].map((lines) => lines.map((line) => ({ line, hay: haystackOf(line) })));
  const picked = words.flatMap((isIn) => candidates
    .map((lines) => lines.find(({ hay }) => isIn(hay) === 1) ?? lines.find(({ hay }) => isIn(hay) > 0))
    .find((one) => one !== undefined)?.line ?? []);
  return [...new Set(picked)].slice(0, SHOWN.lines).map((line) => line.slice(0, SHOWN.chars));
}

/** 種類の名前・「例」のように、有っても無くても同じ言葉。 */
const NOISE = /^(?:circuit|schematic|breadboard|bread|perfboard|perf|fence|example|examples|sample|simple|basic|with|and|the|a|an|for|of|in|on|to|回路図|回路|例|簡単|基本|フェンス)$/u;

/** 英語のつなぎの `and` ではなく、ゲートの名前の `AND`。 */
const AND_GATE = /(?<![a-z])and[\s-]*(?:logic\s*)?(?:gate|ゲート|回路)/u;

function rank(all: readonly Indexed[], words: readonly Seek[]): Found[] {
  return all.flatMap((one, at) => {
    const best = one.units.flatMap((read) => {
      const score = scoreOf(one, read, words);
      return score === null ? [] : [{ read, score }];
    }).reduce<{ readonly read: Read; readonly score: number } | null>((top, here) => (top === null || here.score > top.score ? here : top), null);
    return best === null ? [] : [{ at, score: best.score, found: { kind: one.kind, example: one.example, heading: best.read.unit.heading, lines: linesOf(best.read, words) } }];
  }).sort((a, b) => b.score - a.score || a.at - b.at).map(({ found }) => found);
}

const seekOf = (word: Sought): Seek => (hay) => (word.some((one) => hitsWhole(hay, one)) ? 1 : hitsAny(hay, narrowed(word)) ? NARROW : 0);

/** 書いた字がそのまま並ぶ所 (`analysis: tran` `U1.VCC` `-- j`)。ふつうの言葉なら null (言葉に切って探す)。 */
function verbatimOf(query: string): Seek | null {
  const literal = fold(query).trim();
  return /[0-9:.,=()[\]{}<>|+*/#@$%&"'`^~]|--/.test(literal) ? ({ raw }) => (raw.includes(literal) ? 1 : 0) : null;
}

export function searchExamples(examples: readonly { readonly kind: Kind; readonly example: LibraryExample }[], query: string): Searched {
  const all = examples.map(({ kind, example }) => indexed(kind, example));
  const verbatim = verbatimOf(query);
  const same = verbatim === null ? [] : rank(all, [verbatim]);
  if (same.length > 0) return { found: same, dropped: [], instead: [] };

  const said = soughtOf(query);
  const isAndGate = AND_GATE.test(fold(query));
  const plain = said.filter(([word = '']) => !NOISE.test(word) || (isAndGate && word === 'and'));
  const words = (plain.length === 0 ? said : plain).map((word) => ({ said: word[0] ?? '', isIn: seekOf(word) }));
  if (words.length === 0) return { found: [], dropped: [], instead: [] };
  const found = rank(all, words.map(({ isIn }) => isIn));
  if (found.length > 0) return { found, dropped: [], instead: [] };

  // どの例にも無い言葉があれば外す。半分以上が外れるなら、頼まれた物とは別の例になるので、無いと言う。
  const known = words.filter((word) => word.said.length > 1 && all.some(({ title, units }) => units.some((read) => weigh(title, read, word.isIn) > 0)));
  const dropped = words.filter((word) => !known.includes(word)).map((word) => word.said);
  if (dropped.length === 0 || known.length === 0) return { found: [], dropped, instead: [] };
  const rest = rank(all, known.map(({ isIn }) => isIn));
  return known.length * 2 > words.length ? { found: rest, dropped, instead: [] } : { found: [], dropped, instead: rest.map(({ example }) => example.name) };
}

/** 名前で例を探す。同じ名前 → 番号 (`05`) → 題 → 字を含む名前の順。道のり・拡張子・一覧の行の書き方も受ける。 */
export function findExample(examples: readonly LibraryExample[], wanted: string): LibraryExample | undefined {
  const bare = (text: string): string => fold(text).trim().replace(/^.*[/\\]/, '').replace(/\.md$/, '').replace(/[\s_-]+/g, '-');
  const whole = bare(wanted);
  const key = whole === '' ? '' : bare(wanted.split(' — ')[0] ?? wanted);
  if (key === '') return undefined;
  return examples.find(({ name }) => bare(name) === key)
    ?? examples.find(({ title }) => bare(title) === whole)
    ?? examples.find(({ name }) => bare(name).startsWith(`${key}-`))
    ?? examples.find(({ name }) => bare(name).endsWith(`-${key}`))
    ?? examples.find(({ name }) => bare(name).includes(key));
}
