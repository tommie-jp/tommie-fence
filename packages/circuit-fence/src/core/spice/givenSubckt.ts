import { safeToken } from '../errors.ts';
import { readGivenModel, readSpiceNumber } from './givenModel.ts';
import { Refusal, readElement, refuse } from './subcktElements.ts';
import type { Child, ElementScope, SubcktModel } from './subcktElements.ts';
import { ExprProblem, parseExpr, resolveExpr, writeExpr } from './subcktExpr.ts';
import type { Expr, Names, UserFunction } from './subcktExpr.ts';

/**
 * 渡された `.subckt` を読む (fence-mcp の docs/simulate-limits.ja.md の段 B と C)。**字はそのまま ngspice に届けない。**
 *
 * `.model` と同じく、通す物の一覧で守る: 知っている頭の字の素子だけを読み、節点・素子・モデルの名前はこちらで付け直し、値は数に、
 * 式は木に読み直す。渡した人の字は、組み直した行のどこにも残らない。**知らない行は飛ばさず、行番号と理由を言って断る**
 * (飛ばすと別の回路の答えになる)。使わない定義 (同じファイルのほかの部品) だけは、読まずに数を言う。
 *
 * 公開版でも読むので、**どの手間にも上限がある**: 字数・1 文の長さ・入れ子・広げた後の素子の数・書き出す字数。
 */
export type GivenSubckt = {
  /** 渡した人が付けた鍵 (図から指す名前)。 */
  readonly name: string;
  /** `.subckt` に書かれた足の名前。並びのまま。 */
  readonly pins: readonly string[];
  /** 組み直した中身 (`.subckt` と `.ends` は付けない)。名前の中の `%` は、呼ぶ側が番号に替える。 */
  readonly body: readonly string[];
  /** 一緒に要る、中のモデルと下請けの `.subckt`。 */
  readonly extra: readonly string[];
  /** 入れ子を広げた後の素子の数。 */
  readonly elements: number;
  /** 直流で導通する足の組 (足の番号)。`-1` は GND。 */
  readonly conducts: readonly (readonly [number, number])[];
  readonly dropped: readonly string[];
  /** 読み方で補ったこと。 */
  readonly said: readonly string[];
  /** 値の中で温度を使っているか (使っていれば、読んだときの温度で決まっている)。 */
  readonly heated: boolean;
  /** 同じ字の中にあって、使わなかった `.subckt` の数。 */
  readonly unused: number;
};
export type GivenSubcktRead = { readonly ok: true; readonly subckt: GivenSubckt } | { readonly ok: false; readonly message: string };

/**
 * 字数・1 文の字数・入れ子の深さ・広げた後の素子の数 (1 枚の図の全部を足した数にも使う)・足の数・書き出す字数・式 1 つの字数・
 * 式を読む手間 (読み直した字数と、開いた木の大きさの合計)。
 * 節点は、素子の数の上限で頭打ちになる。
 */
export const SUBCKT_LIMITS = { chars: 64_000, statement: 8000, depth: 8, elements: 2000, pins: 64, written: 200_000, expression: 20_000, work: 2_000_000 } as const;

/** `.subckt` の字か (`.model` だけの字と見分ける)。 */
export const isSubcktText = (text: string): boolean => /^[ \t]*\.subckt\b/im.test(text);

type Line = { readonly at: number; readonly text: string };

/** 断る文に、行番号を付ける。式の誤りも、ここで断る文になる。 */
function atLine<T>(at: number, read: () => T): T {
  try {
    return read();
  } catch (error) {
    if (!(error instanceof Refusal || error instanceof ExprProblem)) throw error;
    throw new Refusal(/^\d+ 行目: /.test(error.message) ? error.message : `${at} 行目: ${error.message}`);
  }
}

/** 注釈を落とし、`+` で続く行をつなぐ。行番号は、文の始まりの行。 */
function linesOf(text: string): readonly Line[] {
  const lines: { at: number; parts: string[]; length: number }[] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, index) => atLine(index + 1, () => {
    // 空白を先に 1 つにまとめる (長い空白の並びで、下の正規表現の手間が 2 乗に増えないように)。
    const body = raw.replace(/\s+/g, ' ').replace(/;.*$/, '').replace(/ \$ .*$/, '').trim();
    if (body === '' || body.startsWith('*')) return;
    if (/\p{Cc}/u.test(body)) refuse('制御文字があります');
    const last = lines.at(-1);
    const isMore = body.startsWith('+');
    if (isMore && last === undefined) refuse('+ で始まる行の前に、続ける文がありません');
    const [target, piece] = isMore && last !== undefined ? [last, body.slice(1).trim()] : [{ at: index + 1, parts: [], length: 0 }, body];
    if (target !== last) lines.push(target);
    target.parts.push(piece);
    target.length += piece.length + 1;
    if (target.length > SUBCKT_LIMITS.statement) refuse(`1 つの文が長すぎます (${SUBCKT_LIMITS.statement} 字まで)`);
  }));
  return lines.map(({ at, parts }) => ({ at, text: parts.join(' ') }));
}

/** `{式}` と `'式'` を印に替えた文と、その中身。空白やコンマで分けても、式がばらけない。 */
type Marked = { readonly text: string; readonly chunks: readonly string[] };

function mark(text: string): Marked {
  const chunks: string[] = [];
  let out = '';
  let from = 0;
  let depth = 0;
  let quoted = false;
  const close = (end: number): void => {
    chunks.push(text.slice(from, end));
    out += `\u0001${chunks.length - 1}\u0002`;
    from = end + 1;
  };
  for (let index = 0; index < text.length; index += 1) {
    const one = text[index];
    if (one === '"' || one === '`') refuse('字の値 (" ") は受け取れません');
    if (one === "'" && depth === 0) {
      if (quoted) close(index);
      else {
        out += text.slice(from, index);
        from = index + 1;
      }
      quoted = !quoted;
    } else if (one === '{' && !quoted) {
      if (depth === 0) {
        out += text.slice(from, index);
        from = index + 1;
      }
      depth += 1;
    } else if (one === '}' && !quoted) {
      depth -= 1;
      if (depth < 0) refuse('} に対応する { がありません');
      if (depth === 0) close(index);
    }
  }
  if (depth !== 0 || quoted) refuse("{ } か ' ' が閉じていません");
  return { text: out + text.slice(from), chunks };
}

/** 印を、丸括弧で包んだ式の字に戻す。式の中の `{ }` も丸括弧と同じ。 */
const restore = (text: string, chunks: readonly string[]): string =>
  text.replace(/\u0001(\d+)\u0002/g, (_, index: string) => `(${chunks[Number(index)] ?? ''})`).replaceAll('{', '(').replaceAll('}', ')');

type Raw = { readonly at: number; readonly text: string };
type Definition = {
  readonly at: number;
  readonly name: string;
  readonly pins: readonly string[];
  /** 呼ぶ側が値を渡せる名前 (`.subckt` の行に書いた物)。 */
  readonly open: ReadonlySet<string>;
  readonly parent: Definition | null;
  readonly params: Map<string, Raw>;
  readonly funcs: Map<string, { readonly at: number; readonly params: readonly string[]; readonly text: string }>;
  readonly models: Map<string, Line>;
  readonly children: Map<string, Definition>;
  readonly rows: Line[];
};
const emptyDefinition = (at: number, name: string, parent: Definition | null, pins: readonly string[] = [], params: ReadonlyMap<string, Raw> = new Map()): Definition =>
  ({ at, name, pins, open: new Set(params.keys()), parent, params: new Map(params), funcs: new Map(), models: new Map(), children: new Map(), rows: [] });

/** `鍵=値` の並び。値は字のまま (後ろに書いた名前も使えるので、計算は後)。 */
function pairsOf(text: string, at: number): ReadonlyMap<string, Raw> {
  const marked = mark(text);
  const found = new Map<string, Raw>();
  const heads = [...marked.text.matchAll(/(?<![\w.])([a-z_]\w*) ?=(?!=)/gi)];
  if (heads.length === 0 || marked.text.slice(0, heads[0]?.index).trim() !== '') refuse(`${safeToken(text)} は 名前=値 の形ではありません`);
  heads.forEach((head, index) => {
    const [name, start] = [(head[1] ?? '').toLowerCase(), head.index + head[0].length];
    const value = restore(marked.text.slice(start, heads[index + 1]?.index), marked.chunks).replace(/[\s,]+$/, '').trim();
    if (value === '') refuse(`${safeToken(name)} の値がありません`);
    if (found.has(name)) refuse(`${safeToken(name)} が 2 つあります`);
    found.set(name, { at, text: value });
  });
  return found;
}

/** `.subckt` の行の、足と既定値。 */
function definitionOf({ at, text }: Line, parent: Definition | null): Definition {
  const words = mark(text).text.split(' ').slice(1);
  const [name = '', ...rest] = words;
  // 足の並びは、`PARAMS:` か、最初の `鍵=` の手前まで。
  const isEnd = (word: string, index: number): boolean => word.startsWith('\u0001') ||  /^(params|optional|text):/i.test(word) || word.includes('=') || (rest[index + 1] ?? '').startsWith('=');
  const count = rest.findIndex(isEnd);
  const pins = count < 0 ? rest : rest.slice(0, count);
  if (name === '' || pins.length === 0) refuse('.subckt 名前 足 足 … の形で書きます');
  if (/^(optional|text):/i.test(rest[count] ?? '')) refuse(`.subckt の行の ${safeToken(rest[count] ?? '')} は受け取れません`);
  if (pins.length > SUBCKT_LIMITS.pins) refuse(`足が多すぎます (${SUBCKT_LIMITS.pins} 本まで)`);
  if (new Set(pins.map((pin) => pin.toLowerCase())).size < pins.length) refuse('同じ名前の足が 2 本あります');
  if (pins.includes('0')) refuse('0 は全体の基準の名前なので、足の名前にできません');
  // 足の名前は語なので、字の始めから数えた所が、既定値の始まり。
  const tail = count < 0 ? '' : text.split(' ').slice(count + 2).join(' ').replace(/^params: ?/i, '').replace(/^\{(.*)\}$/, '$1');
  return emptyDefinition(at, name, parent, pins, tail === '' ? new Map() : pairsOf(tail, at));
}

/** 文を、定義ごとに分ける。中身はまだ読まない (後ろの行のモデルや `.param` も使えるので)。いちばん外は、名前の無い定義。 */
function split(lines: readonly Line[]): Definition {
  const root = emptyDefinition(0, '', null);
  let open = root;
  for (const line of lines) {
    const { at, text } = line;
    atLine(at, () => {
      // `.ends*****` のように、注釈がくっついている物がある。
      const word = (/^(?:\.[a-z]+(?=\*)|\S+)/i.exec(text)?.[0] ?? '').toLowerCase();
      const rest = text.slice(word.length).trim().replace(/^\*.*$/, '');
      const once = <T>(into: Map<string, T>, name: string, value: T): void => {
        if (into.has(name.toLowerCase())) refuse(`${word} の ${safeToken(name)} が 2 つあります`);
        into.set(name.toLowerCase(), value);
      };
      if (word === '.subckt') {
        const made = definitionOf(line, open);
        if (depthOf(made) > SUBCKT_LIMITS.depth) refuse(`.subckt の中の .subckt が深すぎます (${SUBCKT_LIMITS.depth} 段まで)`);
        once(open.children, made.name, made);
        open = made;
      } else if (word === '.ends') {
        if (open.parent === null) return refuse('.ends に対応する .subckt がありません');
        // 名前の書き間違いは、配られているファイルにもある。入れ子の中では、どれの終わりか決まらないので断る。
        if (rest !== '' && rest.toLowerCase() !== open.name.toLowerCase() && open.parent !== root) refuse(`.ends ${safeToken(rest)} が、.subckt ${safeToken(open.name)} と合いません`);
        open = open.parent;
      } else if (word === '.param' || word === '.params' || word === '.parameter') {
        for (const [name, value] of pairsOf(rest, at)) once(open.params, name, value);
      } else if (word === '.func' || word === '.function') {
        const [, name = '', params = '', body = ''] = /^([a-z_]\w*) ?\(([^()]*)\) ?=? ?(.+)$/i.exec(rest) ?? [];
        const names = params.split(',').map((one) => one.trim().toLowerCase()).filter((one) => one !== '');
        if (name === '' || names.some((one) => !/^[a-z_]\w*$/.test(one))) refuse('.func 名前(引数, …) {式} の形で書きます');
        const marked = mark(body);
        once(open.funcs, name, { at, params: names, text: restore(marked.text, marked.chunks) });
      } else if (word === '.model') {
        const name = /^[^\s()]+/.exec(rest)?.[0] ?? '';
        // まったく同じ文が 2 度あるのは、写したときの重なり。
        if (open.models.get(name.toLowerCase())?.text !== text) once(open.models, name, line);
      } else if (word === '.nodeset') {
        // 解き始めの目安。答えは変わらない。
      } else if (word === '.end' || word === '.backanno') {
        if (rest !== '') refuse(`${word} の後ろに字があります`);
      } else if (word.startsWith('.')) {
        refuse(`${safeToken(word)} は受け取れません (受けるのは .subckt / .ends / .model / .param / .func と、素子の行だけです)`);
      } else if (open === root) {
        refuse(`.subckt の外に素子があります (${safeToken(text)})`);
      } else open.rows.push(line);
      return undefined;
    });
  }
  if (open !== root) atLine(open.at, () => refuse(`.subckt ${safeToken(open.name)} に .ends がありません`));
  return root;
}

const depthOf = (definition: Definition): number => (definition.parent === null ? 0 : 1 + depthOf(definition.parent));

/** 図から指す `.subckt`。鍵と同じ名前の物。1 つしか無ければ、名前が違ってもそれ。 */
function topOf({ children }: Definition, name: string): Definition {
  const all = [...children.values()];
  return children.get(name.toLowerCase()) ?? (all.length === 1 ? all[0] : undefined)
    ?? refuse(`${safeToken(name)} という名前の .subckt がありません (あるのは ${all.slice(0, 20).map((one) => safeToken(one.name)).join(' / ')}${all.length > 20 ? ' など' : ''})`);
}

const SWITCH_KEYS: Readonly<Record<string, readonly string[]>> = {
  SW: ['vt', 'vh', 'ron', 'roff'], CSW: ['it', 'ih', 'ron', 'roff'], VSWITCH: ['von', 'voff', 'ron', 'roff'], ISWITCH: ['ion', 'ioff', 'ron', 'roff'],
  R: ['r', 'tc1', 'tc2'], C: ['c', 'tc1', 'tc2'], L: ['l', 'tc1', 'tc2'],
};
const PLAIN_KINDS: Readonly<Record<string, string>> = { RES: 'R', CAP: 'C', IND: 'L' };

/** ngspice のモデルに無く、素子に書くか、こちらで開く鍵。 */
const ASIDE: Readonly<Record<string, readonly string[]>> = { NMOS: ['l', 'w', 'rg'], PMOS: ['l', 'w', 'rg'], D: ['ron', 'roff', 'vfwd', 'vrev', 'rrev'] };

/** `.model` の文から、脇へ分ける鍵を抜く。 */
function setAside(kind: string, text: string): readonly [ReadonlyMap<string, number>, string] {
  const keys = ASIDE[kind] ?? [];
  const found = new Map<string, number>();
  const rest = text.replace(/ ?= ?/g, '=').replace(/(?<![\w.])([a-z]+)=([^\s,()]+)/gi, (whole, name: string, value: string) => {
    const [key, number] = [name.toLowerCase(), readSpiceNumber(value)];
    if (!keys.includes(key) || number === null || found.has(key)) return whole;
    found.set(key, number);
    return '';
  });
  return [found, rest];
}

/** 渡された値で開いた、定義 1 つ分の名前の引き方。親は、字の上で囲んでいる定義。 */
class Scope implements Names {
  /** 値の中の温度 (℃)。引かれたら `heated` が立つ。 */
  readonly reader: { readonly celsius: number; heated: boolean; work: number; readonly said: Set<string> };
  readonly #values = new Map<string, number>();
  readonly #busy = new Set<string>();
  readonly #funcs = new Map<string, UserFunction>();
  readonly definition: Definition;
  readonly parent: Scope | null;
  readonly given: ReadonlyMap<string, number>;

  constructor(definition: Definition, parent: Scope | null, given: ReadonlyMap<string, number>, reader = parent?.reader ?? { celsius: 27, heated: false, work: 0, said: new Set<string>() }) {
    this.reader = reader;
    this.definition = definition;
    this.parent = parent;
    this.given = given;
  }

  number = (name: string): number | null => {
    const known = this.given.get(name) ?? this.#values.get(name);
    if (known !== undefined) return known;
    const raw = this.definition.params.get(name);
    if (raw === undefined) return this.parent?.number(name) ?? null;
    if (this.#busy.has(name)) return refuse(`.param の ${safeToken(name)} が、自分の値を使っています`);
    // 何百段もつながった名前で、呼び出しを積み上げない。
    if (this.#busy.size > 100) return refuse('.param のつながりが深すぎます');
    this.#busy.add(name);
    const value = atLine(raw.at, () => this.constant(raw.text));
    this.#busy.delete(name);
    this.#values.set(name, value);
    return value;
  };

  func = (name: string): UserFunction | null => {
    const known = this.#funcs.get(name);
    if (known !== undefined) return known;
    const raw = this.definition.funcs.get(name);
    if (raw === undefined) return this.parent?.func(name) ?? null;
    const made = atLine(raw.at, () => ({ params: raw.params, body: parseExpr(raw.text) }));
    this.#funcs.set(name, made);
    return made;
  };

  say = (message: string): void => void this.reader.said.add(message);

  spend = (work: number): void => {
    this.reader.work += work;
    if (this.reader.work > SUBCKT_LIMITS.work) refuse('式が多すぎます (入れ子と .func を開いた後)');
  };

  #parse(text: string): Expr {
    this.spend(text.length);
    return parseExpr(text);
  }

  expression(text: string): Expr {
    return resolveExpr(this.#parse(text), this);
  }

  constant(text: string): number {
    const plain = readSpiceNumber(text);
    if (plain !== null) return plain;
    return this.settled(text) ?? refuse(`${safeToken(text)} は数に決まりません`);
  }

  /** 式を数にする。温度は、読んでいる温度に決める。電圧や時刻で動く式なら null。 */
  settled(text: string): number | null {
    const heat: Names = {
      func: this.func, say: this.say, spend: this.spend,
      number: (name) => {
        const known = this.number(name);
        if (known !== null || (name !== 'temp' && name !== 'temper')) return known;
        this.reader.heated = true;
        return this.reader.celsius;
      },
    };
    const read = resolveExpr(this.#parse(text), heat);
    return read.kind === 'number' ? read.value : null;
  }

  /** 名前のある所の定義と、その引き方。 */
  child(name: string): { readonly definition: Definition; readonly scope: Scope } | null {
    const definition = this.definition.children.get(name);
    return definition === undefined ? this.parent?.child(name) ?? null : { definition, scope: this };
  }
  model(name: string): { readonly line: Line; readonly scope: Scope } | null {
    const line = this.definition.models.get(name);
    return line === undefined ? this.parent?.model(name) ?? null : { line, scope: this };
  }
}

type Built = Child & { readonly body: readonly string[] };

/** つながる節点をまとめる。 */
function groups(pairs: readonly (readonly [string, string])[]): (node: string) => string {
  const parent = new Map<string, string>();
  const find = (node: string): string => {
    let root = node;
    for (let up = parent.get(root); up !== undefined && up !== root; up = parent.get(root)) root = up;
    parent.set(node, root);
    return root;
  };
  for (const [a, b] of pairs) parent.set(find(a), find(b));
  return find;
}

/** 使う `.subckt` を、下請けから順に組み直す。渡す値が違えば、別の `.subckt` になる。 */
class Builder {
  readonly extra: string[] = [];
  readonly dropped = new Set<string>();
  readonly used = new Set<Definition>();
  readonly #built = new Map<Scope, Map<string, Built>>();
  readonly #models = new Map<Scope, Map<string, SubcktModel>>();
  readonly #spelled = new Map<string, string>();
  #count = 0;
  #written = 0;

  #grow(lines: readonly string[]): void {
    this.#written += lines.reduce((sum, line) => sum + line.length + 1, 0);
    if (this.#written > SUBCKT_LIMITS.written) refuse(`組み直した字が長すぎます (${SUBCKT_LIMITS.written} 字まで)`);
  }

  /** 中のモデルの名前。使った物だけを、同じ中身は 1 度だけ書く。 */
  #modelName({ kind, params }: SubcktModel): string {
    const text = `${kind} (${params})`;
    const known = this.#spelled.get(text);
    if (known !== undefined) return known;
    const name = `GX_%_M${this.#spelled.size + 1}`;
    this.#spelled.set(text, name);
    const line = `.model ${name} ${text}`;
    this.#grow([line]);
    this.extra.push(line);
    return name;
  }

  #model(from: Scope, name: string): SubcktModel | null {
    const found = from.model(name);
    if (found === null) return null;
    const known = this.#models.get(found.scope) ?? new Map<string, SubcktModel>();
    this.#models.set(found.scope, known);
    const read = known.get(name) ?? atLine(found.line.at, () => this.#readModel(found.line.text, found.scope));
    known.set(name, read);
    return read;
  }

  /** 中の `.model`。通す種類と鍵は、単独で渡す `.model` と同じ。加えて、スイッチと、抵抗・容量・コイルの倍率。 */
  #readModel(written: string, scope: Scope): SubcktModel {
    const { text, chunks } = mark(written);
    const [, name = '', word = '', rest = ''] = /^\.model ([^\s()]+) ([a-z]+) ?(.*)$/i.exec(text) ?? [];
    const kind = PLAIN_KINDS[word.toUpperCase()] ?? word.toUpperCase();
    const keys = Object.hasOwn(SWITCH_KEYS, kind) ? SWITCH_KEYS[kind] : undefined;
    const fail = (message: string): never => refuse(`.model ${safeToken(name)}: ${message}`);
    if (keys === undefined) return this.#readDevice(name, kind, text.replace(/\u0001\d+\u0002/g, (one) => String(scope.constant(restore(one, chunks)))), fail);
    const inside = rest.replace(/[()]/g, ' ').trim();
    const pairs = inside === '' ? new Map<string, Raw>() : pairsOf(restore(inside, chunks).replaceAll('(', '{').replaceAll(')', '}'), 0);
    const strange = [...pairs.keys()].filter((key) => !keys.includes(key));
    if (strange.length > 0) return fail(`${word.toUpperCase()} に ${strange.slice(0, 8).map(safeToken).join(' / ')} は書けません (受けるのは ${keys.join(' / ')})`);
    const numbers = new Map([...pairs].map(([key, raw]) => [key, scope.constant(raw.text)] as const));
    // LTspice では負の Vh が「なめらかに切り替わる」印で、ngspice では別の意味になる。
    if ((numbers.get('vh') ?? numbers.get('ih') ?? 0) < 0) return fail('負の Vh は受け取れません (LTspice だけの書き方)');
    return { kind: kind as SubcktModel['kind'], params: [...numbers].map(([key, value]) => `${key.toUpperCase()}=${value}`).join(' '), numbers };
  }

  /** 半導体のモデル。モデルに書かれた大きさなど、ngspice では素子に書く物を分ける。 */
  #readDevice(name: string, kind: string, text: string, fail: (message: string) => never): SubcktModel {
    const [aside, rest] = setAside(kind, text);
    if (kind === 'D' && ['ron', 'roff', 'vfwd', 'vrev', 'rrev'].some((key) => aside.has(key))) {
      if (/=/.test(rest)) fail('LTspice の理想ダイオード (Ron Roff Vfwd Vrev Rrev) と、ふつうのダイオードの鍵は混ぜられません');
      return { kind: 'D', params: '', numbers: new Map(), ideal: aside };
    }
    // `.model DX D` のように、数の無いモデルは、全部が既定値。
    const isEmpty = !/=/.test(rest);
    const read = readGivenModel(name, isEmpty ? `.model ${name} ${kind} (level=1)` : rest);
    if (!read.ok) return isEmpty && read.message.startsWith('数が 1 つも') && kind !== 'VDMOS' ? { kind: kind as SubcktModel['kind'], params: '', numbers: aside } : fail(read.message);
    read.model.dropped.forEach((key) => this.dropped.add(key));
    return { kind: read.model.kind, params: read.model.params, numbers: aside };
  }

  build(definition: Definition, outer: Scope, given: ReadonlyMap<string, number>, above: readonly Definition[]): Built {
    if (above.includes(definition)) return refuse(`.subckt ${safeToken(definition.name)} が、自分を呼んでいます`);
    if (above.length >= SUBCKT_LIMITS.depth) return refuse(`入れ子が深すぎます (${SUBCKT_LIMITS.depth} 段まで)`);
    // LTspice では、行に書いていない名前にも渡せる。中の .param と重なる名前は、どちらが効くか方言で変わる。
    for (const key of given.keys()) if (!definition.open.has(key) && definition.params.has(key)) return refuse(`${safeToken(key)}= は、.subckt ${safeToken(definition.name)} の中の .param で決まっています`);
    const memo = this.#built.get(outer) ?? new Map<string, Built>();
    this.#built.set(outer, memo);
    const key = JSON.stringify([definition.name.toLowerCase(), [...given].sort(([a], [b]) => (a < b ? -1 : 1))]);
    const known = memo.get(key);
    if (known !== undefined) return known;
    this.used.add(definition);
    const scope = new Scope(definition, outer, given);
    const pinNames = definition.pins.map((_, index) => `p${index + 1}`);
    const nodes = new Map<string, string>([['0', '0'], ['gnd', '0'], ...definition.pins.map((pin, index) => [pin.toLowerCase(), pinNames[index] ?? ''] as const)]);
    const wired = new Set<string>(['0', ...pinNames]);
    /** 式の中だけに出てくる節点。素子がつながっていなければ、綴りの間違い。 */
    const asked = new Map<string, string>();
    const nameNode = (written: string): string => {
      const lower = written.toLowerCase();
      const spelled = nodes.get(lower) ?? `n${nodes.size}`;
      nodes.set(lower, spelled);
      return spelled;
    };
    const names = new Map<string, string>();
    const rows = definition.rows.map((line) => ({ at: line.at, ...atLine(line.at, () => mark(line.text)) }));
    // 後ろの行の素子も指せるので、名前を先に全部決める。
    rows.forEach(({ at, text }, index) => {
      const name = (/^[^\s(]+/.exec(text)?.[0] ?? '').toLowerCase();
      if (names.has(name)) atLine(at, () => refuse(`素子 ${safeToken(name)} が 2 つあります`));
      // 頭の字の後ろの `__` は、図の部品の素子の名前と重ならないための印。
      names.set(name, `${name.charAt(0).toUpperCase()}__${index + 1}`);
    });
    const body: string[] = [];
    /** 素子の行の置き場と、電流を見られている素子。 */
    const first = new Map<string, { readonly at: number; readonly count: number }>();
    const watched = new Map<string, { readonly at: number; readonly meter: string }>();
    const conducts: (readonly [string, string])[] = [];
    let elements = 0;
    for (const { at, text, chunks } of rows) {
      const probe = (written: string): string => {
        const spelled = nameNode(written);
        if (!asked.has(spelled)) asked.set(spelled, `${at} 行目: 式の中の節点 ${safeToken(written)} に、素子がつながっていません`);
        return spelled;
      };
      const probes = {
        volts: (plus: string, minus: string | null): string => {
          const [a, b] = [probe(plus), minus === null ? '0' : probe(minus)];
          return a === b ? '0' : b === '0' ? `v(${a})` : a === '0' ? `(-v(${b}))` : `v(${a},${b})`;
        },
        amps: (written: string): string => {
          const found = names.get(written.toLowerCase());
          if (found === undefined || !/^[VRCLDEHBGFI]/.test(found)) return refuse(`I(${safeToken(written)}): 電流を見られるのは、この .subckt の中の 2 本足の素子だけです`);
          if (found.startsWith('V')) return `i(${found})`;
          // 電圧源でない素子の電流は、0 V の電圧源を後で直列に入れて見る。
          const meter = watched.get(found)?.meter ?? `V__w${watched.size + 1}`;
          watched.set(found, { at, meter });
          return `i(${meter})`;
        },
      };
      const restored = (one: string): string => restore(one, chunks);
      const child = (written: string, params: ReadonlyMap<string, number>): Child | null => {
        const found = scope.child(written.toLowerCase());
        return found === null ? null : this.build(found.definition, found.scope, params, [...above, definition]);
      };
      const tools: ElementScope = {
        node: (written) => {
          if (/[\u0001\u0002]/.test(written)) return refuse('節点の名前に式は書けません');
          const spelled = nameNode(written);
          wired.add(spelled);
          return spelled;
        },
        element: (written) => names.get(written.toLowerCase()) ?? null,
        model: (written) => this.#model(scope, written.toLowerCase()),
        modelName: (model) => this.#modelName(model),
        number: (word) => {
          if (!word.includes('\u0001')) return readSpiceNumber(word);
          if (!/^\u0001\d+\u0002$/.test(word)) return null;
          return scope.settled(restored(word));
        },
        expression: (written) => scope.expression(written),
        written: (expr) => writeExpr(expr, probes, SUBCKT_LIMITS.expression),
        restored,
        subckt: child,
        pairs: (written) => new Map([...pairsOf(written, at)].map(([name, raw]) => [name, scope.constant(raw.text)] as const)),
        drop: (word) => void this.dropped.add(word),
        fresh: () => nameNode(`\u0001${nodes.size}`),
      };
      const read = atLine(at, () => {
        const made = readElement(text, tools);
        elements += made.elements;
        if (elements > SUBCKT_LIMITS.elements) refuse(`素子が多すぎます (入れ子を広げて ${SUBCKT_LIMITS.elements} 個まで)`);
        this.#grow(made.lines);
        return made;
      });
      first.set(names.get((/^[^\s(]+/.exec(text)?.[0] ?? '').toLowerCase()) ?? '', { at: body.length, count: read.lines.length });
      body.push(...read.lines);
      conducts.push(...read.conducts);
    }
    if (body.length === 0) return atLine(definition.at, () => refuse(`.subckt ${safeToken(definition.name)} の中身が空です`));
    const strange = [...asked].find(([node]) => !wired.has(node));
    if (strange !== undefined) return refuse(strange[1]);

    for (const [name, { at, meter }] of watched) {
      const place = first.get(name);
      if (place === undefined || place.count !== 1) return atLine(at, () => refuse('寄生の成分 (Rser など) のある素子の電流は見られません'));
      const [spelled = '', from = '0', ...rest] = (body[place.at] ?? '').split(' ');
      const inner = nameNode(`\u0001${nodes.size}`);
      body[place.at] = [spelled, inner, ...rest].join(' ');
      body.push(`${meter} ${from} ${inner} DC 0`);
      conducts.push([from, inner]);
    }

    const find = groups(conducts);
    const joinedTo = new Map<string, number>();
    const joined: (readonly [number, number])[] = [];
    [['0', -1] as const, ...pinNames.map((name, index) => [name, index] as const)].forEach(([name, index]) => {
      const root = find(name);
      const before = joinedTo.get(root);
      if (before === undefined) joinedTo.set(root, index);
      else joined.push([before, index]);
    });
    this.#count += 1;
    const spelled = above.length === 0 ? '' : `GX_%_S${this.#count}`;
    if (above.length > 0) this.extra.push(`.subckt ${spelled} ${pinNames.join(' ')}`, ...body, '.ends');
    const built: Built = { spelled, pins: definition.pins, body, elements, conducts: joined };
    memo.set(key, built);
    return built;
  }
}

/** `name` は渡した人が付けた鍵 (図から指す名前)。`celsius` は、値の中の `TEMP` に入れる温度。 */
export function readGivenSubckt(name: string, text: string, celsius = 27): GivenSubcktRead {
  if (text.length > SUBCKT_LIMITS.chars) return { ok: false, message: `.subckt が長すぎます (${SUBCKT_LIMITS.chars} 字まで。使う部品の分だけを渡します)` };
  if (/CDNENC|^[ \t]*\$?ENCRYPTED/im.test(text)) return { ok: false, message: '暗号化されたモデルは読めません' };
  try {
    const root = split(linesOf(text));
    const builder = new Builder();
    const reader = { celsius, heated: false, work: 0, said: new Set<string>() };
    const { body, pins, elements, conducts } = builder.build(topOf(root, name), new Scope(root, null, new Map(), reader), new Map(), []);
    const unused = [...root.children.values()].filter((one) => !builder.used.has(one)).length;
    return { ok: true, subckt: { name, pins, body, extra: builder.extra, elements, conducts, dropped: [...builder.dropped], said: [...reader.said], heated: reader.heated, unused } };
  } catch (error) {
    if (error instanceof Refusal || error instanceof ExprProblem) return { ok: false, message: error.message };
    throw error;
  }
}
