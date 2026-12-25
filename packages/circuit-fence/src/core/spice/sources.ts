import { safeToken } from '../errors.ts';
import { KICAD } from '../kicadPart.ts';
import { lookupPartType } from '../parts.ts';
import type { TwoTerminalPart } from '../types.ts';
import { readScaled } from '../values.ts';
import { isTimed, needsInput } from './analysis.ts';
import { MOVING } from './deckLines.ts';
import type { Deck } from './deckLines.ts';
import type { SourceWave } from './kicadDevice.ts';
import { scaled } from './spec.ts';
import type { NumberKey, PwlPoint, SpiceAnalysis, SpiceSetting } from './spec.ts';
import { MAX_CORNERS, waveText } from './wave.ts';

/** 電源の書き出しと、部品の値の読み方。 */

export const AC_SOURCES = ['sine', 'square', 'triangle'];
export const DC_SOURCES = ['vsource', 'battery', 'solar'];

/** `sp` の口の抵抗 (`z0=` で替えられる) と、2 つめの口の直流を切る容量。 */
const DEFAULT_Z0 = 50;
const BLOCK_FARADS = 1;

/** 容量の仲間か (値の単位で決める)。 */
export const isCapacitor = (type: string): boolean => lookupPartType(type)?.unitSi === lookupPartType('capacitor')?.unitSi;

export type Ends = { readonly from: string; readonly to: string };

/** 図の値が決めている鍵 (`r=` など)。`spice:` に同じ鍵があれば、そちらが先に効く。 */
export function valueKeyOf(type: string): NumberKey {
  if (type === 'isource') return 'i';
  if ([...AC_SOURCES, ...DC_SOURCES].includes(type)) return 'v';
  return isCapacitor(type) ? 'c' : type === 'inductor' ? 'l' : 'r';
}

/** 値を数で。`spice:` の鍵が先、無ければ図の値。どちらも無ければ断る。 */
export function amount(deck: Deck, part: TwoTerminalPart, setting: SpiceSetting, key: NumberKey, positive = true): number | null {
  // KiCad の電源の記号には、負の値 (`VDC -5`) がそのまま添えてある。フェンスの電源は、番地の順で向きを決める。
  const isNegative = !positive && part.written === KICAD && part.value?.startsWith('-') === true;
  const read = part.value === null ? null : readScaled(part.type, isNegative ? part.value.slice(1) : part.value);
  const value = setting.numbers[key] ?? (read === null ? null : scaled(read.digits, read.prefix) * (isNegative ? -1 : 1));
  if (value === null) {
    const hint = part.written === KICAD ? '記号の後ろに値を書くか、' : '';
    deck.refuse(part, `${part.value === null ? '値がありません' : `値 ${safeToken(part.value)} を数として読めません`} (${hint}spice: に ${part.id}: ${key}=… と書きます)`);
    return null;
  }
  if (positive && value <= 0) {
    deck.refuse(part, `${key} は 0 より大きい値にします`);
    return null;
  }
  return value;
}

export type SourceContext = {
  readonly analysis: SpiceAnalysis | null;
  readonly input: string | null;
  /** KiCad の記号が決める波の形 (`Simulation_SPICE/ISIN` など)。種類 (`sine`) で決まるときは無い。 */
  readonly wave?: SourceWave | undefined;
};

/** 波の電源。図の値は**振幅** (0-p)。 */
function waveOf(deck: Deck, part: TwoTerminalPart, setting: SpiceSetting, peak: number, wave: string, analysis: SpiceAnalysis | null): string | null {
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
  if (timed) deck.assume(`${part.id} の ${peak} ${part.type === 'isource' ? 'A' : 'V'} は振幅 (0-p) として回します`, part.line);
  // `DC` を添えると、ngspice は t = 0 の値ではなくそちらから回し始める。
  const rest = timed ? '' : `DC ${offset} `;
  if (wave === 'sine') return `${rest}SIN(${offset} ${peak} ${freq} 0 0 ${phase})`;
  if (duty <= 0.001 || duty >= 0.999) {
    deck.refuse(part, 'duty は 0% と 100% の間にします');
    return null;
  }
  const start = (((phase / 360) % 1) + 1) % 1;
  if (analysis === null && start > 0) deck.assume(`${part.id} の phase= は、解析 (analysis:) を書いたときだけ効きます`, part.line);
  const text = waveText(
    { type: wave === 'triangle' ? 'triangle' : 'square', low: offset - peak, high: offset + peak, period: 1 / freq, start, duty },
    timed ? analysis.stop : null,
  );
  if (text === null) {
    deck.refuse(part, `長さの中に周期が多すぎます (折れ点は ${MAX_CORNERS} 個まで。tran の長さを短くするか、freq を下げます)`);
    return null;
  }
  return `${rest}${text}`;
}

export function addSource(deck: Deck, part: TwoTerminalPart, { from, to }: Ends, setting: SpiceSetting, context: SourceContext): void {
  const current = part.type === 'isource';
  if (context.wave === 'pwl' && setting.pwl === undefined) return deck.refuse(part, `折れ線の点がありません (spice: に ${part.id}: pwl=0:0,1m:5 のように「時刻:高さ」を並べます)`);
  // 折れ線は点が高さを決めるので、図の値は使わない。
  const value = setting.pwl === undefined ? amount(deck, part, setting, current ? 'i' : 'v', false) : MOVING;
  if (value === null) return;
  if (setting.pwl !== undefined && part.value !== null) deck.assume(`${part.id} は、図の値ではなく pwl= の折れ線で回します`, part.line);
  const kind = context.analysis?.kind;
  const entry = context.input === part.id && needsInput(context.analysis);
  // 入口を 1 つに決めて求める解析では、ほかの電源の ac= を入れない (入れると、極や雑音の答えが変わる)。
  const ac = kind === undefined || kind === 'ac' || !needsInput(context.analysis) ? setting.numbers.ac ?? (entry ? 1 : undefined) : entry ? 1 : undefined;
  if (setting.numbers.ac === 0 && context.input === part.id) {
    deck.refuse(part, '入口の ac= は 0 以外にします (利得の分母になります)');
    return;
  }
  const wave = context.wave ?? (AC_SOURCES.includes(part.type) ? part.type : null);
  const shape = setting.pwl !== undefined ? pwlShape(setting.pwl, context.analysis)
    : wave === null ? `DC ${value}` : waveOf(deck, part, setting, value, wave, context.analysis);
  if (shape === null) return;
  // 電流源の矢は from → to (部品の中を + から − へ)。SPICE の決まりと同じ向き。
  if (entry && kind === 'sp') return addFirstPort(deck, part, { from, to }, `${shape} AC 2`, setting);
  if (entry && kind === 'disto') {
    const peak = setting.numbers.ac ?? (wave === null || wave === 'pwl' ? 0 : value);
    if (peak <= 0) return deck.refuse(part, `disto の入口には振幅が要ります (sine の値に書くか、spice: に ${part.id}: ac=10m と書きます)`);
    deck.assume(`${part.id} の振幅 ${peak} ${current ? 'A' : 'V'} (0-p) でひずみを見積もります`, part.line);
    deck.add(current ? 'I' : 'V', part.id, `${from} ${to} ${shape} AC ${peak} DISTOF1 ${peak}`);
  } else deck.add(current ? 'I' : 'V', part.id, `${from} ${to} ${shape}${ac === undefined ? '' : ` AC ${ac}`}`);
  if (current) return;
  deck.conducts.push([from, to]);
  deck.stiff.push([from, to]);
  if (DC_SOURCES.includes(part.type)) deck.ties.push({ a: from, b: to, drop: value });
}

/** 折れ線の電源の字。時間を回さない解析では、始めの高さで止まっている。 */
const pwlShape = (points: readonly PwlPoint[], analysis: SpiceAnalysis | null): string => (analysis !== null && !isTimed(analysis)
  ? `DC ${points[0]?.[1] ?? 0}`
  : `PWL(${points.map(([seconds, level]) => `${seconds} ${level}`).join(' ')})`);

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
export function addSecondPort(deck: Deck, output: string): void {
  if (deck.ports === null) return;
  const { first, ohms } = deck.ports;
  const [middle, source] = [deck.node('port'), deck.node('port')];
  deck.add('C', 'port_out', `${output} ${middle} ${BLOCK_FARADS}`, false);
  deck.add('R', 'port_out', `${source} ${middle} ${ohms}`, false);
  const second = deck.add('V', 'port_out', `${source} 0 DC 0 AC 0`, false);
  deck.ports = { first, second, ohms };
  deck.assume(`入口と出口に ${ohms} Ω の口をつないで測ります (出口の口は直流を切ってあります。z0= で替えられます)`);
}
