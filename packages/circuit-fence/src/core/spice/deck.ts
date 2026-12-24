import { fenceError, safeToken } from '../errors.ts';
import type { Circuit } from '../model/circuit.ts';
import { netLookupOf } from '../model/nets.ts';
import type { FenceError, MultiTerminalPart, OneTerminalPart, PartSpec, TwoTerminalPart } from '../types.ts';
import { lookupPartType } from '../parts.ts';
import { readScaled } from '../values.ts';
import { KIND_OF, LED_COLORS, STANDARD, modelOf, zenerVolts } from './models.ts';
import type { SpiceModel } from './models.ts';
import { analysisLine, isTimed, needsInput, needsOutput, sweepsTemperature, sweptSources } from './analysis.ts';
import { TEMPERATURE, scaled } from './spec.ts';
import type { NumberKey, SpiceAnalysis, SpiceSetting, SpiceSpec } from './spec.ts';
import { MAX_CORNERS, waveText } from './wave.ts';
import type { Subcircuit } from './ics.ts';
import { icKeys, placeIc, placeOpampSymbol, stateProblem, supplyProblem } from './placeIc.ts';
import type { PinNode, SettingOf } from './placeIc.ts';

/**
 * 回路図を SPICE のネットリストに書き出す (52 の docs/203)。**計算はしない** — 字を組むだけの純関数。
 *
 * 黙って別の回路にしない: 書き出せない部品が 1 つでもあれば `deck` は null で、部品と理由を `refused` に並べる。
 * 補った物と代用したモデルは `assumed` で言う。相手の字は数・識別子・表のモデルとしてだけ入る。
 */
export type SpiceNode = { readonly net: string; readonly node: string };
/** 部品 1 つと、そこから作った素子。`type` は部品の種類。 */
export type SpiceElement = { readonly part: string; readonly element: string; readonly type: string };

export type SpiceResult = {
  /** 回せるネットリスト。解析が無いときは解析の行も無い。書き出せなかったら null。 */
  readonly deck: string | null;
  readonly analysis: SpiceAnalysis | null;
  readonly nodes: readonly SpiceNode[];
  readonly elements: readonly SpiceElement[];
  /** 利得の分母 (入口の電源 `part` の + 側。`ref` は − 側の節点) と分子の節点。決まらなければ null。 */
  readonly input: (SpiceNode & { readonly ref: string; readonly part: string }) | null;
  readonly output: SpiceNode | null;
  /** `out:` に電流計を書いたときの、その電流計 (`dc` だけ)。 */
  readonly meter: SpiceElement | null;
  /** 入口の電源の周波数 (`freq=`)。書いていなければ null。 */
  readonly frequency: number | null;
  /** 波の電源の周波数を全部 (同じ値は 1 つ)。 */
  readonly frequencies: readonly number[];
  /** `sp` で足した 2 つの口の電源と、基準の抵抗。 */
  readonly ports: { readonly first: string; readonly second: string; readonly ohms: number } | null;
  /** 過渡解析の記録に入る、波の電源の周期の数 (電源が何個もあれば、その和)。 */
  readonly cycles: number;
  readonly refused: readonly FenceError[];
  readonly assumed: readonly FenceError[];
};

/** 理想に近いスイッチの on の抵抗と、直流の道の無い節点を GND につなぐ抵抗。 */
const ON_OHMS = 0.01;
const LEAK_OHMS = 1e9;
const DEFAULT_GBW = 1e6;
/** `sp` の口の抵抗 (`z0=` で替えられる) と、2 つめの口の直流を切る容量。 */
const DEFAULT_Z0 = 50;
const BLOCK_FARADS = 1;
const NO_SETTING: SpiceSetting = { line: null, numbers: {} };

const AC_SOURCES = ['sine', 'square', 'triangle'];
const DC_SOURCES = ['vsource', 'battery', 'solar'];

/** 種類ごとに書ける鍵。ここに無い鍵は断る (効かない鍵を黙って読み飛ばさない)。 */
function allowedKeys(part: PartSpec): readonly string[] {
  const { type } = part;
  if (AC_SOURCES.includes(type)) return ['v', 'ac', 'z0', 'freq', 'offset', 'phase', ...(type === 'square' ? ['duty'] : [])];
  if (DC_SOURCES.includes(type)) return ['v', 'ac', 'z0'];
  if (type === 'isource') return ['i', 'ac'];
  if (type === 'potentiometer') return ['r', 'pos'];
  if (type === 'transformer') return ['lp', 'ls', 'k'];
  if (KIND_OF[type] !== undefined) return ['model'];
  if (/^(switch|button)/.test(type) || type === 'reed') return ['state'];
  if (isCapacitor(type)) return ['c', 'ic'];
  if (type === 'inductor') return ['l', 'ic'];
  if (type === 'ammeter' || type === 'voltmeter' || type === 'short') return [];
  return lookupPartType(type)?.kind === 'two-terminal' ? ['r'] : icKeys(part);
}

const isCapacitor = (type: string): boolean => lookupPartType(type)?.unitSi === lookupPartType('capacitor')?.unitSi;
const isResistor = (type: string): boolean => lookupPartType(type)?.unitSi === lookupPartType('resistor')?.unitSi && type !== 'tline';

const usedKeys = (setting: SpiceSetting): readonly string[] =>
  [...Object.keys(setting.numbers), ...(setting.ic === undefined ? [] : ['ic']), ...(setting.model === undefined ? [] : ['model']), ...(setting.state === undefined ? [] : ['state'])];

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
    const allowed = allowedKeys(part);
    for (const key of usedKeys(setting)) {
      if (allowed.includes(key)) continue;
      const hint = allowed.length === 0 ? '書ける鍵はありません' : `書けるのは ${allowed.map((name) => `${name}=`).join(' / ')}`;
      errors.push(fenceError(`spice の ${safeToken(id)}: ${part.type} に ${key}= は効きません (${hint})`, setting.line, part.line, key));
    }
    for (const problem of [supplyProblem(id, setting), stateProblem(part.type, setting)]) if (problem !== null) errors.push(fenceError(`spice の ${safeToken(id)}: ${problem}`, setting.line, part.line, id));
  }
  const sourceOf = (id: string, what: string): void => {
    const part = byId.get(id);
    if (part !== undefined && [...AC_SOURCES, ...DC_SOURCES, 'isource'].includes(part.type)) return;
    errors.push(fenceError(`spice の ${what}: ${safeToken(id)} は電源の部品 ID ではありません`, spec.line, null, id));
  };
  if (spec.input !== null) sourceOf(spec.input, 'in');
  for (const id of sweptSources(spec.analysis)) sourceOf(id, 'analysis');
  if (sweepsTemperature(spec.analysis) && byId.has(TEMPERATURE)) {
    errors.push(fenceError(`spice の analysis: ${TEMPERATURE} は温度の意味なので、同じ名前の部品は振れません (部品の名前を替えます)`, spec.line, null, TEMPERATURE));
  }
  if (spec.output !== null && byId.get(spec.output)?.type !== 'ammeter') {
    const nets = netLookupOf(circuit).nets.map((net) => net.name);
    if (!nets.includes(spec.output)) {
      errors.push(fenceError(`spice の out: ${safeToken(spec.output)} という名前のネットがありません (あるのは ${nets.join(' / ')})`, spec.line, null, spec.output));
    }
  }
  return errors;
}

/** 節点 `a` と `b` の電圧の差 (a − b)。null は開いたスイッチ。 */
type Tie = { readonly a: string; readonly b: string; readonly drop: number | null };

/** 書き出しの途中の入れ物。関数の外へは出さない。 */
class Deck {
  readonly lines: string[] = [];
  readonly tail: string[] = [];
  readonly elements: Omit<SpiceElement, 'type'>[] = [];
  readonly refused: FenceError[] = [];
  readonly assumed: FenceError[] = [];
  /** 直流で導通する枝 (浮いた節点を見つけるため)。 */
  readonly conducts: (readonly [string, string])[] = [];
  /** 電圧の差が決まっている枝 (直流の電源・電流計・スイッチ)。 */
  readonly ties: Tie[] = [];
  /** 電圧源になる枝と、コイル (コイルと電圧源だけの輪を見つけるため)。 */
  readonly stiff: (readonly [string, string])[] = [];
  readonly coils: { readonly name: string; readonly part: string; readonly from: string; readonly to: string }[] = [];
  /** 雑音を数えるとき、こちらが足した抵抗を黙らせる字。 */
  quiet = '';
  /** `ic=` があるので、動作点を求めずに始めるか。 */
  starts = false;
  ports: { readonly first: string; readonly second: string; readonly ohms: number } | null = null;
  /** 内蔵のモデル (`ics.ts`) で書いた部品。 */
  readonly ics = new Set<string>();
  readonly #names = new Set<string>();
  readonly #nodes = new Set<string>();
  readonly #models = new Map<string, string>();

  refuse(part: PartSpec, message: string): void {
    this.refused.push(fenceError(`${safeToken(part.id)} (${part.type}): ${message}`, part.line, null, part.id));
  }

  assume(message: string, line: number | null = null): void {
    this.assumed.push(fenceError(message, line));
  }

  /** 回路図の節点の名前。`node` が同じ名前を作らないように、先に覚える。 */
  reserve(names: Iterable<string>): void {
    for (const name of names) this.#nodes.add(name.toLowerCase());
  }

  /** こちらで足す節点の名前 (`port1` など)。 */
  node(base: string): string {
    let count = 1;
    while (this.#nodes.has(`${base}${count}`)) count += 1;
    this.#nodes.add(`${base}${count}`);
    return `${base}${count}`;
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

  /** 内蔵の IC。同じ物は 1 度だけ書く。 */
  icModel(part: string, { name, pins, body }: Subcircuit): string {
    this.ics.add(part);
    if (!this.#models.has(name)) {
      this.#models.set(name, name);
      this.tail.push(`.subckt ${name} ${pins.join(' ')}`, ...body, '.ends');
    }
    return name;
  }

  option(text: string): void {
    if (!this.tail.includes(`.options ${text}`)) this.tail.push(`.options ${text}`);
  }

  opamp(gbw: number): string {
    const name = `OPAMP_${String(gbw).replace(/[^A-Za-z0-9]/g, '_')}`;
    if (!this.#models.has(name)) {
      this.#models.set(name, name);
      // 利得 100 dB の 1 次のポール。電源の端子は無いので、出力は振り切れない。
      this.tail.push(
        `.subckt ${name} inp inn out`,
        'G1 0 p inp inn 1e-3', `R1 p 0 1e8${this.quiet}`, `C1 p 0 ${(1e-3 / (2 * Math.PI * gbw)).toPrecision(6)}`, 'E1 out 0 p 0 1',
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
  // `time` と `frequency` は、ngspice の結果の横軸の名前。
  const taken = new Set(['0', 'gnd', 'time', 'frequency']);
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

/** 図の値が決めている鍵 (`r=` など)。`spice:` に同じ鍵があれば、そちらが先に効く。 */
export function valueKeyOf(type: string): NumberKey {
  if (type === 'isource') return 'i';
  if ([...AC_SOURCES, ...DC_SOURCES].includes(type)) return 'v';
  return isCapacitor(type) ? 'c' : type === 'inductor' ? 'l' : 'r';
}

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
  const timed = isTimed(analysis);
  // 時間を回さない解析では、波は真ん中の電圧で止まっている。
  if (analysis !== null && !timed) return `DC ${offset}`;
  if (freq === undefined) {
    if (!timed) return `DC ${offset}`;
    deck.refuse(part, `${analysis.kind} には周波数が要ります (spice: に ${part.id}: freq=1k と書きます)`);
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
  if (analysis === null && start > 0) deck.assume(`${part.id} の phase= は、解析 (analysis:) を書いたときだけ効きます`, part.line);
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
  const kind = context.analysis?.kind;
  const entry = context.input === part.id && needsInput(context.analysis);
  // 入口を 1 つに決めて求める解析では、ほかの電源の ac= を入れない (入れると、極や雑音の答えが変わる)。
  const ac = kind === undefined || kind === 'ac' || !needsInput(context.analysis) ? setting.numbers.ac ?? (entry ? 1 : undefined) : entry ? 1 : undefined;
  if (setting.numbers.ac === 0 && context.input === part.id) {
    deck.refuse(part, '入口の ac= は 0 以外にします (利得の分母になります)');
    return;
  }
  const shape = AC_SOURCES.includes(part.type) ? waveOf(deck, part, setting, value, context) : `DC ${value}`;
  if (shape === null) return;
  // 電流源の矢は from → to (部品の中を + から − へ)。SPICE の決まりと同じ向き。
  if (entry && kind === 'sp') return addFirstPort(deck, part, { from, to }, `${shape} AC 2`, setting);
  if (entry && kind === 'disto') {
    const peak = setting.numbers.ac ?? (AC_SOURCES.includes(part.type) ? value : 0);
    if (peak <= 0) return deck.refuse(part, `disto の入口には振幅が要ります (sine の値に書くか、spice: に ${part.id}: ac=10m と書きます)`);
    deck.assume(`${part.id} の振幅 ${peak} ${current ? 'A' : 'V'} (0-p) でひずみを見積もります`, part.line);
    deck.add(current ? 'I' : 'V', part.id, `${from} ${to} ${shape} AC ${peak} DISTOF1 ${peak}`);
  } else deck.add(current ? 'I' : 'V', part.id, `${from} ${to} ${shape}${ac === undefined ? '' : ` AC ${ac}`}`);
  if (current) return;
  deck.conducts.push([from, to]);
  deck.stiff.push([from, to]);
  if (DC_SOURCES.includes(part.type)) deck.ties.push({ a: from, b: to, drop: value });
}

/** `sp` の入口。電源と回路の間に、基準の抵抗を 1 本はさむ。 */
function addFirstPort(deck: Deck, part: TwoTerminalPart, { from, to }: Ends, shape: string, setting: SpiceSetting): void {
  const ohms = setting.numbers.z0 ?? DEFAULT_Z0;
  if (part.type === 'isource') return deck.refuse(part, 'sp の入口は電圧の電源にします');
  if (ohms <= 0) return deck.refuse(part, 'z0 は 0 より大きい値にします');
  const middle = deck.node('port');
  const first = deck.add('V', part.id, `${middle} ${to} ${shape}`);
  deck.add('R', `port_${part.id}`, `${middle} ${from} ${ohms}`, false);
  deck.conducts.push([from, to]);
  deck.ports = { first, second: '', ohms };
}

/** `sp` の 2 つめの口を、見る節点と GND の間につなぐ。直流は切る (つないだだけで動作点が変わらないように)。 */
function addSecondPort(deck: Deck, output: string): void {
  if (deck.ports === null) return;
  const { first, ohms } = deck.ports;
  const [middle, source] = [deck.node('port'), deck.node('port')];
  deck.add('C', 'port_out', `${output} ${middle} ${BLOCK_FARADS}`, false);
  deck.add('R', 'port_out', `${source} ${middle} ${ohms}`, false);
  const second = deck.add('V', 'port_out', `${source} 0 DC 0 AC 0`, false);
  deck.ports = { first, second, ohms };
  deck.assume(`入口と出口に ${ohms} Ω の口をつないで測ります (出口の口は直流を切ってあります。z0= で替えられます)`);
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

/** 始めの値 (`ic=`) の字。時間波形のときだけ効く。単位が部品と合わなければ断る。 */
function initialOf(deck: Deck, part: TwoTerminalPart, { ic }: SpiceSetting, unit: 'V' | 'A', analysis: SpiceAnalysis | null): string | null {
  if (ic === undefined) return '';
  if (ic.unit !== unit) {
    deck.refuse(part, unit === 'V' ? '容量の ic= は電圧で書きます (ic=5V)' : 'コイルの ic= は電流で書きます (ic=10mA)');
    return null;
  }
  if (!isTimed(analysis)) {
    if (analysis !== null) deck.assume(`${part.id} の ic= は、時間波形 (tran・fft) を回すときだけ効きます`, part.line);
    return '';
  }
  deck.starts = true;
  return ` IC=${ic.value}`;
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
  if (type === 'ammeter') {
    deck.ties.push({ a: from, b: to, drop: 0 });
    deck.stiff.push([from, to]);
    return branch('V', 'DC 0');
  }
  if (KIND_OF[type] !== undefined) {
    const model = modelNameOf(deck, part, setting);
    if (model !== null) branch('D', model);
    return;
  }
  if (/^(switch|button)/.test(type) || type === 'reed') {
    if (setting.state === undefined) deck.refuse(part, `開いているか閉じているか分かりません (spice: に ${id}: state=on か state=off と書きます)`);
    else {
      deck.ties.push({ a: from, b: to, drop: setting.state === 'on' ? 0 : null });
      if (setting.state === 'on') branch('R', ON_OHMS);
    }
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
    if (value === null) return;
    const initial = letter === 'R' ? '' : initialOf(deck, part, setting, letter === 'L' ? 'A' : 'V', context.analysis);
    if (initial === null) return;
    if (letter === 'L') {
      deck.coils.push({ name: deck.add('L', id, `${from} ${to} ${value}${initial}`), part: id, from, to });
      deck.conducts.push([from, to]);
    } else branch(letter, `${value}${initial}`);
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

function addMultiTerminal(deck: Deck, part: MultiTerminalPart, parts: readonly PartSpec[], pinNode: PinNode, settingOf: SettingOf): void {
  const setting = settingOf(part);
  if (setting.state === 'off') return deck.assume(`${part.id}${part.value === null ? '' : ` (${safeToken(part.value)})`} は外して計算しました (足は開いたまま。${part.id} が出す電圧と電流は入っていません)`, part.line);
  const kind = KIND_OF[part.type];
  const order = PIN_ORDER[kind ?? part.type];
  if (order === undefined) return placeIc(deck, part, parts, pinNode, settingOf);
  const pins = order.map((anchor) => pinNode(part.id, anchor));
  const loose = order.filter((_, index) => pins[index] === null);
  if (loose.length > 0) {
    deck.refuse(part, `つながっていないピンがあります: ${loose.join(' / ')}`);
    return;
  }
  const [a = '', b = '', c = '', e = ''] = pins as readonly string[];
  if (part.type === 'opamp') {
    const gbw = setting.numbers.gbw ?? DEFAULT_GBW;
    if (gbw <= 0) return deck.refuse(part, 'gbw は 0 より大きい値にします');
    if (placeOpampSymbol(deck, part, [a, b, c], setting)) return;
    deck.assume(`${part.id}${part.value === null ? '' : ` (${safeToken(part.value)})`} は理想に近いオペアンプで代用します (利得 100 dB・GBW ${gbw / 1e6} MHz・出力は電源で振り切れない。振り切れさせるなら spice: に ${part.id}: vp=5 vn=0 と電源の電圧を書きます)`, part.line);
    deck.add('X', part.id, `${a} ${b} ${c} ${deck.opamp(gbw)}`);
    deck.conducts.push([c, '0']);
    deck.stiff.push([c, '0']);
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
    deck.coils.push({ name: first, part: `${part.id} (1 次側)`, from: a, to: b }, { name: second, part: `${part.id} (2 次側)`, from: c, to: e });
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

/** GND から電源・電流計・閉じたスイッチだけをたどって届く節点の電圧と、開いたスイッチの先の節点。 */
function reachOf(ties: readonly Tie[]): { readonly volts: ReadonlyMap<string, number>; readonly cut: ReadonlySet<string> } {
  const volts = new Map([['0', 0]]);
  const cut = new Set<string>();
  const spread = (from: string, seen: (node: string) => boolean, reach: (node: string, value: number, open: boolean) => void): void => {
    for (const { a, b, drop } of ties) {
      if (a === from && !seen(b)) reach(b, -(drop ?? 0), drop === null);
      if (b === from && !seen(a)) reach(a, drop ?? 0, drop === null);
    }
  };
  // Map と Set は、回しながら足した分も続けて回る。
  for (const [node, level] of volts) {
    spread(node, (next) => volts.has(next), (next, step, open) => {
      if (!open) volts.set(next, level + step);
      else if (node !== '0') cut.add(next);
    });
  }
  for (const node of cut) spread(node, (next) => volts.has(next) || cut.has(next), (next) => cut.add(next));
  return { volts, cut };
}

/** 直流の電源から、GND を通らずに導通する枝でつながっている節点。 */
function fedBy(deck: Deck): ReadonlySet<string> {
  const fed = new Set(deck.ties.filter(({ drop }) => drop !== null && drop !== 0).flatMap(({ a, b }) => [a, b]).filter((node) => node !== '0'));
  for (const node of fed) {
    for (const [a, b] of deck.conducts) {
      if (a === node && b !== '0') fed.add(b);
      if (b === node && a !== '0') fed.add(a);
    }
  }
  return fed;
}

/**
 * 電源レール (`vcc` `vee`)。電源がつながっていなければ、書いてある電圧の理想の電源を補う。
 * 電圧も電源も無いレールは、0 V のまま回すと答えが黙って嘘になるので断る。
 */
function addRails(deck: Deck, circuit: Circuit, nodeOf: (part: OneTerminalPart) => string): void {
  const rails = circuit.parts.filter((part): part is OneTerminalPart => part.kind === 'one-terminal' && (part.type === 'vcc' || part.type === 'vee'));
  const done = new Map<string, number>();
  const offNote = (part: OneTerminalPart): void => deck.assume(`${part.id} は開いたスイッチの先なので、電源を足していません`, part.line);
  for (const part of rails.filter(({ supply }) => supply !== undefined)) {
    const node = nodeOf(part);
    const supply = part.supply ?? '';
    const volts = Number(supply.replace(/V$/, ''));
    if (!Number.isFinite(volts)) {
      deck.refuse(part, `電圧 ${safeToken(supply)} を数として読めません`);
      continue;
    }
    const before = done.get(node);
    if (before !== undefined && before !== volts) deck.refuse(part, `同じ節点に ${before} V と ${volts} V の電源レールがあります`);
    if (before !== undefined || node === '0') continue;
    done.set(node, volts);
    const reach = reachOf(deck.ties);
    const known = reach.volts.get(node);
    if (known !== undefined) {
      if (Math.abs(known - volts) > Math.abs(volts) * 0.01) {
        deck.assume(`${part.id} の記号は ${supply} ですが、つないだ電源では ${Number(known.toPrecision(4))} V なので、そちらで回します`, part.line);
      }
      continue;
    }
    if (reach.cut.has(node)) {
      offNote(part);
      continue;
    }
    deck.add('V', `rail_${part.id}`, `${node} 0 DC ${volts}`, false);
    deck.ties.push({ a: node, b: '0', drop: volts });
    deck.stiff.push([node, '0']);
    deck.conducts.push([node, '0']);
    deck.assume(`${part.id} の ${supply}${supply.endsWith('V') ? '' : ' V'} を、理想の電源として足しました`, part.line);
  }
  const { volts, cut } = reachOf(deck.ties);
  const fed = fedBy(deck);
  for (const part of rails.filter(({ supply }) => supply === undefined)) {
    const node = nodeOf(part);
    if (volts.has(node)) continue;
    if (cut.has(node)) offNote(part);
    else if (fed.has(node)) deck.assume(`${part.id} には電圧が書いていないので、つながっている電源だけで回します`, part.line);
    else deck.refuse(part, `電圧が分かりません (${part.id}: ${part.type} 列,行 5V のように電圧を書くか、電源をつなぎます)`);
  }
}

/** コイルの直流の抵抗として足す値。 */
const COIL_OHMS = 0.001;

/**
 * 電源とコイルだけの輪 (電源に直にかけたコイルやトランス) に、小さな抵抗を 1 本ずつ入れる。
 * 輪のままだと直流の式が解けず、ngspice は**途中の値を答えとして返す**ことがある。
 */
function breakCoilLoops(deck: Deck): void {
  const parent = new Map<string, string>();
  const find = (node: string): string => {
    const up = parent.get(node) ?? node;
    return up === node ? node : find(up);
  };
  for (const [a, b] of deck.stiff) parent.set(find(a), find(b));
  for (const { name, part, from, to } of deck.coils) {
    if (find(from) !== find(to)) {
      parent.set(find(from), find(to));
      continue;
    }
    const middle = deck.node('coil');
    const at = deck.lines.findIndex((line) => line.startsWith(`${name} `));
    const value = (deck.lines[at] ?? '').split(' ').slice(3).join(' ');
    deck.lines[at] = `${name} ${from} ${middle} ${value}`;
    deck.add('R', `coil_${name}`, `${middle} ${to} ${COIL_OHMS}${deck.quiet}`, false);
    deck.assume(`${part} は電源かほかのコイルと輪になっている (直流では短絡) ので、1 mΩ を直列に入れました`);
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
    deck.add('R', `leak_${node}`, `${node} 0 ${LEAK_OHMS}${deck.quiet}`, false);
    deck.assume(`${node} には直流の道が無いので、1 GΩ で GND につなぎました`);
  }
}

/** 素子の行の、節点が並ぶ所。IC (`X`) は足の数だけ、終わりの名前の手前まで。 */
const nodesOf = (line: string): readonly string[] => line.split(' ').slice(1, line.startsWith('X') ? -1 : 6);

const EMPTY_SPEC: SpiceSpec = { line: null, analysis: null, input: null, output: null, temp: null, parts: new Map() };

export function toSpice(circuit: Circuit, written: SpiceSpec | null): SpiceResult {
  const spec = written ?? EMPTY_SPEC;
  const deck = new Deck();
  const lookup = netLookupOf(circuit);
  const netNames = lookup.nets.map((net) => net.name);
  const cell = (address: Parameters<typeof lookup.ofCell>[0]): string => lookup.ofCell(address) ?? '';
  const joins = circuit.parts.flatMap((part): [string, string][] =>
    (part.kind === 'two-terminal' && part.type === 'short' ? [[cell(part.from), cell(part.to)]] : []));
  const names = nodeNamesOf(circuit, netNames, deck, joins);
  const { analysis } = spec;
  const nothing = { deck: null, analysis, nodes: [], elements: [], input: null, output: null, meter: null, frequency: null, frequencies: [], ports: null, cycles: 0 };
  if (names === null) {
    return { ...nothing, refused: [fenceError('ground がありません (0 V の基準が無いと回せません)', null)], assumed: [] };
  }
  deck.reserve(names.values());
  if (analysis?.kind === 'noise') deck.quiet = ' noisy=0';
  const node = (net: string): string => names.get(net) ?? '0';
  const settingOf = (part: PartSpec): SpiceSetting => spec.parts.get(part.id) ?? NO_SETTING;

  // 入口の電源。書いてあればそれ、無ければ波の電源が 1 つだけのときにそれ。
  const waves = circuit.parts.filter((part) => AC_SOURCES.includes(part.type));
  const inputId = spec.input ?? (waves.length === 1 ? (waves[0] as PartSpec).id : null);
  const inputPart = circuit.parts.find((part) => part.id === inputId);
  if (analysis !== null && needsInput(analysis)) {
    if (inputPart === undefined) deck.refused.push(fenceError(`${analysis.kind} の入口の電源が決まりません (spice: に in: V1 と書きます)`, spec.line));
    else if (analysis.kind === 'ac') {
      if (settingOf(inputPart).numbers.ac === undefined) deck.assume(`${inputPart.id} を ac の入口にして、大きさ 1 で振ります`, inputPart.line);
      const others = circuit.parts.filter((part) => part.id !== inputId && (settingOf(part).numbers.ac ?? 0) !== 0).map(({ id }) => id);
      if (others.length > 0) deck.assume(`${others.join('・')} にも ac= があるので、出口は ${inputPart.id} と両方の分です (利得の分母は ${inputPart.id} だけ)`);
    }
  }
  // `out:` が無ければ、`out` という名前の端子を見る (向きを `out` と書いた端子が 1 つならそれ)。
  const ports = circuit.parts.filter((part): part is OneTerminalPart => part.kind === 'one-terminal' && part.type === 'port');
  const outs = ports.filter((part) => part.direction === 'out');
  const named = ports.find((part) => part.id.toLowerCase() === 'out') ?? (outs.length === 1 ? outs[0] : undefined);
  const wantsMeter = spec.output !== null && !netNames.includes(spec.output);
  const outNet = wantsMeter ? null : spec.output ?? (named === undefined ? null : cell(named.at));
  if (wantsMeter && analysis !== null && analysis.kind !== 'dc' && analysis.kind !== 'op') {
    deck.refused.push(fenceError(`out: に電流計 (${safeToken(spec.output ?? '')}) を書けるのは dc だけです (ほかの解析ではネットの名前を書きます)`, spec.line));
  } else if (needsOutput(analysis) && (outNet === null || node(outNet) === '0')) {
    deck.refused.push(fenceError(`${analysis?.kind ?? ''} の見る場所が決まりません (端子に out と名付けるか、spice: に out: ネットの名前 と書きます。GND は見られません)`, spec.line));
  }

  for (const part of circuit.parts) {
    if (part.kind === 'two-terminal') {
      const wiper = lookup.ofPin(part.id, 'wiper');
      addTwoTerminal(deck, part, { from: node(cell(part.from)), to: node(cell(part.to)) }, wiper === null ? null : node(wiper), settingOf(part), { analysis, input: inputId });
    } else if (part.kind === 'multi-terminal') {
      addMultiTerminal(deck, part, circuit.parts, (id, anchor) => {
        const net = lookup.ofPin(id, anchor);
        return net === null ? null : node(net);
      }, settingOf);
    }
  }
  if (deck.ics.size > 0) {
    const ids = [...deck.ics].join('・');
    // 小さい振幅の式では、IC の振り切れと切り替わりが 0 と出る。0 % を答えにしない。
    if (analysis?.kind === 'disto') deck.refused.push(fenceError(`disto は ${ids} のひずみを数えられません (tran か fft で見ます)`, spec.line));
    if (analysis?.kind === 'noise') deck.assume(`${ids} の中の雑音は数えていません (モデルに入っていません)`);
  }
  addRails(deck, circuit, (part) => node(cell(part.at)));
  if (analysis?.kind === 'sp' && outNet !== null && node(outNet) !== '0') addSecondPort(deck, node(outNet));
  breakCoilLoops(deck);
  if (deck.elements.length === 0 && deck.refused.length === 0) deck.refused.push(fenceError('回す部品がありません', null));

  // 素子がつながっている節点だけを見る (名札だけのネットは SPICE に現れない)。
  const used = [...new Set(names.values())].filter((name) => name === '0' || deck.lines.some((line) => nodesOf(line).includes(name)));
  addLeaks(deck, used);

  if (outNet !== null && analysis !== null && analysis.kind !== 'op' && circuit.parts.some((part) => settingOf(part).state === 'off') && !used.includes(node(outNet))) {
    deck.refused.push(fenceError(`見る場所 ${safeToken(outNet)} には、計算する部品がつながっていません (外した部品だけにつながっています)`, spec.line));
  }

  const elementOf = (id: string): string | undefined => deck.elements.find(({ part }) => part === id)?.element;
  for (const id of sweptSources(analysis)) {
    if (elementOf(id) === undefined && deck.refused.length === 0) deck.refused.push(fenceError(`dc で振る電源 ${safeToken(id)} がありません`, spec.line));
  }
  if (deck.starts) deck.assume('ic= があるので、動作点を求めずに始めます (ic= の無い容量は 0 V、コイルは 0 A から)。動作点の欄は、ic= を使わない直流の値です');
  if (spec.temp !== null && sweepsTemperature(analysis)) deck.assume('温度を振るので、spice: の temp: は使いません', spec.line);
  const nodes = netNames.map((net) => ({ net, node: node(net) })).filter((row) => used.includes(row.node));
  if (deck.refused.length > 0) return { ...nothing, nodes, refused: deck.refused, assumed: deck.assumed };

  const at = (net: string | null): SpiceNode | null => (net === null ? null : nodes.find((row) => row.net === net) ?? null);
  const voltage = inputPart?.kind === 'two-terminal' && inputPart.type !== 'isource' ? inputPart : null;
  const input = at(voltage === null ? null : cell(voltage.from));
  const measured = inputPart?.kind === 'two-terminal'
    ? { element: elementOf(inputPart.id) ?? '', from: node(cell(inputPart.from)), to: node(cell(inputPart.to)), current: inputPart.type === 'isource' }
    : null;
  const line = analysis === null ? null : analysisLine(analysis, { elementOf: (id) => elementOf(id) ?? '', input: measured, output: outNet === null ? '' : node(outNet) });
  const elements = deck.elements.map((row) => ({ ...row, type: circuit.parts.find(({ id }) => id === row.part)?.type ?? '' }));
  const wavesOf = waves.map((part) => settingOf(part).numbers.freq ?? 0).filter((hertz) => hertz > 0);
  return {
    deck: [
      '* tommie-fence circuit',
      ...deck.lines,
      ...deck.tail,
      ...(spec.temp === null || sweepsTemperature(analysis) ? [] : [`.temp ${spec.temp}`]),
      ...(line === null ? [] : [`${line}${deck.starts ? ' uic' : ''}`]),
      '.end',
      '',
    ].join('\n'),
    analysis,
    nodes,
    elements,
    input: input === null || voltage === null ? null : { ...input, ref: node(cell(voltage.to)), part: voltage.id },
    output: at(outNet),
    meter: wantsMeter ? elements.find(({ part }) => part === spec.output) ?? null : null,
    frequency: inputPart === undefined ? null : settingOf(inputPart).numbers.freq ?? null,
    frequencies: [...new Set(wavesOf)],
    ports: deck.ports,
    cycles: isTimed(analysis) ? wavesOf.reduce((sum, hertz) => sum + (analysis.stop - analysis.start) * hertz, 0) : 0,
    refused: [],
    assumed: deck.assumed,
  };
}
