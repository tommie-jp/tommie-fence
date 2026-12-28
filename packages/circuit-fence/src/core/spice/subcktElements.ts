import { safeToken } from '../errors.ts';
import type { GivenKind } from './givenModel.ts';
import type { Expr } from './subcktExpr.ts';

/**
 * 渡された `.subckt` の中の素子 1 行を読み、こちらの名前と数で組み直す (`givenSubckt.ts` から使う)。
 *
 * 知っている頭の字だけを読む。`A` (コードモデル。ファイルを読み、外のプログラムを起こす種類がある) は断る。
 * 式は `subcktExpr.ts` が木に直し、`B` 素子としてこちらの字で書く。`POLY` と PSpice のスイッチも、同じように書き直す
 * (ngspice では、どちらもコードモデルに頼る)。
 */
export class Refusal extends Error {}
export const refuse = (message: string): never => {
  throw new Refusal(message);
};

/** 値だけで決まる種類 (抵抗・容量・コイル・PSpice のスイッチ) は、数を持っておいて、素子の行に開く。 */
export type SubcktModel = { readonly kind: GivenKind | 'SW' | 'CSW' | 'R' | 'C' | 'L' | 'VSWITCH' | 'ISWITCH'; readonly params: string; readonly numbers: ReadonlyMap<string, number>;
  /** LTspice の理想ダイオードの数。 */
  readonly ideal?: ReadonlyMap<string, number> };
export type Child = { readonly spelled: string; readonly pins: readonly string[]; readonly elements: number; readonly conducts: readonly (readonly [number, number])[] };
export type ElementScope = {
  readonly node: (written: string) => string;
  /** 素子の名前 → 組み直した名前。無ければ null。 */
  readonly element: (written: string) => string | null;
  readonly model: (written: string) => SubcktModel | null;
  readonly modelName: (model: SubcktModel) => string;
  /** 計算に使わないので落とした物。 */
  readonly drop: (word: string) => void;
  /** こちらで足す節点。 */
  readonly fresh: () => string;
  /** 数。`{式}` は計算する。数にならなければ null。 */
  readonly number: (word: string) => number | null;
  /** 式の字 → 名前を開いた木。 */
  readonly expression: (text: string) => Expr;
  /** 木 → `B` 素子に書く字。 */
  readonly written: (expr: Expr) => string;
  /** `鍵=値` の並びを、数にして返す。 */
  readonly pairs: (text: string) => ReadonlyMap<string, number>;
  /** `{式}` を、丸括弧で包んだ式の字に戻す。 */
  readonly restored: (text: string) => string;
  /** 下請けの `.subckt`。無ければ null。`params` は渡す値 (`鍵=数`)。 */
  readonly subckt: (written: string, params: ReadonlyMap<string, number>) => Child | null;
};
export type ElementRead = { readonly lines: readonly string[]; readonly conducts: readonly (readonly [string, string])[]; readonly elements: number };

type Row = { readonly name: string; readonly words: readonly string[]; readonly text: string; readonly scope: ElementScope };
type Reader = (row: Row) => ElementRead;

/** 受ける素子の頭の字。 */
export const ELEMENT_LETTERS = 'R C L K D Q J M B E F G H V I S W T X';
/** 0 Ω の抵抗は回せない。ngspice が替えるのと同じ値を、こちらで書く。 */
const SMALLEST_OHMS = 1e-3;
const POLY_LIMITS = { inputs: 8, coefficients: 60 } as const;

const done = (line: string, ...conducts: (readonly [string, string])[]): ElementRead => ({ lines: [line], conducts, elements: 1 });
const isOption = (word: string | undefined): word is string => word?.includes('=') === true;
const unread = (word: string): never => refuse(`${safeToken(word)} を読めません`);
const across = (a: string, b: string): string => (a === b ? '0' : b === '0' ? `v(${a})` : a === '0' ? `(-v(${b}))` : `v(${a},${b})`);

/** 決まった鍵だけの `鍵=数` を読む。 */
function optionsOf(words: readonly string[], keys: readonly string[], { number }: ElementScope): ReadonlyMap<string, number> {
  const found = new Map<string, number>();
  for (const word of words) {
    const at = word.indexOf('=');
    const [key, value] = [word.slice(0, Math.max(at, 0)).toLowerCase(), at < 0 ? null : number(word.slice(at + 1))];
    if (!keys.includes(key) || value === null || found.has(key)) return unread(word);
    found.set(key, value);
  }
  return found;
}
const spell = (options: ReadonlyMap<string, number>): string => [...options].map(([key, value]) => ` ${key.toUpperCase()}=${value}`).join('');

const TWO = '節点 2 つと値が要ります';

/** LTspice の、素子に書く寄生の成分。直列 (`Rser` `Lser`) と並列 (`Rpar` `Cpar`)。 */
const PARASITES = ['rser', 'lser', 'rpar', 'cpar'];

/** 寄生の成分を、別の素子に開く。`core` は、間に入る節点を受けて、元の素子の行を書く。 */
function withParasites(name: string, [from, to]: readonly [string, string], options: ReadonlyMap<string, number>, isOpen: boolean, core: (from: string, to: string) => string, scope: ElementScope): ElementRead {
  const lines: string[] = [];
  const conducts: (readonly [string, string])[] = [];
  let at = from;
  for (const [key, letter] of [['rser', 'R'], ['lser', 'L']] as const) {
    const value = options.get(key) ?? 0;
    if (value === 0) continue;
    const next = scope.fresh();
    lines.push(`${letter}s${name} ${at} ${next} ${value}`);
    conducts.push([at, next]);
    at = next;
  }
  lines.unshift(core(at, to));
  if (!isOpen) conducts.push([at, to]);
  const [rpar = 0, cpar = 0] = [options.get('rpar'), options.get('cpar')];
  if (rpar !== 0) {
    lines.push(`Rp${name} ${from} ${to} ${rpar}`);
    conducts.push([from, to]);
  }
  if (cpar !== 0) lines.push(`Cp${name} ${from} ${to} ${cpar}`);
  return { lines, conducts, elements: lines.length };
}

/** 2 端子の、値が 1 つの素子 (`R` `C` `L`)。モデルの名前が値の前か後ろにあれば (PSpice)、その倍率と温度係数を開く。 */
const passive = (kind: 'R' | 'C' | 'L', keys: readonly string[]): Reader => ({ name, words: [a, b, ...given], scope }) => {
  if (a === undefined || b === undefined || given[0] === undefined) return refuse(TWO);
  const isQuiet = kind === 'R' && given.some((word) => /^noiseless$/i.test(word));
  let words = given.filter((word) => !(kind === 'R' && /^noiseless$/i.test(word)));
  const at = words.slice(0, 2).findIndex((word) => scope.model(word) !== null);
  const model = at < 0 ? null : scope.model(words[at] ?? '');
  if (model !== null && model.kind !== kind) return refuse(`${safeToken(words[at] ?? '')} は ${kind} のモデルではありません`);
  words = words.filter((_, index) => index !== at);
  const [written, ...rest] = words;
  if (written === undefined || (at === 0 && isOption(written))) return refuse(model === null ? TWO : '値が要ります (大きさから計算するモデルは受け取れません)');
  const text = written.replace(new RegExp(`^${kind}=`, 'i'), '');
  const ends = [scope.node(a), scope.node(b)] as const;
  const options = new Map([...(model?.numbers ?? [])].filter(([key]) => key !== kind.toLowerCase()));
  for (const [key, value] of optionsOf(rest, [...keys, ...(kind === 'R' ? [] : PARASITES)], scope)) options.set(key, value);
  const value = scope.number(text);
  if (value === null) {
    // 電圧や電流で変わる抵抗。
    if (kind !== 'R' || options.size > 0 || !(text.startsWith('\u0001') || /^r=/i.test(written))) return refuse(`値 ${safeToken(scope.restored(text))} が数ではありません`);
    return done(`B${name} ${ends.join(' ')} I=${across(...ends)}/(${scope.written(scope.expression(scope.restored(text)))})`, ends);
  }
  const scaled = Number((value * (model?.numbers.get(kind.toLowerCase()) ?? 1)).toPrecision(12));
  const own = new Map([...options].filter(([key]) => !PARASITES.includes(key)));
  return withParasites(name, ends, options, kind === 'C', (from, to) =>
    `${name} ${from} ${to} ${kind === 'R' && scaled === 0 ? SMALLEST_OHMS : scaled}${spell(own)}${isQuiet ? ' noisy=0' : ''}`, scope);
};

/** 結合。3 つより多いコイルは、どの 2 つの間も同じ係数。 */
const coupling: Reader = ({ name, words, scope }) => {
  const k = scope.number(words.at(-1) ?? '');
  const coils = words.slice(0, -1);
  if (coils.length < 2 || coils.length > 12 || k === null) return refuse('K はコイル 2 つ以上と、結合係数の数で書きます');
  const found = coils.map((coil) => scope.element(coil));
  const missing = found.findIndex((coil) => coil === null || !coil.startsWith('L'));
  if (missing >= 0) return refuse(`コイル ${safeToken(coils[missing] ?? '')} が、この .subckt にありません`);
  const pairs = found.flatMap((one, index) => found.slice(index + 1).map((other) => `${one} ${other}`));
  return { lines: pairs.map((pair, index) => `${name}${index === 0 ? '' : `_${index + 1}`} ${pair} ${k}`), conducts: [], elements: pairs.length };
};

/** モデルで決まる素子。`counts` は節点の数 (先に書いたほうから試す)。 */
type Device = { readonly kinds: readonly SubcktModel['kind'][]; readonly counts: readonly number[]; readonly keys: readonly string[]; readonly conducts: readonly (readonly [number, number])[] };
const DEVICES: Readonly<Record<'D' | 'Q' | 'J' | 'M', Device>> = {
  D: { kinds: ['D'], counts: [2], keys: ['area', 'm'], conducts: [[0, 1]] },
  Q: { kinds: ['NPN', 'PNP'], counts: [3, 4], keys: ['area', 'm'], conducts: [[0, 1], [1, 2]] },
  J: { kinds: ['NJF', 'PJF'], counts: [3], keys: ['area', 'm'], conducts: [[0, 2], [1, 2]] },
  M: { kinds: ['NMOS', 'PMOS', 'VDMOS'], counts: [4, 3], keys: ['l', 'w', 'ad', 'as', 'pd', 'ps', 'nrd', 'nrs', 'm'], conducts: [[0, 2]] },
};

/** モデルの名前のある所を探す。無ければ断る。 */
function modelAt(words: readonly string[], counts: readonly number[], kinds: readonly SubcktModel['kind'][], { model }: ElementScope): { readonly found: SubcktModel; readonly count: number } {
  for (const count of counts) {
    const found = model(words[count] ?? '');
    if (found !== null && kinds.includes(found.kind)) return { found, count };
  }
  const names = counts.map((count) => words[count]).filter((word) => word !== undefined);
  return refuse(names.length === 0 ? '節点かモデルの名前が足りません' : `${kinds.join(' / ')} のモデルが見つかりません (${names.map(safeToken).join(' か ')}。同じ字の中に .model を書きます)`);
}

const device = (letter: keyof typeof DEVICES): Reader => ({ name, words, scope }) => {
  const { kinds, counts, keys, conducts } = DEVICES[letter];
  const { found, count } = modelAt(words, counts, kinds, scope);
  // `[SUBS]` は、基板の節点の PSpice の書き方。
  let nodes = words.slice(0, count).map((word) => scope.node(word.replace(/^\[(.*)\]$/, '$1')));
  if (found.kind === 'VDMOS' && count === 4) {
    if (nodes[3] !== nodes[2]) return refuse('VDMOS は足が 3 本 (D G S) です。4 本めを書けるのは、ソースと同じ節点のときだけです');
    nodes = nodes.slice(0, 3);
  }
  if ((found.kind === 'NMOS' || found.kind === 'PMOS') && count === 3) return refuse(`${found.kind} は足が 4 本 (D G S と基板) 要ります`);
  const flags = words.slice(count + 1).filter((word) => /^off$/i.test(word));
  let tail = words.slice(count + 1).filter((word) => !flags.includes(word));
  // 始めの値 (`IC=0.6,5`) は、動作点を求めずに始めるときだけの物。
  const start = tail.findIndex((word) => /^ic=/i.test(word));
  if (start >= 0) {
    scope.drop('IC');
    let end = start + 1;
    while (tail[end] !== undefined && !isOption(tail[end])) end += 1;
    tail = [...tail.slice(0, start), ...tail.slice(end)];
  }
  const area = letter === 'M' || tail[0] === undefined || isOption(tail[0]) ? null : scope.number(tail[0]);
  // 裸の数だと、ngspice が節点と取り違えることがある (`D1 a k MODEL 2`)。
  if (area !== null) tail = tail.slice(1);
  const options = new Map(optionsOf(tail, found.kind === 'VDMOS' ? ['m'] : keys, scope));
  // モデルに書いた大きさ (`L` `W`) は、素子に書いていないときの値。
  for (const key of ['l', 'w']) if (found.numbers.has(key) && !options.has(key)) options.set(key, found.numbers.get(key) ?? 0);
  if (found.ideal !== undefined) {
    if (area !== null || options.size > 0) return refuse('LTspice の理想ダイオードに、大きさは書けません');
    return done(`B${name} ${nodes.join(' ')} I=${ideal(across(nodes[0] ?? '0', nodes[1] ?? '0'), found.ideal)}`, [nodes[0] ?? '0', nodes[1] ?? '0']);
  }
  const more: string[] = [];
  // ゲートの抵抗 (`RG`) は、ngspice のモデルに無いので、素子にする。
  const gate = found.numbers.get('rg') ?? 0;
  if (gate > 0) {
    const inner = scope.fresh();
    more.push(`Rg${name} ${nodes[1] ?? '0'} ${inner} ${gate}`);
    nodes = nodes.map((node, index) => (index === 1 ? inner : node));
  }
  const text = `${name} ${nodes.join(' ')} ${scope.modelName(found)}${area === null ? '' : ` AREA=${area}`}${flags.length > 0 ? ' OFF' : ''}${spell(options)}`;
  return { lines: [text, ...more], conducts: conducts.map(([from, to]) => [nodes[from] ?? '0', nodes[to] ?? '0'] as const), elements: 1 + more.length };
};

/** LTspice の理想ダイオード (`Ron` `Roff` `Vfwd` `Vrev` `Rrev`)。3 本の直線をつないだ電流。 */
function ideal(volts: string, numbers: ReadonlyMap<string, number>): string {
  const [ron, roff, forward, reverse] = [numbers.get('ron') ?? 1, numbers.get('roff') ?? 1e9, numbers.get('vfwd') ?? 0, numbers.get('vrev')];
  const back = numbers.get('rrev') ?? ron;
  if (ron <= 0 || roff <= 0 || back <= 0) return refuse('LTspice の理想ダイオードの抵抗は、0 より大きい数にします');
  const parts = [`${volts}/${roff}`, `max(${volts}-(${forward}),0)*${1 / ron - 1 / roff}`];
  if (reverse !== undefined) parts.push(`min(${volts}+(${reverse}),0)*${1 / back - 1 / roff}`);
  return parts.join('+');
}

/** PSpice のスイッチ。入と切の間を、抵抗の対数の 3 次式でなめらかにつなぐ (PSpice の説明書の式)。 */
function smooth(from: string, to: string, control: string, numbers: ReadonlyMap<string, number>, [onKey, offKey, onLevel]: readonly [string, string, number]): string {
  const [on, off, ron, roff] = [numbers.get(onKey) ?? onLevel, numbers.get(offKey) ?? 0, numbers.get('ron') ?? 1, numbers.get('roff') ?? 1e6];
  if (on === off || ron <= 0 || roff <= 0) return refuse(`スイッチの ${onKey.toUpperCase()} と ${offKey.toUpperCase()} が同じか、抵抗が 0 以下です`);
  const [middle, ratio] = [Math.log(Math.sqrt(ron * roff)), Math.log(ron / roff)];
  const x = `min(max((${control}-(${(on + off) / 2}))/(${on - off}),-0.5),0.5)`;
  return `I=${across(from, to)}*exp(-((${middle})+(${1.5 * ratio})*${x}-(${2 * ratio})*${x}*${x}*${x}))`;
}

/** 電圧で動くスイッチ (`S`) と、電流で動くスイッチ (`W`)。 */
const switching: Reader = ({ name, words, scope }) => {
  const byVoltage = name.startsWith('S');
  const { found, count } = modelAt(words, [byVoltage ? 4 : 3], byVoltage ? ['SW', 'VSWITCH'] : ['CSW', 'ISWITCH'], scope);
  const rest = words.slice(count + 1);
  if (rest.length > 1 || (rest[0] !== undefined && !/^(on|off)$/i.test(rest[0]))) return unread(rest[0] ?? '');
  const [from, to] = [scope.node(words[0] ?? ''), scope.node(words[1] ?? '')];
  const controls = byVoltage ? [scope.node(words[2] ?? ''), scope.node(words[3] ?? '')] : [watchedBy(words[2] ?? '', scope)];
  const [c = '', d = '0'] = controls;
  if (found.kind === 'VSWITCH') return done(`B${name} ${from} ${to} ${smooth(from, to, across(c, d), found.numbers, ['von', 'voff', 1])}`, [from, to]);
  if (found.kind === 'ISWITCH') return done(`B${name} ${from} ${to} ${smooth(from, to, `i(${c})`, found.numbers, ['ion', 'ioff', 1e-3])}`, [from, to]);
  return done(`${name} ${from} ${to} ${controls.join(' ')} ${scope.modelName(found)}${rest[0] === undefined ? '' : ` ${rest[0].toUpperCase()}`}`, [from, to]);
};

/** 時刻で動く電源の、値の数の上限。 */
const WAVES: Readonly<Record<string, number>> = { pulse: 7, sin: 6, exp: 6, sffm: 5, pwl: 400 };

/** 電源。直流と、時刻で動く波。`AC` は、入口の電源の利得に混ざるので受けない (0 は落とす)。 */
const source: Reader = ({ name, words: [a, b, ...given], scope }) => {
  if (a === undefined || b === undefined) return refuse('節点が 2 つ要ります');
  let words = given;
  let level: number | null = null;
  let wave = '';
  while (words.length > 0) {
    const [head = '', ...rest] = words;
    const key = head.toLowerCase();
    const most = Object.hasOwn(WAVES, key) ? WAVES[key] : undefined;
    if (most !== undefined && wave === '') {
      const values = rest.map(scope.number);
      const bad = values.indexOf(null);
      if (bad >= 0) return refuse(`${key.toUpperCase()} の ${safeToken(rest[bad] ?? '')} が数ではありません`);
      if (values.length < 2 || values.length > most || (key === 'pwl' && values.length % 2 !== 0)) return refuse(`${key.toUpperCase()} の値の数が合いません`);
      wave = ` ${key}(${values.join(' ')})`;
      words = [];
    } else if (key === 'ac') {
      const size = scope.number(rest[0] ?? '');
      if (size !== 0) return refuse('AC の大きさのある電源は受け取れません (入口の電源の利得に混ざります)');
      words = rest.slice(1);
      if (words[0] !== undefined && scope.number(words[0]) !== null) words = words.slice(1);
    } else {
      const value = scope.number(key === 'dc' ? rest[0] ?? '' : head);
      if (value === null || level !== null) return refuse(`電源の値 ${safeToken(scope.restored(key === 'dc' ? rest[0] ?? '' : head))} を読めません (直流の数か、${Object.keys(WAVES).join(' / ').toUpperCase()})`);
      level = value;
      words = key === 'dc' ? rest.slice(1) : rest;
    }
  }
  const [from, to] = [scope.node(a), scope.node(b)];
  const line = `${name} ${from} ${to}${level === null && wave !== '' ? '' : ` DC ${level ?? 0}`}${wave}`;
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

function watchedBy(written: string, { element }: ElementScope): string {
  const found = element(written);
  return found !== null && found.startsWith('V') ? found : refuse(`電圧源 ${safeToken(written)} が、この .subckt にありません`);
}

/** 出口が電圧の素子か (`E` `H` と、`V=` の `B`)。電圧なら直流でつながる。 */
const behaved = (name: string, from: string, to: string, isVoltage: boolean, text: string): ElementRead =>
  done(`${name.startsWith('B') ? '' : 'B'}${name} ${from} ${to} ${isVoltage ? 'V' : 'I'}=${text}`, ...(isVoltage ? [[from, to] as const] : []));

/** 式で書く素子 (`B1 a b V=式` `I=式`)。 */
const behavioural: Reader = ({ name, words: [a, b], text, scope }) => {
  const [, letter = '', whole = ''] = /^\S+ \S+ \S+ ([vi]) ?= ?(.+)$/i.exec(text) ?? [];
  if (a === undefined || b === undefined || whole === '') return refuse('B は 節点 2 つと、V=式 か I=式 で書きます');
  // 終わりに並ぶ LTspice の鍵。刻みの目安 (`tripdt`) は答えを変えないので落とす。
  const cut = whole.search(/ (?:rpar|cpar|tripdt|tripdv) ?=/i);
  const options = new Map(cut < 0 ? [] : optionsOf(whole.slice(cut + 1).replace(/ ?= ?/g, '=').split(' '), ['rpar', 'cpar', 'tripdt', 'tripdv'], scope));
  for (const key of ['tripdt', 'tripdv']) if (options.delete(key)) scope.drop(key);
  const written = scope.written(scope.expression(scope.restored(cut < 0 ? whole : whole.slice(0, cut))));
  const isVoltage = letter.toLowerCase() === 'v';
  return withParasites(name, [scope.node(a), scope.node(b)], options, !isVoltage, (from, to) => `${name} ${from} ${to} ${isVoltage ? 'V' : 'I'}=${written}`, scope);
};

/** 制御電源。`E` `G` は電圧で、`F` `H` は電圧源を流れる電流で動く。`E` `H` の出口は電圧、`G` `F` は電流。 */
const controlled: Reader = ({ name, words: [a, b, ...rest], text, scope }) => {
  if (a === undefined || b === undefined) return refuse('出口の節点が 2 つ要ります');
  const letter = name.charAt(0);
  const [byVoltage, isVoltage] = [letter === 'E' || letter === 'G', letter === 'E' || letter === 'H'];
  const [from, to] = [scope.node(a), scope.node(b)];
  const keyword = (/^(value|vol|cur|table|laplace|freq|chebyshev|and|nand|or|nor|pwl|delay)(?==|$|\(|\u0001)/i.exec(rest[0] ?? '')?.[1] ?? '').toLowerCase();
  if (keyword !== '' && !['value', 'vol', 'cur', 'table'].includes(keyword)) return refuse(`${keyword.toUpperCase()} の制御電源は受け取れません`);
  if (keyword !== '') {
    const tail = text.slice(text.toLowerCase().indexOf(` ${keyword}`) + keyword.length + 1).replace(/^ ?=? ?/, '');
    if (keyword !== 'table') return behaved(name, from, to, isVoltage, scope.written(scope.expression(scope.restored(tail))));
    // `TABLE {式} = (x,y) (x,y) …`。
    const [, body = '', points = ''] = /^(\u0001\d+\u0002) ?=? ?(.*)$/.exec(tail) ?? [];
    const numbers = points.split(/[\s(),]+/).filter((word) => word !== '').map(scope.number);
    if (body === '' || numbers.length < 4 || numbers.includes(null)) return refuse('TABLE は {式} = (x,y) (x,y) … の形で、点を 2 つ以上書きます');
    return behaved(name, from, to, isVoltage, scope.written(scope.expression(`table(${[scope.restored(body), ...numbers].join(',')})`)));
  }
  const isPoly = /^poly$/i.test(rest[0] ?? '');
  const inputs = isPoly ? Number(rest[1]) : 1;
  if (!Number.isInteger(inputs) || inputs < 1 || inputs > POLY_LIMITS.inputs) return refuse(`POLY の入力の数は 1〜${POLY_LIMITS.inputs} です (${safeToken(rest[1] ?? '')})`);
  const words = isPoly ? rest.slice(2) : rest;
  const width = inputs * (byVoltage ? 2 : 1);
  const [controls, numbers] = [words.slice(0, width), words.slice(width)];
  const gains = numbers.map(scope.number);
  const bad = gains.indexOf(null);
  if (bad >= 0) return refuse(`係数 ${safeToken(scope.restored(numbers[bad] ?? ''))} が数ではありません`);
  if (controls.length < width || gains.length === 0 || (!isPoly && gains.length > 1)) return refuse(byVoltage ? '出口の節点 2 つ、入口の節点 2 つ、利得の数で書きます' : '出口の節点 2 つ、電流を見る電圧源の名前、利得の数で書きます');
  if (gains.length > POLY_LIMITS.coefficients) return refuse(`POLY の係数は ${POLY_LIMITS.coefficients} 個までです`);
  if (inputs > 1 && gains.length === 1) return refuse('POLY の係数が足りません (入力が 2 つ以上なら、定数の次に 1 次の係数を並べます)');
  if (!isPoly) {
    const seen = byVoltage ? controls.map(scope.node).join(' ') : watchedBy(controls[0] ?? '', scope);
    return done(`${name} ${from} ${to} ${seen} ${gains[0]}`, ...(isVoltage ? [[from, to] as const] : []));
  }
  const seen = Array.from({ length: inputs }, (_, index) => (byVoltage
    ? across(scope.node(controls[index * 2] ?? ''), scope.node(controls[index * 2 + 1] ?? ''))
    : `i(${watchedBy(controls[index] ?? '', scope)})`));
  return behaved(name, from, to, isVoltage, polynomial(seen, gains as number[]));
};

/** 損失の無い伝送線路。 */
const line: Reader = ({ name, words, scope }) => {
  const options = optionsOf(words.slice(4), ['z0', 'td', 'f', 'nl'], scope);
  if (words.length < 5 || isOption(words[3]) || !options.has('z0') || options.has('td') === options.has('f')) return refuse('T は 節点 4 つと、Z0= と、TD= か F= で書きます');
  const nodes = words.slice(0, 4).map(scope.node);
  return done(`${name} ${nodes.join(' ')}${spell(options)}`, [nodes[0] ?? '0', nodes[2] ?? '0'], [nodes[1] ?? '0', nodes[3] ?? '0']);
};

const call: Reader = ({ name, words, scope }) => {
  // `SUB{A=1 B=2}` のように、渡す値を括弧に入れる書き方もある。
  const inside = words.flatMap((word) => Array.from(word.matchAll(/\u0001\d+\u0002/g), ([one]) => scope.restored(one).slice(1, -1)).filter((one) => /^\s*[a-z_]\w*\s*=(?!=)/i.test(one) && !word.includes('=')));
  const plain = words.filter((word) => !word.includes('=') && !/^params:$/i.test(word)).map((word) => word.replace(/\u0001\d+\u0002/g, '')).filter((word) => word !== '');
  const params = new Map<string, number>(inside.flatMap((one) => Array.from(scope.pairs(one))));
  for (const word of words.filter(isOption)) {
    const at = word.indexOf('=');
    const [key, value] = [word.slice(0, at).toLowerCase(), scope.number(word.slice(at + 1))];
    if (value === null || params.has(key)) return refuse(`${safeToken(scope.restored(word))} は 名前=数 の形ではありません`);
    params.set(key, value);
  }
  const written = plain.at(-1) ?? '';
  const nodes = plain.slice(0, -1);
  const child = scope.subckt(written, params);
  if (child === null) return refuse(`.subckt ${safeToken(written)} が、渡された字の中にありません`);
  if (child.pins.length !== nodes.length) return refuse(`.subckt ${safeToken(written)} の足は ${child.pins.length} 本です (${nodes.length} 本つないでいます)`);
  const spelled = nodes.map(scope.node);
  const at = (index: number): string => (index < 0 ? '0' : spelled[index] ?? '0');
  return { lines: [`${name} ${spelled.join(' ')} ${child.spelled}`], elements: child.elements, conducts: child.conducts.map(([a, b]) => [at(a), at(b)] as const) };
};

const READERS: Readonly<Record<string, Reader>> = {
  R: passive('R', ['tc1', 'tc2']), C: passive('C', ['ic', 'tc1', 'tc2']), L: passive('L', ['ic', 'tc1', 'tc2']), K: coupling,
  D: device('D'), Q: device('Q'), J: device('J'), M: device('M'), S: switching, W: switching, B: behavioural,
  V: source, I: source, E: controlled, F: controlled, G: controlled, H: controlled, T: line, X: call,
};
const REASONS: Readonly<Record<string, string>> = { A: 'コードモデル (A) は受け取れません', U: 'デジタルの素子 (U) は受け取れません', Z: 'IGBT の素子 (Z) は受け取れません' };

/** 素子 1 行 (注釈を落とし、続きの行をつなぎ、`{式}` を印に替えた物)。 */
export function readElement(text: string, scope: ElementScope): ElementRead {
  // `TC=1m,2u` は `TC1=1m TC2=2u` と同じ。
  const plain = text.replace(/ ?= ?/g, '=').replace(/ tc=([^\s,]+)(?: ?, ?([^\s,=]+))?/i, (_, one: string, two?: string) => ` tc1=${one}${two === undefined ? '' : ` tc2=${two}`}`);
  const [written = '', ...words] = plain.split(/[\s(),]+/).filter((word) => word !== '');
  const letter = written.charAt(0).toUpperCase();
  const reader = Object.hasOwn(READERS, letter) ? READERS[letter] : undefined;
  if (reader === undefined) return refuse(`${REASONS[letter] ?? `${safeToken(written)} は知らない素子です`} (受けるのは ${ELEMENT_LETTERS})`);
  try {
    return reader({ name: scope.element(written) ?? '', words, text, scope });
  } catch (error) {
    // 下請けの中で断った分は、もう行番号が付いている。
    throw error instanceof Refusal && !/^\d+ 行目: /.test(error.message) ? new Refusal(`${safeToken(written)}: ${error.message}`) : error;
  }
}
