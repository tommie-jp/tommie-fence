import { fenceError, safeToken } from '../errors.ts';
import type { Circuit } from '../model/circuit.ts';
import { netLookupOf } from '../model/nets.ts';
import type { FenceError, MultiTerminalPart, OneTerminalPart, PartSpec, TwoTerminalPart } from '../types.ts';
import { lookupPartType } from '../parts.ts';
import { readScaled } from '../values.ts';
import { KIND_OF, LED_COLORS, STANDARD, modelOf, zenerVolts } from './models.ts';
import type { SpiceModel } from './models.ts';
import { analysisLine, scaled } from './spec.ts';
import type { NumberKey, SpiceAnalysis, SpiceSetting, SpiceSpec } from './spec.ts';
import { MAX_CORNERS, waveText } from './wave.ts';

/**
 * 回路図を SPICE のネットリストに書き出す (52 の docs/203)。**計算はしない** — 字を組むだけの純関数。
 *
 * 黙って別の回路にしない: 書き出せない部品が 1 つでもあれば `deck` は null で、部品と理由を `refused` に並べる。
 * 補った物と代用したモデルは `assumed` で言う。相手の字は数・識別子・表のモデルとしてだけ入る。
 */
export type SpiceNode = { readonly net: string; readonly node: string };
export type SpiceElement = { readonly part: string; readonly element: string };

export type SpiceResult = {
  /** 回せるネットリスト。解析が無いときは解析の行も無い。書き出せなかったら null。 */
  readonly deck: string | null;
  readonly analysis: SpiceAnalysis | null;
  readonly nodes: readonly SpiceNode[];
  readonly elements: readonly SpiceElement[];
  /** 利得の分母 (入口の電源 `part` の + 側。`ref` は − 側の節点) と分子の節点。決まらなければ null。 */
  readonly input: (SpiceNode & { readonly ref: string; readonly part: string }) | null;
  readonly output: SpiceNode | null;
  /** 入口の電源の周波数 (`freq=`)。書いていなければ null。 */
  readonly frequency: number | null;
  /** 過渡解析の長さに入る、波の電源の周期の数 (電源が何個もあれば、その和)。 */
  readonly cycles: number;
  readonly refused: readonly FenceError[];
  readonly assumed: readonly FenceError[];
};

/** 理想に近いスイッチの on の抵抗と、直流の道の無い節点を GND につなぐ抵抗。 */
const ON_OHMS = 0.01;
const LEAK_OHMS = 1e9;
const DEFAULT_GBW = 1e6;
const NO_SETTING: SpiceSetting = { line: null, numbers: {} };

const AC_SOURCES = ['sine', 'square', 'triangle'];
const DC_SOURCES = ['vsource', 'battery', 'solar'];

/** 種類ごとに書ける鍵。ここに無い鍵は断る (効かない鍵を黙って読み飛ばさない)。 */
function allowedKeys(type: string): readonly string[] {
  if (AC_SOURCES.includes(type)) return ['v', 'ac', 'freq', 'offset', 'phase', ...(type === 'square' ? ['duty'] : [])];
  if (DC_SOURCES.includes(type)) return ['v', 'ac'];
  if (type === 'isource') return ['i', 'ac'];
  if (type === 'potentiometer') return ['r', 'pos'];
  if (type === 'transformer') return ['lp', 'ls', 'k'];
  if (type === 'opamp') return ['gbw'];
  if (KIND_OF[type] !== undefined) return ['model'];
  if (/^(switch|button)/.test(type) || type === 'reed') return ['state'];
  if (isCapacitor(type)) return ['c'];
  if (type === 'inductor') return ['l'];
  if (type === 'ammeter' || type === 'voltmeter' || type === 'short') return [];
  return lookupPartType(type)?.kind === 'two-terminal' ? ['r'] : [];
}

const isCapacitor = (type: string): boolean => lookupPartType(type)?.unitSi === lookupPartType('capacitor')?.unitSi;
const isResistor = (type: string): boolean => lookupPartType(type)?.unitSi === lookupPartType('resistor')?.unitSi && type !== 'tline';

const usedKeys = (setting: SpiceSetting): readonly string[] =>
  [...Object.keys(setting.numbers), ...(setting.model === undefined ? [] : ['model']), ...(setting.state === undefined ? [] : ['state'])];

/** `spice:` の指し先と鍵の誤り。**書き出しを頼まれなくても**言う (図を直したのに欄が古いまま、に気づける)。 */
export function checkSpice(circuit: Circuit, spec: SpiceSpec): readonly FenceError[] {
  const byId = new Map(circuit.parts.map((part) => [part.id, part]));
  const errors: FenceError[] = [];
  for (const [id, setting] of spec.parts) {
    const part = byId.get(id);
    if (part === undefined) {
      errors.push(fenceError(`spice の ${safeToken(id)}: その ID の部品がありません`, setting.line, null, id));
      continue;
    }
    const allowed = allowedKeys(part.type);
    for (const key of usedKeys(setting)) {
      if (allowed.includes(key)) continue;
      const hint = allowed.length === 0 ? '書ける鍵はありません' : `書けるのは ${allowed.map((name) => `${name}=`).join(' / ')}`;
      errors.push(fenceError(`spice の ${safeToken(id)}: ${part.type} に ${key}= は効きません (${hint})`, setting.line, part.line, key));
    }
  }
  const sourceOf = (id: string, what: string): void => {
    const part = byId.get(id);
    if (part !== undefined && [...AC_SOURCES, ...DC_SOURCES, 'isource'].includes(part.type)) return;
    errors.push(fenceError(`spice の ${what}: ${safeToken(id)} は電源の部品 ID ではありません`, spec.line, null, id));
  };
  if (spec.input !== null) sourceOf(spec.input, 'in');
  if (spec.analysis?.kind === 'dc') sourceOf(spec.analysis.source, 'analysis');
  if (spec.output !== null) {
    const nets = netLookupOf(circuit).nets.map((net) => net.name);
    if (!nets.includes(spec.output)) {
      errors.push(fenceError(`spice の out: ${safeToken(spec.output)} という名前のネットがありません (あるのは ${nets.join(' / ')})`, spec.line, null, spec.output));
    }
  }
  return errors;
}

/** 書き出しの途中の入れ物。関数の外へは出さない。 */
class Deck {
  readonly lines: string[] = [];
  readonly tail: string[] = [];
  readonly elements: SpiceElement[] = [];
  readonly refused: FenceError[] = [];
  readonly assumed: FenceError[] = [];
  /** 直流で導通する枝 (浮いた節点を見つけるため)。 */
  readonly conducts: (readonly [string, string])[] = [];
  readonly #names = new Set<string>();
  readonly #models = new Map<string, string>();

  refuse(part: PartSpec, message: string): void {
    this.refused.push(fenceError(`${safeToken(part.id)} (${part.type}): ${message}`, part.line, null, part.id));
  }

  assume(message: string, line: number | null = null): void {
    this.assumed.push(fenceError(message, line));
  }

  /** 素子の名前。**頭の字が素子の種類になる**ので、合わなければ付ける (`VR1` の抵抗 → `R_VR1`)。 */
  name(letter: string, id: string): string {
    const plain = id.replace(/[^A-Za-z0-9_]/g, '_');
    const base = plain.toUpperCase().startsWith(letter) ? plain : `${letter}_${plain}`;
    let name = base;
    for (let count = 2; this.#names.has(name.toUpperCase()); count += 1) name = `${base}_${count}`;
    this.#names.add(name.toUpperCase());
    return name;
  }

  add(letter: string, part: string, rest: string, listed = true): string {
    const name = this.name(letter, part);
    this.lines.push(`${name} ${rest}`);
    if (listed) this.elements.push({ part, element: name });
    return name;
  }

  model(name: string, model: SpiceModel): string {
    const spelled = `M_${name.replace(/[^A-Za-z0-9]/g, '_')}`;
    if (!this.#models.has(spelled)) {
      this.#models.set(spelled, model.params);
      this.tail.push(`.model ${spelled} ${model.kind} (${model.params})`);
    }
    return spelled;
  }

  opamp(gbw: number): string {
    const name = `OPAMP_${String(gbw).replace(/[^A-Za-z0-9]/g, '_')}`;
    if (!this.#models.has(name)) {
      this.#models.set(name, name);
      // 利得 100 dB の 1 次のポール。電源の端子は無いので、出力は振り切れない。
      this.tail.push(
        `.subckt ${name} inp inn out`,
        'G1 0 p inp inn 1e-3', 'R1 p 0 1e8', `C1 p 0 ${(1e-3 / (2 * Math.PI * gbw)).toPrecision(6)}`, 'E1 out 0 p 0 1',
        '.ends',
      );
    }
    return name;
  }
}

/** ネットの名前 → SPICE の節点名。大文字と小文字を区別しないので、ぶつかる名前は振り直す。 */
function nodeNamesOf(circuit: Circuit, netNames: readonly string[], deck: Deck, joins: readonly (readonly [string, string])[]): ReadonlyMap<string, string> | null {
  // `short` は 2 つのネットを 1 つにする。
  const parent = new Map(netNames.map((name) => [name, name]));
  const find = (name: string): string => {
    const up = parent.get(name) ?? name;
    return up === name ? name : find(up);
  };
  const hasSymbol = circuit.parts.some((part) => part.type === 'ground');
  const ground = netNames.find((name) => (hasSymbol ? name === 'GND' : name.toUpperCase() === 'GND'));
  if (ground === undefined) return null;
  if (!hasSymbol) deck.assume(`ground の記号が無いので、${ground} という名前のネットを 0 V の基準にしました`);
  for (const [a, b] of joins) {
    const [left, right] = [find(a), find(b)];
    if (left === find(ground)) parent.set(right, left);
    else parent.set(left, right);
  }
  const taken = new Set(['0', 'gnd']);
  const byRoot = new Map([[find(ground), '0']]);
  const names = new Map<string, string>();
  for (const net of netNames) {
    const root = find(net);
    const known = byRoot.get(root);
    if (known !== undefined) {
      names.set(net, known);
      continue;
    }
    let node = /^[A-Za-z_][A-Za-z0-9_]*$/.test(net) && !taken.has(net.toLowerCase()) ? net : '';
    for (let count = 1; node === ''; count += 1) if (!taken.has(`x${count}`) && !netNames.some((name) => name.toLowerCase() === `x${count}`)) node = `x${count}`;
    taken.add(node.toLowerCase());
    byRoot.set(root, node);
    names.set(net, node);
  }
  return names;
}

type Ends = { readonly from: string; readonly to: string };

/** 値を数で。`spice:` の鍵が先、無ければ図の値。どちらも無ければ断る。 */
function amount(deck: Deck, part: TwoTerminalPart, setting: SpiceSetting, key: NumberKey, positive = true): number | null {
  const read = part.value === null ? null : readScaled(part.type, part.value);
  const value = setting.numbers[key] ?? (read === null ? null : scaled(read.digits, read.prefix));
  if (value === null) {
    deck.refuse(part, `${part.value === null ? '値がありません' : `値 ${safeToken(part.value)} を数として読めません`} (spice: に ${part.id}: ${key}=… と書きます)`);
    return null;
  }
  if (positive && value <= 0) {
    deck.refuse(part, `${key} は 0 より大きい値にします`);
    return null;
  }
  return value;
}

type SourceContext = { readonly analysis: SpiceAnalysis | null; readonly input: string | null };

/** 波の電源。図の値は**振幅** (0-p)。 */
function waveOf(deck: Deck, part: TwoTerminalPart, setting: SpiceSetting, peak: number, { analysis }: SourceContext): string | null {
  const { freq, offset = 0, phase = 0, duty = 0.5 } = setting.numbers;
  const timed = analysis?.kind === 'tran';
  // 時間を回さない解析では、波は真ん中の電圧で止まっている。
  if (analysis !== null && !timed) return `DC ${offset}`;
  if (freq === undefined) {
    if (!timed) return `DC ${offset}`;
    deck.refuse(part, `tran には周波数が要ります (spice: に ${part.id}: freq=1k と書きます)`);
    return null;
  }
  if (freq <= 0) {
    deck.refuse(part, 'freq は 0 より大きい値にします');
    return null;
  }
  if (timed) deck.assume(`${part.id} の ${peak} V は振幅 (0-p) として回します`, part.line);
  // `DC` を添えると、ngspice は t = 0 の値ではなくそちらから回し始める。
  const rest = timed ? '' : `DC ${offset} `;
  if (part.type === 'sine') return `${rest}SIN(${offset} ${peak} ${freq} 0 0 ${phase})`;
  if (duty <= 0.001 || duty >= 0.999) {
    deck.refuse(part, 'duty は 0% と 100% の間にします');
    return null;
  }
  const start = (((phase / 360) % 1) + 1) % 1;
  const text = waveText(
    { type: part.type === 'triangle' ? 'triangle' : 'square', low: offset - peak, high: offset + peak, period: 1 / freq, start, duty },
    timed ? analysis.stop : null,
  );
  if (text === null) {
    deck.refuse(part, `長さの中に周期が多すぎます (折れ点は ${MAX_CORNERS} 個まで。tran の長さを短くするか、freq を下げます)`);
    return null;
  }
  return `${rest}${text}`;
}

function addSource(deck: Deck, part: TwoTerminalPart, { from, to }: Ends, setting: SpiceSetting, context: SourceContext): void {
  const current = part.type === 'isource';
  const value = amount(deck, part, setting, current ? 'i' : 'v', false);
  if (value === null) return;
  const ac = setting.numbers.ac ?? (context.input === part.id && context.analysis?.kind === 'ac' ? 1 : undefined);
  const shape = AC_SOURCES.includes(part.type) ? waveOf(deck, part, setting, value, context) : `DC ${value}`;
  if (shape === null) return;
  // 電流源の矢は from → to (部品の中を + から − へ)。SPICE の決まりと同じ向き。
  deck.add(current ? 'I' : 'V', part.id, `${from} ${to} ${shape}${ac === undefined ? '' : ` AC ${ac}`}`);
  if (!current) deck.conducts.push([from, to]);
}

/** 半導体のモデルの名前。型番が表に無ければ標準のモデルで代用し、そう言う。違う種類の型番は断る。 */
function modelNameOf(deck: Deck, part: TwoTerminalPart | MultiTerminalPart, setting: SpiceSetting): string | null {
  const wanted = KIND_OF[part.type];
  const written = setting.model ?? part.value;
  if (part.type === 'zener') {
    const volts = written === null ? null : zenerVolts(written);
    if (volts === null || volts <= 0) {
      deck.refuse(part, `ツェナー電圧が分かりません (値に 5.1V と書くか、spice: に ${part.id}: model=5V1 と書きます)`);
      return null;
    }
    return deck.model(`Z${volts}`, { kind: 'D', params: `IS=1e-14 RS=5 CJO=100p BV=${volts} IBV=5m` });
  }
  const color = part.type === 'led' && written !== null && Object.hasOwn(LED_COLORS, written) ? LED_COLORS[written] : undefined;
  if (color !== undefined) return deck.model(`LED_${written}`, color);
  const found = written === null ? null : modelOf(written);
  if (found !== null && found.model.kind === wanted) return deck.model(found.name, found.model);
  if (found !== null) {
    deck.refuse(part, `${safeToken(written ?? '')} は ${found.model.kind} の型番で、記号と合いません`);
    return null;
  }
  if (setting.model !== undefined) {
    deck.refuse(part, `model=${safeToken(setting.model)} のモデルがありません`);
    return null;
  }
  const standard = STANDARD[part.type];
  if (standard === undefined) return null;
  deck.assume(`${part.id}${written === null ? '' : ` (${safeToken(written)})`} は標準の ${part.type} のモデルで代用します (その型番のモデルはありません)`, part.line);
  return deck.model(`STD_${part.type}`, standard);
}

function addTwoTerminal(deck: Deck, part: TwoTerminalPart, ends: Ends, wiper: string | null, setting: SpiceSetting, context: SourceContext): void {
  const { from, to } = ends;
  const { type, id } = part;
  const branch = (letter: string, rest: string | number): void => {
    deck.add(letter, id, `${from} ${to} ${rest}`);
    if (letter !== 'C') deck.conducts.push([from, to]);
  };
  if (type === 'short' || type === 'voltmeter') return;
  if ([...AC_SOURCES, ...DC_SOURCES, 'isource'].includes(type)) return addSource(deck, part, ends, setting, context);
  if (type === 'ammeter') return branch('V', 'DC 0');
  if (KIND_OF[type] !== undefined) {
    const model = modelNameOf(deck, part, setting);
    if (model !== null) branch('D', model);
    return;
  }
  if (/^(switch|button)/.test(type) || type === 'reed') {
    if (setting.state === undefined) deck.refuse(part, `開いているか閉じているか分かりません (spice: に ${id}: state=on か state=off と書きます)`);
    else if (setting.state === 'on') branch('R', ON_OHMS);
    return;
  }
  if (type === 'potentiometer' && wiper !== null) {
    const total = amount(deck, part, setting, 'r');
    const at = setting.numbers.pos;
    if (total === null) return;
    if (at === undefined || at < 0 || at > 1) {
      deck.refuse(part, `つまみの位置が分かりません (spice: に ${id}: pos=50% と書きます。0% が先に書いた番地の側)`);
      return;
    }
    // 端まで回しても 0 Ω にはしない (0 Ω の抵抗は回せない)。
    const [near, far] = [Math.max(total * at, ON_OHMS), Math.max(total * (1 - at), ON_OHMS)];
    deck.add('R', `${id}_a`, `${from} ${wiper} ${near}`, false);
    deck.add('R', `${id}_b`, `${wiper} ${to} ${far}`, false);
    deck.conducts.push([from, wiper], [wiper, to]);
    return;
  }
  if (isCapacitor(type) || type === 'inductor' || isResistor(type)) {
    const letter = isCapacitor(type) ? 'C' : type === 'inductor' ? 'L' : 'R';
    const value = amount(deck, part, setting, letter.toLowerCase() as NumberKey);
    if (value !== null) branch(letter, value);
    return;
  }
  // 残り (スピーカ・ランプなど) は、抵抗として書いたときだけ書き出す。
  if (setting.numbers.r !== undefined && setting.numbers.r > 0) {
    deck.assume(`${id} (${type}) は ${setting.numbers.r} Ω の抵抗として回します`, part.line);
    branch('R', setting.numbers.r);
  } else {
    deck.refuse(part, `この種類は書き出せません (抵抗で代用するなら spice: に ${id}: r=8 と書きます)`);
  }
}

/** 多端子の、SPICE に並べるピン (正式名)。 */
const PIN_ORDER: Readonly<Record<string, readonly string[]>> = {
  NPN: ['collector', 'base', 'emitter'], PNP: ['collector', 'base', 'emitter'],
  NMOS: ['drain', 'gate', 'source'], PMOS: ['drain', 'gate', 'source'],
  NJF: ['drain', 'gate', 'source'], PJF: ['drain', 'gate', 'source'],
  opamp: ['+', '-', 'out'], transformer: ['A1', 'A2', 'B1', 'B2'],
};

function addMultiTerminal(deck: Deck, part: MultiTerminalPart, nodeOfPin: (anchor: string) => string | null, setting: SpiceSetting): void {
  const kind = KIND_OF[part.type];
  const order = PIN_ORDER[kind ?? part.type];
  if (order === undefined) {
    deck.refuse(part, 'この種類は書き出せません (SPICE のモデルがありません)');
    return;
  }
  const pins = order.map(nodeOfPin);
  const loose = order.filter((_, index) => pins[index] === null);
  if (loose.length > 0) {
    deck.refuse(part, `つながっていないピンがあります: ${loose.join(' / ')}`);
    return;
  }
  const [a = '', b = '', c = '', e = ''] = pins as readonly string[];
  if (part.type === 'opamp') {
    const gbw = setting.numbers.gbw ?? DEFAULT_GBW;
    if (gbw <= 0) return deck.refuse(part, 'gbw は 0 より大きい値にします');
    deck.assume(`${part.id}${part.value === null ? '' : ` (${safeToken(part.value)})`} は理想に近いオペアンプで代用します (利得 100 dB・GBW ${gbw / 1e6} MHz・出力は電源で振り切れない)`, part.line);
    deck.add('X', part.id, `${a} ${b} ${c} ${deck.opamp(gbw)}`);
    deck.conducts.push([c, '0']);
    return;
  }
  if (part.type === 'transformer') {
    const { lp, ls, k } = setting.numbers;
    if (lp === undefined || ls === undefined || k === undefined || lp <= 0 || ls <= 0 || k <= 0 || k > 1) {
      deck.refuse(part, `巻線の値が要ります (spice: に ${part.id}: lp=2u ls=8u k=0.99 と書きます。k は 0 より大きく 1 まで)`);
      return;
    }
    const first = deck.add('L', `${part.id}_p`, `${a} ${b} ${lp}`, false);
    const second = deck.add('L', `${part.id}_s`, `${c} ${e} ${ls}`, false);
    deck.add('K', part.id, `${first} ${second} ${k}`, false);
    deck.conducts.push([a, b], [c, e]);
    return;
  }
  const model = modelNameOf(deck, part, setting);
  if (model === null) return;
  if (kind === 'NPN' || kind === 'PNP') {
    deck.add('Q', part.id, `${a} ${b} ${c} ${model}`);
    deck.conducts.push([a, b], [b, c]);
  } else if (kind === 'NMOS' || kind === 'PMOS') {
    // 基板 (バルク) はソースにつなぐ (3 本足の実物と同じ)。
    deck.add('M', part.id, `${a} ${b} ${c} ${c} ${model}`);
    deck.conducts.push([a, c]);
  } else {
    deck.add('J', part.id, `${a} ${b} ${c} ${model}`);
    deck.conducts.push([a, c], [b, c]);
  }
}

/** 電源レール。電圧を書いた `vcc 1,1 5V` は、ほかに電源がつながっていなければ理想の電源を補う。 */
function addRails(deck: Deck, circuit: Circuit, nodeOf: (part: OneTerminalPart) => string, driven: ReadonlySet<string>): void {
  const done = new Map<string, number>();
  for (const part of circuit.parts) {
    if (part.kind !== 'one-terminal' || part.supply === undefined) continue;
    const node = nodeOf(part);
    const volts = Number(part.supply.replace(/V$/, ''));
    if (!Number.isFinite(volts)) {
      deck.refuse(part, `電圧 ${safeToken(part.supply)} を数として読めません`);
      continue;
    }
    const before = done.get(node);
    if (before !== undefined && before !== volts) deck.refuse(part, `同じ節点に ${before} V と ${volts} V の電源レールがあります`);
    if (before !== undefined || node === '0') continue;
    done.set(node, volts);
    if (driven.has(node)) continue;
    deck.add('V', `rail_${part.id}`, `${node} 0 DC ${volts}`, false);
    deck.conducts.push([node, '0']);
    deck.assume(`${part.id} の ${part.supply}${part.supply.endsWith('V') ? '' : ' V'} を、理想の電源として足しました`, part.line);
  }
}

/** 直流で GND に届かない節点のまとまりに、大きな抵抗を 1 本ずつ足す (足さないと動作点が解けない)。 */
function addLeaks(deck: Deck, nodes: readonly string[]): void {
  const parent = new Map(nodes.map((node) => [node, node]));
  const find = (node: string): string => {
    const up = parent.get(node) ?? node;
    return up === node ? node : find(up);
  };
  for (const [a, b] of deck.conducts) parent.set(find(a), find(b));
  const done = new Set([find('0')]);
  for (const node of nodes) {
    const root = find(node);
    if (done.has(root)) continue;
    done.add(root);
    deck.add('R', `leak_${node}`, `${node} 0 ${LEAK_OHMS}`, false);
    deck.assume(`${node} には直流の道が無いので、1 GΩ で GND につなぎました`);
  }
}

const EMPTY_SPEC: SpiceSpec = { line: null, analysis: null, input: null, output: null, parts: new Map() };

export function toSpice(circuit: Circuit, written: SpiceSpec | null): SpiceResult {
  const spec = written ?? EMPTY_SPEC;
  const deck = new Deck();
  const lookup = netLookupOf(circuit);
  const netNames = lookup.nets.map((net) => net.name);
  const cell = (address: Parameters<typeof lookup.ofCell>[0]): string => lookup.ofCell(address) ?? '';
  const joins = circuit.parts.flatMap((part): [string, string][] =>
    (part.kind === 'two-terminal' && part.type === 'short' ? [[cell(part.from), cell(part.to)]] : []));
  const names = nodeNamesOf(circuit, netNames, deck, joins);
  const nothing = { deck: null, analysis: spec.analysis, nodes: [], elements: [], input: null, output: null, frequency: null, cycles: 0 };
  if (names === null) {
    return { ...nothing, refused: [fenceError('ground がありません (0 V の基準が無いと回せません)', null)], assumed: [] };
  }
  const node = (net: string): string => names.get(net) ?? '0';
  const settingOf = (part: PartSpec): SpiceSetting => spec.parts.get(part.id) ?? NO_SETTING;

  // 入口の電源。書いてあればそれ、無ければ波の電源が 1 つだけのときにそれ。
  const waves = circuit.parts.filter((part) => AC_SOURCES.includes(part.type));
  const inputId = spec.input ?? (waves.length === 1 ? (waves[0] as PartSpec).id : null);
  const inputPart = circuit.parts.find((part) => part.id === inputId);
  if (spec.analysis?.kind === 'ac') {
    if (inputPart === undefined) deck.refused.push(fenceError('ac の入口の電源が決まりません (spice: に in: V1 と書きます)', spec.line));
    else if (settingOf(inputPart).numbers.ac === undefined) deck.assume(`${inputPart.id} を ac の入口にして、大きさ 1 で振ります`, inputPart.line);
  }

  const driven = new Set<string>();
  for (const part of circuit.parts) {
    if (part.kind === 'two-terminal' && DC_SOURCES.includes(part.type)) driven.add(node(cell(part.from))).add(node(cell(part.to)));
  }
  for (const part of circuit.parts) {
    if (part.kind === 'two-terminal') {
      const wiper = lookup.ofPin(part.id, 'wiper');
      addTwoTerminal(deck, part, { from: node(cell(part.from)), to: node(cell(part.to)) }, wiper === null ? null : node(wiper), settingOf(part), { analysis: spec.analysis, input: inputId });
    } else if (part.kind === 'multi-terminal') {
      addMultiTerminal(deck, part, (anchor) => {
        const net = lookup.ofPin(part.id, anchor);
        return net === null ? null : node(net);
      }, settingOf(part));
    }
  }
  addRails(deck, circuit, (part) => node(cell(part.at)), driven);
  if (deck.elements.length === 0 && deck.refused.length === 0) deck.refused.push(fenceError('回す部品がありません', null));

  // 素子がつながっている節点だけを見る (名札だけのネットは SPICE に現れない)。
  const used = [...new Set(names.values())].filter((name) => name === '0' || deck.lines.some((line) => line.split(' ').slice(1, 6).includes(name)));
  addLeaks(deck, used);

  const { analysis } = spec;
  const source = analysis?.kind === 'dc' ? deck.elements.find(({ part }) => part === analysis.source)?.element : '';
  if (analysis?.kind === 'dc' && source === undefined && deck.refused.length === 0) {
    deck.refused.push(fenceError(`dc で振る電源 ${safeToken(analysis.source)} がありません`, spec.line));
  }
  const nodes = netNames.map((net) => ({ net, node: node(net) })).filter((row) => used.includes(row.node));
  if (deck.refused.length > 0) return { ...nothing, nodes, refused: deck.refused, assumed: deck.assumed };

  const at = (net: string | null): SpiceNode | null => (net === null ? null : nodes.find((row) => row.net === net) ?? null);
  // `out:` が無ければ、`out` という名前の端子を見る (向きを `out` と書いた端子が 1 つならそれ)。
  const ports = circuit.parts.filter((part): part is OneTerminalPart => part.kind === 'one-terminal' && part.type === 'port');
  const outs = ports.filter((part) => part.direction === 'out');
  const named = ports.find((part) => part.id.toLowerCase() === 'out') ?? (outs.length === 1 ? outs[0] : undefined);
  const outNet = spec.output ?? (named === undefined ? null : cell(named.at));
  const voltage = inputPart?.kind === 'two-terminal' && inputPart.type !== 'isource' ? inputPart : null;
  const input = at(voltage === null ? null : cell(voltage.from));
  return {
    deck: [
      '* tommie-fence circuit',
      ...deck.lines,
      ...deck.tail,
      ...(analysis === null ? [] : [analysisLine(analysis, source ?? '')]),
      '.end',
      '',
    ].join('\n'),
    analysis,
    nodes,
    elements: deck.elements,
    input: input === null || voltage === null ? null : { ...input, ref: node(cell(voltage.to)), part: voltage.id },
    output: at(outNet),
    frequency: inputPart === undefined ? null : settingOf(inputPart).numbers.freq ?? null,
    cycles: analysis?.kind === 'tran' ? waves.reduce((sum, part) => sum + analysis.stop * (settingOf(part).numbers.freq ?? 0), 0) : 0,
    refused: [],
    assumed: deck.assumed,
  };
}
