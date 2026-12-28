import { safeToken } from '../errors.ts';
import { readGivenModel, readSpiceNumber } from './givenModel.ts';
import { readElement } from './subcktElements.ts';
import type { ElementScope, SubcktModel } from './subcktElements.ts';

/**
 * 渡された `.subckt` を読む (fence-mcp の docs/simulate-limits.ja.md の段 B)。**字はそのまま ngspice に届けない。**
 *
 * `.model` と同じく、通す物の一覧で守る: 知っている頭の字の素子だけを読み、節点・素子・モデルの名前はこちらで付け直し、値は数に読み直す。
 * 渡した人の字は、組み直した行のどこにも残らない。**知らない行は飛ばさず、行番号と理由を言って断る** (飛ばすと別の回路の答えになる)。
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
};
export type GivenSubcktRead = { readonly ok: true; readonly subckt: GivenSubckt } | { readonly ok: false; readonly message: string };

/** 字数・入れ子の深さ・広げた後の素子の数 (1 枚の図の全部を足した数にも使う)・足の数。節点は、素子の数の上限で頭打ちになる。 */
export const SUBCKT_LIMITS = { chars: 64_000, depth: 8, elements: 2000, pins: 64 } as const;

/** 頭の行が `.subckt` の字か (`.model` より前に見分ける。注釈や空の行は飛ばす)。中に `.subckt` があれば、こちらで読む。 */
export const isSubcktText = (text: string): boolean => /^[ \t]*\.subckt\b/im.test(text);

type Line = { readonly at: number; readonly text: string };
class Refusal extends Error {}
const refuse = (at: number | null, message: string): never => {
  throw new Refusal(at === null ? message : `${at} 行目: ${message}`);
};

/** 注釈を落とし、`+` で続く行をつなぐ。行番号は、文の始まりの行。 */
function linesOf(text: string): readonly Line[] {
  const lines: { at: number; text: string }[] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    // 空白を先に 1 つにまとめる (長い空白の並びで、下の正規表現の手間が 2 乗に増えないように)。
    const body = raw.replace(/\s+/g, ' ').replace(/;.*$/, '').replace(/ \$ .*$/, '').trim();
    if (body === '' || body.startsWith('*')) return;
    const last = lines.at(-1);
    if (!body.startsWith('+')) lines.push({ at: index + 1, text: body });
    else if (last === undefined) refuse(index + 1, '+ で始まる行の前に、続ける文がありません');
    else last.text += ` ${body.slice(1).trim()}`;
  });
  return lines;
}

type Params = ReadonlyMap<string, number>;
type Definition = { readonly at: number; readonly name: string; readonly pins: readonly string[]; readonly params: Map<string, number>; readonly models: Map<string, SubcktModel>; readonly rows: Line[] };

/** `鍵=数` の並び (`.param` と、`.subckt` の行の `PARAMS:`)。 */
function addParams(into: Map<string, number>, text: string, at: number): void {
  for (const word of text.replace(/\s*=\s*/g, '=').split(/[\s,]+/).filter((one) => one !== '')) {
    const [, key = '', value = ''] = /^([a-z_]\w*)=\{?([^{}=]+)\}?$/i.exec(word) ?? [];
    const number = readSpiceNumber(value);
    if (key === '' || number === null) return refuse(at, `${safeToken(word)} は 名前=数 の形ではありません (.param は数だけ。式は受け取れません)`);
    if (into.has(key.toLowerCase())) return refuse(at, `.param の ${safeToken(key)} が 2 つあります`);
    into.set(key.toLowerCase(), number);
  }
}

/** `{名前}` を、決めてある数に替える。残った括弧は式なので断る。 */
function filled({ at, text }: Line, params: readonly Params[]): string {
  const done = text.replace(/\{\s*([a-z_]\w*)\s*\}/gi, (whole, name: string) => {
    const found = params.find((scope) => scope.has(name.toLowerCase()))?.get(name.toLowerCase());
    return found === undefined ? whole : String(found);
  });
  return /[{}'"`]/.test(done) ? refuse(at, `式と字の値は受け取れません (${safeToken(text)})。{ } の中に書けるのは、.param で数を決めた名前だけです`) : done;
}

const SW_KEYS = ['vt', 'vh', 'ron', 'roff'];

/** 中の `.model`。通す種類と鍵は、単独で渡す `.model` と同じ。加えて、電圧で動くスイッチ (`SW`)。 */
function readModel(line: Line, params: readonly Params[], dropped: Set<string>): readonly [string, SubcktModel] {
  const text = filled(line, params);
  const [, name = '', kind = '', rest = ''] = /^\.model\s+([^\s()]+)\s+([a-z]+)\s*(.*)$/i.exec(text) ?? [];
  if (kind.toUpperCase() !== 'SW') {
    const read = readGivenModel(name, text);
    if (!read.ok) return refuse(line.at, `.model ${safeToken(name)}: ${read.message}`);
    read.model.dropped.forEach((key) => dropped.add(key));
    return [name.toLowerCase(), { kind: read.model.kind, params: read.model.params }];
  }
  const numbers = new Map<string, number>();
  addParams(numbers, rest.replace(/[()]/g, ' '), line.at);
  const strange = [...numbers.keys()].filter((key) => !SW_KEYS.includes(key));
  if (strange.length > 0) return refuse(line.at, `.model ${safeToken(name)}: SW に ${strange.map(safeToken).join(' / ')} は書けません (受けるのは ${SW_KEYS.join(' / ')})`);
  // LTspice では負の Vh が「なめらかに切り替わる」印で、ngspice では別の意味になる。
  if ((numbers.get('vh') ?? 0) < 0) return refuse(line.at, `.model ${safeToken(name)}: 負の Vh は受け取れません (LTspice だけの書き方)`);
  return [name.toLowerCase(), { kind: 'SW', params: [...numbers].map(([key, value]) => `${key.toUpperCase()}=${value}`).join(' ') }];
}

type File = { readonly definitions: readonly Definition[]; readonly dropped: ReadonlySet<string>; readonly models: ReadonlyMap<string, SubcktModel>; readonly params: Params };

const HEAD = /^\.subckt\s+(\S+)\s*(.*)$/i;

/** `.subckt` の行の、足と既定値。 */
function definitionOf({ at, text }: Line): Definition {
  const [, name = '', rest = ''] = HEAD.exec(text) ?? [];
  // 足の並びは、`PARAMS:` か、最初の `鍵=` の手前まで。
  const tail = rest.search(/\bparams:|\S+\s*=/i);
  const names = tail < 0 ? rest : rest.slice(0, tail);
  const given = tail < 0 ? '' : rest.slice(tail).replace(/^params:/i, '');
  const pins = names.split(/\s+/).filter((one) => one !== '');
  if (name === '' || pins.length === 0) return refuse(at, '.subckt 名前 足 足 … の形で書きます');
  if (pins.length > SUBCKT_LIMITS.pins) return refuse(at, `足が多すぎます (${SUBCKT_LIMITS.pins} 本まで)`);
  if (new Set(pins.map((pin) => pin.toLowerCase())).size < pins.length) return refuse(at, '同じ名前の足が 2 本あります');
  if (pins.some((pin) => /^(0|gnd)$/i.test(pin))) return refuse(at, '0 と GND は全体の基準の名前なので、足の名前にできません');
  const params = new Map<string, number>();
  addParams(params, given, at);
  return { at, name, pins, params, models: new Map(), rows: [] };
}

/** 文を、定義ごとに分ける。素子の行は、まだ読まない (後ろの行のモデルと `.param` を使えるので)。 */
function split(lines: readonly Line[]): File {
  const definitions: Definition[] = [];
  const params = new Map<string, number>();
  const modelRows: { readonly line: Line; readonly owner: Definition | null }[] = [];
  let open: Definition | null = null;
  for (const line of lines) {
    const { at, text } = line;
    const word = (/^\S+/.exec(text)?.[0] ?? '').toLowerCase();
    if (word === '.subckt') {
      if (open !== null) return refuse(at, `.subckt の中の .subckt は受け取れません (${safeToken(open.name)} の .ends の後ろへ出します)`);
      open = definitionOf(line);
      const { name } = open;
      if (definitions.some((one) => one.name.toLowerCase() === name.toLowerCase())) return refuse(at, `.subckt ${safeToken(name)} が 2 つあります`);
      definitions.push(open);
    } else if (word === '.ends') {
      const written = text.slice('.ends'.length).trim();
      if (open === null) return refuse(at, '.ends に対応する .subckt がありません');
      if (written !== '' && written.toLowerCase() !== open.name.toLowerCase()) return refuse(at, `.ends ${safeToken(written)} が、.subckt ${safeToken(open.name)} と合いません`);
      open = null;
    } else if (word === '.param' || word === '.params') {
      addParams(open?.params ?? params, text.slice(word.length), at);
    } else if (word === '.model') {
      modelRows.push({ line, owner: open });
    } else if (word.startsWith('.')) {
      return refuse(at, `${safeToken(word)} は受け取れません (受けるのは .subckt / .ends / .model / .param と、素子の行だけです)`);
    } else if (open === null) {
      return refuse(at, `.subckt の外に素子があります (${safeToken(text)})`);
    } else open.rows.push(line);
  }
  if (open !== null) return refuse(open.at, `.subckt ${safeToken(open.name)} に .ends がありません`);
  const models = new Map<string, SubcktModel>();
  const dropped = new Set<string>();
  for (const { line, owner } of modelRows) {
    const into = owner?.models ?? models;
    const [name, model] = readModel(line, owner === null ? [params] : [owner.params, params], dropped);
    if (into.has(name)) return refuse(line.at, `.model ${safeToken(name)} が 2 つあります`);
    into.set(name, model);
  }
  return { definitions, dropped, models, params };
}

/** 図から指す `.subckt`。鍵と同じ名前の物。1 つしか無ければ、名前が違ってもそれ。 */
function topOf({ definitions }: File, name: string): Definition {
  const found = definitions.find((one) => one.name.toLowerCase() === name.toLowerCase()) ?? (definitions.length === 1 ? definitions[0] : undefined);
  return found ?? refuse(null, `${safeToken(name)} という名前の .subckt がありません (あるのは ${definitions.map((one) => safeToken(one.name)).join(' / ')})`);
}

type Built = { readonly spelled: string; readonly pins: readonly string[]; readonly body: readonly string[]; readonly elements: number; readonly conducts: readonly (readonly [number, number])[] };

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

/** 使う `.subckt` を下請けから順に組み直す。 */
class Builder {
  readonly extra: string[] = [];
  readonly #built = new Map<Definition, Built>();
  readonly #models = new Map<SubcktModel, string>();
  readonly #file: File;

  constructor(file: File) {
    this.#file = file;
  }

  /** 中のモデルの名前。使った物だけを書く。 */
  #modelName(model: SubcktModel): string {
    const known = this.#models.get(model);
    if (known !== undefined) return known;
    const name = `GX_%_M${this.#models.size + 1}`;
    this.#models.set(model, name);
    this.extra.push(`.model ${name} ${model.kind} (${model.params})`);
    return name;
  }

  build(definition: Definition, above: readonly Definition[], from: number | null): Built {
    const known = this.#built.get(definition);
    if (known !== undefined) return known;
    if (above.includes(definition)) return refuse(from, `.subckt ${safeToken(definition.name)} が、自分を呼んでいます`);
    if (above.length >= SUBCKT_LIMITS.depth) return refuse(from, `入れ子が深すぎます (${SUBCKT_LIMITS.depth} 段まで)`);
    const nodes = new Map<string, string>([['0', '0'], ['gnd', '0'], ...definition.pins.map((pin, index) => [pin.toLowerCase(), `p${index + 1}`] as const)]);
    const names = new Map<string, string>();
    const node = (written: string): string => {
      const key = written.toLowerCase();
      const spelled = nodes.get(key) ?? `n${nodes.size}`;
      nodes.set(key, spelled);
      return spelled;
    };
    const element = (written: string): string | null => names.get(written.toLowerCase()) ?? null;
    const rows = definition.rows.map((line) => ({ at: line.at, words: filled(line, [definition.params, this.#file.params]) }));
    // 後ろの行の素子も指せるので、名前を先に全部決める。
    rows.forEach(({ at, words }, index) => {
      const name = (/^\S+/.exec(words)?.[0] ?? '').toLowerCase();
      if (names.has(name)) refuse(at, `素子 ${safeToken(name)} が 2 つあります`);
      // 頭の字の後ろの `__` は、図の部品の素子の名前と重ならないための印。
      names.set(name, `${name.charAt(0).toUpperCase()}__${index + 1}`);
    });
    const body: string[] = [];
    const conducts: (readonly [string, string])[] = [];
    let elements = 0;
    for (const { at, words } of rows) {
      const scope: ElementScope = {
        node, element,
        model: (written) => definition.models.get(written.toLowerCase()) ?? this.#file.models.get(written.toLowerCase()) ?? null,
        modelName: (model) => this.#modelName(model),
        subckt: (written) => {
          const child = this.#file.definitions.find((one) => one.name.toLowerCase() === written.toLowerCase());
          return child === undefined ? null : this.build(child, [...above, definition], at);
        },
      };
      const read = readElement(words, scope);
      if (typeof read === 'string') return refuse(at, read);
      body.push(read.line);
      conducts.push(...read.conducts);
      elements += read.elements;
      if (elements > SUBCKT_LIMITS.elements) return refuse(at, `素子が多すぎます (入れ子を広げて ${SUBCKT_LIMITS.elements} 個まで)`);
    }
    if (body.length === 0) return refuse(definition.at, `.subckt ${safeToken(definition.name)} の中身が空です`);
    const find = groups(conducts);
    const places = [['0', -1] as const, ...definition.pins.map((_, index) => [`p${index + 1}`, index] as const)];
    const first = new Map<string, number>();
    const joined: (readonly [number, number])[] = [];
    for (const [name, index] of places) {
      const root = find(name);
      const before = first.get(root);
      if (before === undefined) first.set(root, index);
      else joined.push([before, index]);
    }
    const spelled = above.length === 0 ? '' : `GX_%_S${this.#built.size + 1}`;
    const built: Built = { spelled, pins: definition.pins, body, elements, conducts: joined };
    this.#built.set(definition, built);
    if (above.length > 0) this.extra.push(`.subckt ${spelled} ${definition.pins.map((_, index) => `p${index + 1}`).join(' ')}`, ...body, '.ends');
    return built;
  }
}

/** `name` は渡した人が付けた鍵 (図から指す名前)。 */
export function readGivenSubckt(name: string, text: string): GivenSubcktRead {
  if (text.length > SUBCKT_LIMITS.chars) return { ok: false, message: `.subckt が長すぎます (${SUBCKT_LIMITS.chars} 字まで)` };
  if (/CDNENC|^\s*\$?ENCRYPTED/im.test(text)) return { ok: false, message: '暗号化されたモデルは読めません' };
  try {
    const file = split(linesOf(text));
    const builder = new Builder(file);
    const top = topOf(file, name);
    const { body, pins, elements, conducts } = builder.build(top, [], null);
    // 使わない定義も読む (読めない字を、黙って捨てない)。
    for (const other of file.definitions) if (other !== top) new Builder(file).build(other, [], null);
    return { ok: true, subckt: { name, pins, body, extra: builder.extra, elements, conducts, dropped: [...file.dropped] } };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, message: error.message };
    throw error;
  }
}
