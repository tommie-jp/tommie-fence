import { safeToken } from '../errors.ts';
import type { GivenKind } from './givenModel.ts';
import { readSpiceNumber } from './givenModel.ts';

/**
 * 渡された `.subckt` の中の素子 1 行を読み、こちらの名前と数で組み直す (`givenSubckt.ts` から使う)。
 *
 * 知っている頭の字だけを読む。`A` (コードモデル。ファイルを読み、外のプログラムを起こす種類がある) と `B` (式) は断る。
 * `POLY` は係数が数だけなので読む。ngspice の `POLY` はコードモデルに頼るので、同じ多項式を `B` 素子の式として**こちらで書く**。
 */
export type SubcktModel = { readonly kind: GivenKind | 'SW'; readonly params: string };
export type ElementScope = {
  readonly node: (written: string) => string;
  /** 素子の名前 → 組み直した名前。無ければ null。 */
  readonly element: (written: string) => string | null;
  readonly model: (written: string) => SubcktModel | null;
  readonly modelName: (model: SubcktModel) => string;
  /** 下請けの `.subckt`。無ければ null。 */
  readonly subckt: (written: string) => { readonly spelled: string; readonly pins: readonly string[]; readonly elements: number; readonly conducts: readonly (readonly [number, number])[] } | null;
};
export type ElementRead = {
  readonly line: string;
  readonly conducts: readonly (readonly [string, string])[];
  readonly elements: number;
};

/** 断る理由は字で返す。 */
type Result = ElementRead | string;
type Reader = (name: string, words: readonly string[], scope: ElementScope) => Result;

/** 受ける素子の頭の字。 */
export const ELEMENT_LETTERS = 'R C L K D Q J M E F G H V I S X';
/** 0 Ω の抵抗は回せない。ngspice が替えるのと同じ値を、こちらで書く。 */
const SMALLEST_OHMS = 1e-3;
const POLY_LIMITS = { inputs: 8, coefficients: 60 } as const;

const done = (line: string, ...conducts: (readonly [string, string])[]): ElementRead => ({ line, conducts, elements: 1 });
const isOption = (word: string): boolean => word.includes('=');

/** 決まった鍵だけの `鍵=数` を読む。読めない語があれば、その語。 */
function optionsOf(words: readonly string[], keys: readonly string[]): ReadonlyMap<string, number> | string {
  const found = new Map<string, number>();
  for (const word of words) {
    const [key = '', value = ''] = word.toLowerCase().split('=');
    const number = readSpiceNumber(value);
    if (!keys.includes(key) || number === null || found.has(key)) return word;
    found.set(key, number);
  }
  return found;
}
const spell = (options: ReadonlyMap<string, number>): string => [...options].map(([key, value]) => ` ${key.toUpperCase()}=${value}`).join('');
const unread = (word: string): string => `${safeToken(word)} を読めません`;

/** 2 端子の、値が 1 つの素子 (`R` `C` `L`)。 */
const passive = (keys: readonly string[]): Reader => (name, [a, b, written, ...rest], { node }) => {
  if (a === undefined || b === undefined || written === undefined) return '節点 2 つと値が要ります';
  const value = readSpiceNumber(written.replace(/^[rcl]=/i, ''));
  if (value === null) return `値 ${safeToken(written)} が数ではありません (値をモデルの名前で書く形は受け取れません)`;
  const options = optionsOf(rest, keys);
  if (typeof options === 'string') return unread(options);
  const isOhms = name.startsWith('R');
  const [from, to] = [node(a), node(b)];
  const line = `${name} ${from} ${to} ${isOhms && value === 0 ? SMALLEST_OHMS : value}${spell(options)}`;
  return name.startsWith('C') ? done(line) : done(line, [from, to]);
};

const coupling: Reader = (name, [a, b, written, ...rest], { element }) => {
  const k = readSpiceNumber(written ?? '');
  if (a === undefined || b === undefined || k === null || rest.length > 0) return 'K はコイル 2 つと、結合係数の数で書きます';
  const [first, second] = [element(a), element(b)];
  if (first === null || second === null || !first.startsWith('L') || !second.startsWith('L')) return `コイル ${safeToken(first === null ? a : b)} が、この .subckt にありません`;
  return done(`${name} ${first} ${second} ${k}`);
};

/** モデルで決まる素子。`counts` は節点の数 (多いほうから試す)。 */
type Device = { readonly kinds: readonly SubcktModel['kind'][]; readonly counts: readonly number[]; readonly keys: readonly string[]; readonly conducts: readonly (readonly [number, number])[] };
const DEVICES: Readonly<Record<'D' | 'Q' | 'J' | 'M' | 'S', Device>> = {
  D: { kinds: ['D'], counts: [2], keys: ['area', 'm'], conducts: [[0, 1]] },
  Q: { kinds: ['NPN', 'PNP'], counts: [3, 4], keys: ['area', 'm'], conducts: [[0, 1], [1, 2]] },
  J: { kinds: ['NJF', 'PJF'], counts: [3], keys: ['area', 'm'], conducts: [[0, 2], [1, 2]] },
  M: { kinds: ['NMOS', 'PMOS', 'VDMOS'], counts: [3, 4], keys: ['l', 'w', 'ad', 'as', 'pd', 'ps', 'nrd', 'nrs', 'm'], conducts: [[0, 2]] },
  S: { kinds: ['SW'], counts: [4], keys: [], conducts: [[0, 1]] },
};

const device = (letter: keyof typeof DEVICES): Reader => (name, words, { node, model, modelName }) => {
  const { kinds, counts, keys, conducts } = DEVICES[letter];
  const count = counts.find((one) => kinds.includes(model(words[one] ?? '')?.kind as SubcktModel['kind']));
  if (count === undefined) {
    const spelled = words[counts[0] ?? 0];
    return spelled === undefined ? '節点かモデルの名前が足りません' : `${kinds.join(' / ')} のモデルが見つかりません (${counts.map((one) => safeToken(words[one] ?? '')).filter((word) => word !== '').join(' か ')}。同じ字の中に .model を書きます)`;
  }
  const found = model(words[count] ?? '') as SubcktModel;
  let nodes = words.slice(0, count).map(node);
  if (found.kind === 'VDMOS' && count === 4) {
    if (nodes[3] !== nodes[2]) return 'VDMOS は足が 3 本 (D G S) です。4 本めを書けるのは、ソースと同じ節点のときだけです';
    nodes = nodes.slice(0, 3);
  }
  if ((found.kind === 'NMOS' || found.kind === 'PMOS') && count === 3) return `${found.kind} は足が 4 本 (D G S と基板) 要ります`;
  let tail = words.slice(count + 1);
  const flags = tail.filter((word) => /^(off|on)$/i.test(word));
  tail = tail.filter((word) => !flags.includes(word));
  if (flags.length > 1 || (letter !== 'S' && flags.some((word) => /^on$/i.test(word)))) return unread(flags[0] ?? '');
  const area = letter === 'M' || letter === 'S' || tail[0] === undefined || isOption(tail[0]) ? null : readSpiceNumber(tail[0]);
  if (area !== null) tail = tail.slice(1);
  const options = optionsOf(tail, found.kind === 'VDMOS' ? ['m'] : keys);
  if (typeof options === 'string') return unread(options);
  const line = `${name} ${nodes.join(' ')} ${modelName(found)}${area === null ? '' : ` ${area}`}${flags.map((word) => ` ${word.toUpperCase()}`).join('')}${spell(options)}`;
  return done(line, ...conducts.map(([a, b]) => [nodes[a] ?? '0', nodes[b] ?? '0'] as const));
};

/** 電源。直流だけ (中で時刻や周波数で動く電源は、入口の電源と区別できなくなる)。 */
const source: Reader = (name, [a, b, ...rest], { node }) => {
  if (a === undefined || b === undefined) return '節点が 2 つ要ります';
  const words = /^dc$/i.test(rest[0] ?? '') ? rest.slice(1) : rest;
  const value = words.length === 0 ? 0 : readSpiceNumber(words[0] ?? '');
  if (value === null || words.length > 1) return `電源は直流の数 1 つだけで書きます (${safeToken(rest.join(' '))})`;
  const [from, to] = [node(a), node(b)];
  const line = `${name} ${from} ${to} DC ${value}`;
  return name.startsWith('V') ? done(line, [from, to]) : done(line);
};

/** 多項式の項の、入力の番号の組。SPICE の並び: 定数・1 次・2 次 (`x1² x1x2 … x2² …`)・3 次…。 */
function* termsOf(inputs: number): Generator<readonly number[]> {
  yield [];
  for (let degree = 1; ; degree += 1) {
    const at: number[] = Array.from({ length: degree }, () => 0);
    for (;;) {
      yield [...at];
      let place = degree - 1;
      while (place >= 0 && at[place] === inputs - 1) place -= 1;
      if (place < 0) break;
      const next = (at[place] ?? 0) + 1;
      for (let index = place; index < degree; index += 1) at[index] = next;
    }
  }
}

function polynomial(inputs: readonly string[], coefficients: readonly number[]): string {
  // 入力が 1 つで係数も 1 つなら、定数ではなく 1 次の係数 (SPICE の決まり)。
  const values = inputs.length === 1 && coefficients.length === 1 ? [0, ...coefficients] : coefficients;
  const terms = termsOf(inputs.length);
  const written = values.flatMap((value) => {
    const { value: term } = terms.next() as { value: readonly number[] };
    return value === 0 ? [] : [[`(${value})`, ...term.map((index) => inputs[index])].join('*')];
  });
  return written.length === 0 ? '0' : written.join('+');
}

const across = (a: string, b: string): string => (a === b ? '0' : b === '0' ? `v(${a})` : a === '0' ? `(-v(${b}))` : `v(${a},${b})`);

/** 制御電源。`E` `G` は電圧で、`F` `H` は電圧源を流れる電流で動く。`E` `H` の出口は電圧、`G` `F` は電流。 */
const controlled: Reader = (name, [a, b, ...rest], { node, element }) => {
  if (a === undefined || b === undefined) return '出口の節点が 2 つ要ります';
  const letter = name.charAt(0);
  const byVoltage = letter === 'E' || letter === 'G';
  const isPoly = /^poly$/i.test(rest[0] ?? '');
  if (/^(value|table|laplace|freq|chebyshev|vol|cur)(=|$)/i.test(rest[0] ?? '')) return `${safeToken(rest[0] ?? '')} は式なので受け取れません`;
  const inputs = isPoly ? Number(rest[1]) : 1;
  if (!Number.isInteger(inputs) || inputs < 1 || inputs > POLY_LIMITS.inputs) return `POLY の入力の数は 1〜${POLY_LIMITS.inputs} です (${safeToken(rest[1] ?? '')})`;
  const words = isPoly ? rest.slice(2) : rest;
  const width = inputs * (byVoltage ? 2 : 1);
  const [controls, numbers] = [words.slice(0, width), words.slice(width)];
  const gains = numbers.map(readSpiceNumber);
  const bad = gains.indexOf(null);
  if (bad >= 0) return `係数 ${safeToken(numbers[bad] ?? '')} が数ではありません`;
  if (controls.length < width || gains.length === 0 || (!isPoly && gains.length > 1)) return byVoltage ? '出口の節点 2 つ、入口の節点 2 つ、利得の数で書きます' : '出口の節点 2 つ、電流を見る電圧源の名前、利得の数で書きます';
  if (gains.length > POLY_LIMITS.coefficients) return `POLY の係数は ${POLY_LIMITS.coefficients} 個までです`;
  if (inputs > 1 && gains.length === 1) return 'POLY の係数が足りません (入力が 2 つ以上なら、定数の次に 1 次の係数を並べます)';
  const [from, to] = [node(a), node(b)];
  const branch: readonly (readonly [string, string])[] = letter === 'E' || letter === 'H' ? [[from, to]] : [];
  const seen: string[] = [];
  for (let index = 0; index < inputs; index += 1) {
    if (byVoltage) {
      seen.push(across(node(controls[index * 2] ?? ''), node(controls[index * 2 + 1] ?? '')));
      continue;
    }
    const watched = element(controls[index] ?? '');
    if (watched === null || !watched.startsWith('V')) return `電圧源 ${safeToken(controls[index] ?? '')} が、この .subckt にありません`;
    seen.push(isPoly ? `i(${watched})` : watched);
  }
  if (!isPoly) return done(`${name} ${from} ${to} ${byVoltage ? controls.map(node).join(' ') : seen[0]} ${gains[0]}`, ...branch);
  return done(`B${name} ${from} ${to} ${letter === 'E' || letter === 'H' ? 'V' : 'I'}=${polynomial(seen, gains as number[])}`, ...branch);
};

const call: Reader = (name, words, { node, subckt }) => {
  if (words.some((word) => isOption(word) || /^params:$/i.test(word))) return '下請けの .subckt に値を渡す書き方 (PARAMS:) は受け取れません';
  const nodes = words.slice(0, -1);
  const child = subckt(words.at(-1) ?? '');
  if (child === null) return `.subckt ${safeToken(words.at(-1) ?? '')} が、渡された字の中にありません`;
  if (child.pins.length !== nodes.length) return `.subckt ${safeToken(words.at(-1) ?? '')} の足は ${child.pins.length} 本です (${nodes.length} 本つないでいます)`;
  const spelled = nodes.map(node);
  const at = (index: number): string => (index < 0 ? '0' : spelled[index] ?? '0');
  return { line: `${name} ${spelled.join(' ')} ${child.spelled}`, elements: child.elements, conducts: child.conducts.map(([a, b]) => [at(a), at(b)] as const) };
};

const READERS: Readonly<Record<string, Reader>> = {
  R: passive(['tc1', 'tc2']), C: passive(['ic']), L: passive(['ic']), K: coupling,
  D: device('D'), Q: device('Q'), J: device('J'), M: device('M'), S: device('S'),
  V: source, I: source, E: controlled, F: controlled, G: controlled, H: controlled, X: call,
};
const REASONS: Readonly<Record<string, string>> = { A: 'コードモデル (A) は受け取れません', B: '式で書く素子 (B) は受け取れません' };

/** 素子 1 行 (注釈を落とし、続きの行をつないだ物)。読めなければ理由。 */
export function readElement(text: string, scope: ElementScope): Result {
  // `TC=1m,2u` は `TC1=1m TC2=2u` と同じ。
  const plain = text.replace(/\s*=\s*/g, '=').replace(/\btc=([^\s,]+)(?: ?, ?([^\s,=]+))?/i, (_, one: string, two?: string) => `tc1=${one}${two === undefined ? '' : ` tc2=${two}`}`);
  const [written = '', ...words] = plain.split(/[\s(),]+/).filter((word) => word !== '');
  const letter = written.charAt(0).toUpperCase();
  const reader = Object.hasOwn(READERS, letter) ? READERS[letter] : undefined;
  if (reader === undefined) return `${REASONS[letter] ?? `${safeToken(written)} は知らない素子です`} (受けるのは ${ELEMENT_LETTERS})`;
  const read = reader(scope.element(written) ?? '', words, scope);
  return typeof read === 'string' ? `${safeToken(written)}: ${read}` : read;
}
