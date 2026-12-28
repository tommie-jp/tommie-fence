import { safeToken } from '../errors.ts';
import { readSpiceNumber } from './givenModel.ts';

/**
 * 渡された `.subckt` の中の式を**自前で読み**、数にするか、こちらの字で書き直す (docs/simulate-limits.ja.md の段 C)。
 *
 * 書かれた式の字は ngspice に渡さない。知っている演算子と関数だけの木に直し、知らない名前は断る。
 * PSpice・LTspice・ngspice で**意味の違う書き方は推測しない** (`^` は累乗か排他的論理和か、方言で変わるので断る)。
 */
export type Expr =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'volts'; readonly plus: string; readonly minus: string | null }
  | { readonly kind: 'amps'; readonly source: string }
  | { readonly kind: 'call'; readonly name: string; readonly args: readonly Expr[] };

export class ExprProblem extends Error {}
const refuse = (message: string): never => {
  throw new ExprProblem(message);
};

/** 式 1 つの字数・括弧の深さ・木の大きさ (`.func` を開いた後も)。 */
export const EXPR_LIMITS = { chars: 8000, depth: 60, nodes: 4000 } as const;

const number = (value: number): Expr => ({ kind: 'number', value });
const call = (name: string, ...args: readonly Expr[]): Expr => ({ kind: 'call', name, args });

const DIGITS = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?[a-zµμ]*/i;
const NAME = /^[a-z_]\w*/i;
/** 長い綴りから先に試す。 */
const SYMBOLS = ['**', '^', '<=', '>=', '==', '!=', '<>', '&&', '||', '+', '-', '*', '/', '<', '>', '&', '|', '!', '~', '?', ':', '(', ')', ',', '='] as const;
/** 2 項の演算子。後ろの物ほど強く結ぶ。 */
const LEVELS: readonly (readonly string[])[] = [['||', '|'], ['&&', '&'], ['==', '!=', '<>'], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/']];
const BINARY: Readonly<Record<string, string>> = { '||': 'or', '|': 'or', '&&': 'and', '&': 'and', '==': 'eq', '!=': 'ne', '<>': 'ne', '<': 'lt', '>': 'gt', '<=': 'le', '>=': 'ge', '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' };

class Parser {
  #rest: string;
  #depth = 0;

  constructor(text: string) {
    if (text.length > EXPR_LIMITS.chars) refuse(`式が長すぎます (${EXPR_LIMITS.chars} 字まで)`);
    this.#rest = text;
  }

  #skip(): void {
    this.#rest = this.#rest.replace(/^\s+/, '');
  }
  #peek(): string | null {
    this.#skip();
    return SYMBOLS.find((symbol) => this.#rest.startsWith(symbol)) ?? null;
  }
  #take(symbol: string): boolean {
    if (this.#peek() !== symbol) return false;
    this.#rest = this.#rest.slice(symbol.length);
    return true;
  }
  #expect(symbol: string): void {
    if (!this.#take(symbol)) refuse(`式の ${this.#rest === '' ? '終わり' : safeToken(this.#rest.slice(0, 20))} に ${symbol} がありません`);
  }

  whole(): Expr {
    const read = this.#choice();
    this.#skip();
    return this.#rest === '' ? read : refuse(`式の ${safeToken(this.#rest.slice(0, 20))} を読めません`);
  }

  #deeper<T>(read: () => T): T {
    this.#depth += 1;
    if (this.#depth > EXPR_LIMITS.depth) refuse(`式の括弧が深すぎます (${EXPR_LIMITS.depth} 段まで)`);
    const value = read();
    this.#depth -= 1;
    return value;
  }

  #choice(): Expr {
    return this.#deeper(() => {
      const condition = this.#binary(0);
      if (!this.#take('?')) return condition;
      const yes = this.#choice();
      this.#expect(':');
      return call('if', condition, yes, this.#choice());
    });
  }

  #binary(level: number): Expr {
    const symbols = LEVELS[level];
    if (symbols === undefined) return this.#unary();
    let left = this.#binary(level + 1);
    for (;;) {
      const symbol = this.#peek();
      if (symbol === null || !symbols.includes(symbol)) return left;
      this.#take(symbol);
      left = call(BINARY[symbol] ?? '', left, this.#binary(level + 1));
    }
  }

  #unary(): Expr {
    return this.#deeper(() => {
      if (this.#take('-')) return call('neg', this.#unary());
      if (this.#take('+')) return this.#unary();
      if (this.#take('!') || this.#take('~')) return call('not', this.#unary());
      const base = this.#atom();
      // 累乗は右から結び、頭の − より強い。
      if (this.#take('**')) return call('pow', base, this.#unary());
      return this.#take('^') ? call('caret', base, this.#unary()) : base;
    });
  }

  #atom(): Expr {
    this.#skip();
    if (this.#take('(')) {
      const inner = this.#choice();
      this.#expect(')');
      return inner;
    }
    const digits = DIGITS.exec(this.#rest)?.[0];
    if (digits !== undefined) {
      this.#rest = this.#rest.slice(digits.length);
      const value = readSpiceNumber(digits);
      return value === null ? refuse(`${safeToken(digits)} は数ではありません`) : number(value);
    }
    const name = NAME.exec(this.#rest)?.[0].toLowerCase();
    if (name === undefined) return refuse(this.#rest === '' ? '式が途中で終わっています' : `式の ${safeToken(this.#rest.slice(0, 20))} を読めません`);
    this.#rest = this.#rest.slice(name.length);
    if (!this.#take('(')) return { kind: 'name', name };
    if (name === 'v' || name === 'i') return this.#probe(name);
    const args: Expr[] = [];
    if (this.#take(')')) return call(name);
    do args.push(this.#choice()); while (this.#take(','));
    this.#expect(')');
    return call(name, ...args);
  }

  /** `V(a)` `V(a,b)` `I(V1)`。節点の名前には記号も使われるので、括弧の中を字のまま取る。 */
  #probe(name: 'v' | 'i'): Expr {
    const end = this.#rest.indexOf(')');
    const inside = end < 0 ? '' : this.#rest.slice(0, end);
    const words = inside.split(',').map((word) => word.trim());
    if (words.some((word) => word === '' || /[\s(]/.test(word)) || words.length > (name === 'v' ? 2 : 1)) return refuse(`${name.toUpperCase()}(${safeToken(inside)}) を読めません`);
    this.#rest = this.#rest.slice(end + 1);
    return name === 'v' ? { kind: 'volts', plus: words[0] ?? '', minus: words[1] ?? null } : { kind: 'amps', source: words[0] ?? '' };
  }
}

export const parseExpr = (text: string): Expr => new Parser(text).whole();

/** 利用者の関数 (`.func`)。 */
export type UserFunction = { readonly params: readonly string[]; readonly body: Expr };
/** 名前の引き方。数に決まる名前と、`.func`。 */
export type Names = {
  readonly number: (name: string) => number | null;
  readonly func: (name: string) => UserFunction | null;
  /** 手間を数える口 (開いた木の大きさ)。多すぎれば、数える側が断る。 */
  readonly spend?: (work: number) => void;
  /** 補って読んだことを言う口。 */
  readonly say?: (message: string) => void;
};

const truth = (value: boolean): number => (value ? 1 : 0);
const clamp = (x: number, a: number, b: number): number => Math.min(Math.max(x, Math.min(a, b)), Math.max(a, b));
const LARGEST = 1e30;

/** 点を並べた表。端の外は端の値。 */
export function lookup(x: number, points: readonly number[]): number {
  const count = points.length / 2;
  const [xs, ys] = [(index: number) => points[index * 2] ?? 0, (index: number) => points[index * 2 + 1] ?? 0];
  if (x <= xs(0)) return ys(0);
  for (let index = 1; index < count; index += 1) {
    if (x <= xs(index)) return ys(index - 1) + (ys(index) - ys(index - 1)) * (x - xs(index - 1)) / (xs(index) - xs(index - 1));
  }
  return ys(count - 1);
}

type Known = {
  /** 引数の数 (下限と上限)。 */
  readonly arity: readonly [number, number];
  readonly value: (...args: readonly number[]) => number;
  /** ngspice の `B` 素子に書く字。 */
  readonly text: (...args: readonly string[]) => string;
};
const plain = (name: string, value: (x: number) => number): Known => ({ arity: [1, 1], value, text: (x) => `${name}(${x})` });
const infix = (symbol: string, value: (a: number, b: number) => number): Known => ({ arity: [2, 2], value, text: (a, b) => `(${a}${symbol}${b})` });
/** 条件は 1 か 0 にしてから使う。比べる演算子は、そのまま条件に書ける。 */
const choose = (condition: string, yes: string, no: string): string => `(${condition} ? ${yes} : ${no})`;
const compare = (symbol: string, value: (a: number, b: number) => boolean): Known => ({ arity: [2, 2], value: (a, b) => truth(value(a, b)), text: (a, b) => choose(`(${a})${symbol}(${b})`, '1', '0') });
/** 書いた字が、正の数か。 */
const isPositive = (text: string): boolean => /^\d/.test(text) && Number(text) > 0;
const isWritten = (text: string): boolean => Number.isFinite(Number(text.replace(/^\((.*)\)$/, '$1')));
const smaller = (a: string, b: string): string => (isWritten(a) && isWritten(b) ? (valueOf(a) <= valueOf(b) ? a : b) : `min(${a},${b})`);
const larger = (a: string, b: string): string => (isWritten(a) && isWritten(b) ? (valueOf(a) >= valueOf(b) ? a : b) : `max(${a},${b})`);
const valueOf = (text: string): number => Number(text.replace(/^\((.*)\)$/, '$1'));
/** 大きさの累乗。整数乗でないと 0 での傾きが無限になり、0 から始める動作点が解けないので、ごく小さい数で止める。 */
const power = (a: string, b: string): string => (isPositive(a) ? `exp((${Math.log(Number(a))})*${b})` : /^\d+$/.test(b) ? `pow(abs(${a}),${b})` : `pow(max(abs(${a}),1e-30),${b})`);
const signedPower = (a: string, b: string): string => (isPositive(a) ? power(a, b) : choose(`(${a})<0`, `(-${power(a, b)})`, power(a, b)));
const isTrue = (x: string): string => `(${x})!=0`;

const KNOWN: Readonly<Record<string, Known>> = {
  add: infix('+', (a, b) => a + b), sub: infix('-', (a, b) => a - b), mul: infix('*', (a, b) => a * b), div: infix('/', (a, b) => a / b),
  neg: { arity: [1, 1], value: (x) => -x, text: (x) => `(-${x})` },
  lt: compare('<', (a, b) => a < b), gt: compare('>', (a, b) => a > b), le: compare('<=', (a, b) => a <= b), ge: compare('>=', (a, b) => a >= b),
  eq: compare('==', (a, b) => a === b), ne: compare('!=', (a, b) => a !== b),
  not: { arity: [1, 1], value: (x) => truth(x === 0), text: (x) => choose(isTrue(x), '0', '1') },
  and: { arity: [2, 2], value: (a, b) => truth(a !== 0 && b !== 0), text: (a, b) => choose(isTrue(a), choose(isTrue(b), '1', '0'), '0') },
  or: { arity: [2, 2], value: (a, b) => truth(a !== 0 || b !== 0), text: (a, b) => choose(isTrue(a), '1', choose(isTrue(b), '1', '0')) },
  xor: { arity: [2, 2], value: (a, b) => truth((a !== 0) !== (b !== 0)), text: (a, b) => choose(isTrue(a), choose(isTrue(b), '0', '1'), choose(isTrue(b), '1', '0')) },
  if: { arity: [3, 3], value: (c, a, b) => (c !== 0 ? a : b), text: (c, a, b) => choose(isTrue(c), a, b) },
  abs: plain('abs', Math.abs), sqrt: plain('sqrt', Math.sqrt), exp: plain('exp', Math.exp),
  ln: plain('ln', Math.log), log: plain('ln', Math.log), log10: plain('log10', Math.log10),
  sin: plain('sin', Math.sin), cos: plain('cos', Math.cos), tan: plain('tan', Math.tan),
  asin: plain('asin', Math.asin), acos: plain('acos', Math.acos), atan: plain('atan', Math.atan),
  sinh: plain('sinh', Math.sinh), cosh: plain('cosh', Math.cosh), tanh: plain('tanh', Math.tanh),
  floor: plain('floor', Math.floor), ceil: plain('ceil', Math.ceil),
  sgn: { arity: [1, 1], value: Math.sign, text: (x) => choose(`(${x})>0`, '1', choose(`(${x})<0`, '-1', '0')) },
  min: { arity: [2, 2], value: Math.min, text: (a, b) => `min(${a},${b})` },
  max: { arity: [2, 2], value: Math.max, text: (a, b) => `max(${a},${b})` },
  // ngspice の pow は、負の数の奇数乗でも符号を落とす (44・45 で回した)。整数乗と分かる所は、符号をこちらで付ける。
  pow: { arity: [2, 2], value: (a, b) => a ** b, text: (a, b) => (/^\(?-?\d*[13579]\)?$/.test(b) ? signedPower(a, b) : power(a, b)) },
  pwr: { arity: [2, 2], value: (a, b) => Math.abs(a) ** b, text: power },
  pwrs: { arity: [2, 2], value: (a, b) => Math.sign(a) * Math.abs(a) ** b, text: (a, b) => signedPower(a, b) },
  limit: { arity: [3, 3], value: clamp, text: (x, a, b) => `min(max(${x},${smaller(a, b)}),${larger(a, b)})` },
  // 段は 0 で 0 (PSpice の STP・LTspice の u)。
  u: { arity: [1, 1], value: (x) => truth(x > 0), text: (x) => choose(`(${x})>0`, '1', '0') },
  uramp: { arity: [1, 1], value: (x) => Math.max(x, 0), text: (x) => `max(${x},0)` },
  hypot: { arity: [2, 2], value: Math.hypot, text: (a, b) => `sqrt(${a}*${a}+${b}*${b})` },
  atan2: {
    arity: [2, 2], value: Math.atan2,
    text: (y, x) => choose(`(${x})>0`, `atan(${y}/${x})`, choose(`(${x})<0`, `(atan(${y}/${x})+${choose(`(${y})<0`, `(${-Math.PI})`, String(Math.PI))})`, choose(`(${y})>0`, String(Math.PI / 2), choose(`(${y})<0`, `(${-Math.PI / 2})`, '0')))),
  },
  int: { arity: [1, 1], value: Math.trunc, text: (x) => choose(`(${x})<0`, `ceil(${x})`, `floor(${x})`) },
  buf: { arity: [1, 1], value: (x) => truth(x > 0.5), text: (x) => choose(`(${x})>0.5`, '1', '0') },
  inv: { arity: [1, 1], value: (x) => truth(x <= 0.5), text: (x) => choose(`(${x})>0.5`, '0', '1') },
  table: { arity: [5, 401], value: (x, ...points) => lookup(x, points), text: (x, ...points) => `pwl(min(max(${x},${points[0]}),${points.at(-2)}),${points.join(',')})` },
};
const SAME: Readonly<Record<string, string>> = { stp: 'u', arctan: 'atan', arcsin: 'asin', arccos: 'acos', tbl: 'table', pwl: 'table' };
/** 0 か 1 にしかならない式か。 */
const isLogic = (expr: Expr): boolean => expr.kind === 'call' && ['lt', 'gt', 'le', 'ge', 'eq', 'ne', 'not', 'and', 'or', 'xor', 'u', 'buf', 'inv'].includes(expr.name);
/** 値の決まっている名前。 */
const CONSTANTS: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E };
/** 計算の途中で変わる名前 → ngspice の `B` 素子での綴り。 */
const MOVING: Readonly<Record<string, string>> = { time: 'time', temp: 'temper', temper: 'temper' };
/** 意味は分かるが、同じ物を作れない関数。 */
const REASONS: Readonly<Record<string, string>> = {
  ddt: '微分', d: '微分', sdt: '積分', idt: '積分', idtmod: '積分', laplace: 'ラプラス変換', delay: '遅れ', absdelay: '遅れ', rand: '乱数', random: '乱数', gauss: '乱数', agauss: '乱数', aunif: '乱数', unif: '乱数', mc: '乱数', flat: '乱数', white: '乱数',
};
export const functionNames = (): readonly string[] => ['v', 'i', ...Object.keys(KNOWN).filter((name) => !['add', 'sub', 'mul', 'div', 'neg', 'lt', 'gt', 'le', 'ge', 'eq', 'ne', 'not', 'and', 'or', 'xor'].includes(name)), 'stp', 'pwl'];

/** 名前と `.func` を開き、数になる所は数にする。 */
export function resolveExpr(written: Expr, names: Names): Expr {
  let size = 0;
  const walk = (expr: Expr, own: ReadonlyMap<string, Expr>, calling: readonly string[]): Expr => {
    size += 1;
    if (size > EXPR_LIMITS.nodes) return refuse('式が大きすぎます (.func を開いた後)');
    if (expr.kind === 'name') {
      const given = own.get(expr.name);
      if (given !== undefined) return given;
      const value = names.number(expr.name) ?? (Object.hasOwn(CONSTANTS, expr.name) ? CONSTANTS[expr.name] ?? null : null);
      if (value !== null) return number(value);
      return Object.hasOwn(MOVING, expr.name) ? expr : refuse(`${safeToken(expr.name)} という名前の数が決まっていません (.param で決めます)`);
    }
    if (expr.kind !== 'call') return expr;
    const args = expr.args.map((arg) => walk(arg, own, calling));
    const mine = names.func(expr.name);
    if (mine !== null) {
      if (calling.includes(expr.name)) return refuse(`.func ${safeToken(expr.name)} が、自分を呼んでいます`);
      if (mine.params.length !== args.length) return refuse(`.func ${safeToken(expr.name)} の引数は ${mine.params.length} 個です`);
      return walk(mine.body, new Map(mine.params.map((name, index) => [name, args[index] as Expr])), [...calling, expr.name]);
    }
    const name = expr.name === 'caret' ? caret(args[0], args[1]) : SAME[expr.name] ?? expr.name;
    const known = Object.hasOwn(KNOWN, name) ? KNOWN[name] : undefined;
    if (known === undefined) {
      const reason = Object.hasOwn(REASONS, name) ? REASONS[name] : undefined;
      return refuse(reason === undefined ? `知らない関数です: ${safeToken(expr.name)} (受けるのは ${functionNames().join(' / ')} と .func)` : `${safeToken(expr.name)} (${reason}) は受け取れません`);
    }
    if (args.length < known.arity[0] || args.length > known.arity[1]) return refuse(`${safeToken(expr.name)} の引数の数が違います`);
    if (name === 'table') checkTable(args.slice(1));
    const values = args.flatMap((arg) => (arg.kind === 'number' ? [arg.value] : []));
    return values.length === args.length ? number(finite(known.value(...values))) : { kind: 'call', name, args };
  };
  /** `^` は、ngspice では累乗、LTspice と PSpice では排他的論理和。**両方が比べた結果なら排他的論理和、右が 0 と 1 のほかの数なら累乗としか読めない。** */
  const caret = (left: Expr | undefined, right: Expr | undefined): string => {
    if (left !== undefined && right !== undefined && isLogic(left) && isLogic(right)) return 'xor';
    if (right?.kind !== 'number' || right.value === 0 || right.value === 1) return refuse('^ は、方言によって累乗か排他的論理和かが変わるので受け取れません (累乗なら ** か pow(x,y) と書きます)');
    names.say?.('^ は累乗として読みました');
    return 'pow';
  };
  const opened = walk(written, new Map(), []);
  names.spend?.(size);
  return opened;
}

function finite(value: number): number {
  return Number.isFinite(value) && Math.abs(value) <= LARGEST ? value : refuse('式の答えが数になりません (0 で割っているか、大きすぎます)');
}

/** 表の点は、数だけで、小さい順。 */
function checkTable(points: readonly Expr[]): void {
  if (points.length % 2 !== 0) refuse('table の点は、x と y の組で並べます');
  let last = Number.NEGATIVE_INFINITY;
  points.forEach((point, index) => {
    if (point.kind !== 'number') refuse('table の点は数で書きます');
    else if (index % 2 === 0) {
      if (point.value <= last) refuse('table の x は小さい順に並べます');
      last = point.value;
    }
  });
}

/** 電圧と電流の読み方。知らない節点・電圧源なら、呼ぶ側が断る。 */
export type Probes = { readonly volts: (plus: string, minus: string | null) => string; readonly amps: (source: string) => string };

/** 数を、式の中に書く字にする。負の数は括弧で包む。 */
const digits = (value: number): string => (value < 0 || Object.is(value, -0) ? `(${value})` : String(value));

/** `B` 素子の式の字。`limit` を越えたら断る (同じ引数を 2 度書く関数があり、入れ子で字が増える)。 */
export function writeExpr(expr: Expr, probes: Probes, limit: number): string {
  const write = (one: Expr): string => {
    const text = one.kind === 'number' ? digits(one.value)
      : one.kind === 'name' ? MOVING[one.name] ?? refuse(`${safeToken(one.name)} を読めません`)
        : one.kind === 'volts' ? probes.volts(one.plus, one.minus)
          : one.kind === 'amps' ? probes.amps(one.source)
            : (KNOWN[one.name] as Known).text(...one.args.map(write));
    return text.length > limit ? refuse(`式が大きすぎます (開いた後で ${limit} 字まで)`) : text;
  };
  return write(expr);
}

/** 木を数で計算する (試験が、ngspice の答えと突き合わせる)。 */
export function evaluateExpr(expr: Expr, volts: (plus: string, minus: string | null) => number): number {
  if (expr.kind === 'number') return expr.value;
  if (expr.kind === 'volts') return volts(expr.plus, expr.minus);
  if (expr.kind === 'call') return (KNOWN[expr.name] as Known).value(...expr.args.map((arg) => evaluateExpr(arg, volts)));
  return refuse('計算できない式です');
}
