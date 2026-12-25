import { GATE, headOf, packageOf } from './compareParts.ts';
import type { ComparedPart, PartsTable, ValueMismatch } from './compareParts.ts';
import { lookupBoardPart } from './parts/boards.ts';

/**
 * 突き合わせ (`compare.ts`) のうち、**描き方が図の種類で違うのがふつうの物**を同じ端に読む所。
 *
 * - 電源: 回路図は `vcc` と `ground` の記号、基板図は基板の外の電源や計器のピン (`PS.+` `AD.GND`)
 * - IC の電源ピン: 回路図のオペアンプやゲートの記号には無く、基板図の IC にはある
 * - 計器: 回路図は電圧計や信号源の記号 (`l=CH1`)、基板図は計器のピン (`AD.1+`)
 *
 * **ピンの名前から意味の決まる物だけ**を読む。電源が何種類もあって、どれがどれか決まらない図では読まない。純関数。
 */

export type Net = { readonly name: string; readonly refs: readonly string[] };
/** 比べる名前。 */
export type PinKey = { readonly part: string; readonly pin: string };
/** 基準の図の記号と同じ所につながるはずの、この図のピン。`net` は基準のネットの番号、`written` は基準での呼び名。 */
export type Link = { readonly ref: string; readonly net: number; readonly written: string };

type Pole = 'plus' | 'minus' | 'ground';
type Terminal = { readonly ref: string; readonly id: string; readonly pin: string; readonly net: number; readonly isAlone: boolean; readonly part: ComparedPart };
type Source = { readonly ref: string; readonly net: number; readonly pole: Pole; readonly volts: string | null };

const VOLTS = /^\+?(\d+(?:\.\d+)?)V(\d*)$/;
const GENERIC_PLUS = /^(?:\+|V\+|VBUS|VCC\+?|VDD)$/;
const GENERIC_MINUS = /^(?:V-|VEE|VCC-)$/;
const GROUND = /^(?:-|GND\d*|VSS|0V)$/;

/** `5V` `+5V` → `5`、`3V3` → `3.3`。電圧の名前でなければ null。 */
function voltsOf(written: string): string | null {
  const [, whole, fraction] = VOLTS.exec(written.trim().toUpperCase().replace(/\s/g, '')) ?? [];
  if (whole === undefined) return /^\d+(?:\.\d+)?$/.test(written.trim()) ? `${Number(written)}` : null;
  return `${Number(fraction ? `${whole}.${fraction}` : whole)}`;
}

/** 機器のラベルや電池の値に、**1 つだけ**書いてある電圧 (`電源 12V` → `12`)。幅 (`0-12V`) や 2 つ以上なら null。 */
function writtenVolts(text: string | undefined): string | null {
  const plain = (text ?? '').normalize('NFKC');
  const found = [...plain.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*V(?![A-Za-z])/g)];
  if (found.length === 0) return voltsOf(plain);
  return found.length === 1 && !/[\d.]\s*V?\s*[-~–〜/]\s*$/.test(plain.slice(0, found[0]!.index)) ? `${Number(found[0]![1])}` : null;
}

/** `V1.1` → `V1`。 */
const idOf = (ref: string): string => (ref.includes('.') ? ref.slice(0, ref.indexOf('.')) : ref);

const terminalsOf = (nets: readonly Net[], parts: PartsTable): readonly Terminal[] => nets.flatMap(({ refs }, net) => refs.flatMap((ref) => {
  const dot = ref.indexOf('.');
  const id = dot < 0 ? ref : ref.slice(0, dot);
  const part = parts.get(id);
  return part === undefined ? [] : [{ ref, id, pin: dot < 0 ? '' : ref.slice(dot + 1), net, isAlone: refs.length === 1, part }];
}));

// ---- 基準の図の電源

const PLUS_SYMBOLS = new Set(['vcc', 'vdd']);
const isUsb = (type: string): boolean => type.startsWith('usb');
const isCell = (type: string): boolean => type === 'battery' || type === 'vsource';

function baseSources(terminals: readonly Terminal[]): readonly Source[] {
  return terminals.flatMap(({ ref, id, pin, net, part }): Source[] => {
    const type = headOf(part.type);
    const volts = voltsOf(part.value ?? '');
    if (type === 'ground') return [{ ref, net, pole: 'ground', volts: null }];
    if (PLUS_SYMBOLS.has(type)) return [{ ref, net, pole: 'plus', volts }];
    if (type === 'vee') return [{ ref, net, pole: 'minus', volts }];
    if (type === 'port' && (voltsOf(id) !== null || GENERIC_PLUS.test(id))) return [{ ref, net, pole: 'plus', volts: voltsOf(id) }];
    if (isCell(type) && (pin === '1' || pin === '2')) return [{ ref, net, pole: pin === '1' ? 'plus' : 'ground', volts }];
    if (isUsb(type) && (pin === 'VBUS' || pin === 'GND')) return [{ ref, net, pole: pin === 'GND' ? 'ground' : 'plus', volts: '5' }];
    return [];
  });
}

/** 基準の図の電源の線。`at` は、つながるはずのネットを返す (決まらなければ null)。 */
type Rails = { readonly at: (pole: Pole, volts: string | null) => Source | null; readonly hasMinus: boolean };

function railsOf(sources: readonly Source[]): Rails {
  const symbol = sources.find(({ pole, ref }) => pole === 'ground' && !ref.includes('.'));
  const cells = sources.filter(({ pole, ref }) => pole === 'ground' && ref.includes('.'));
  // GND の記号があればそれが基準。無ければ、電源が 1 つのときの - の端。
  const ground = symbol ?? (new Set(cells.map(({ net }) => net)).size === 1 ? cells[0]! : null);
  const isElsewhere = ({ net }: Source): boolean => net !== ground?.net;
  const plus = sources.filter((one) => one.pole === 'plus' && isElsewhere(one));
  // 両電源を電池 2 つで描いた図の、下の電池の - は負の電源。
  const minus = sources.filter((one) => one.pole === 'minus' || (one.pole === 'ground' && one.ref.includes('.') && symbol !== undefined && isElsewhere(one)));
  const single = (some: readonly Source[]): Source | null => {
    const nets = new Set(some.map(({ net }) => net));
    const volts = new Set(some.map((one) => one.volts));
    return nets.size === 1 || (some.length > 0 && volts.size === 1 && !volts.has(null)) ? some[0]! : null;
  };
  return {
    hasMinus: minus.length > 0,
    at: (pole, volts) => {
      if (pole === 'ground') return ground;
      const some = pole === 'plus' ? plus : minus;
      const named = volts === null ? [] : some.filter((one) => one.volts === volts);
      if (named.length > 0) return single(named);
      return volts === null || some.every((one) => one.volts === null) ? single(some) : null;
    },
  };
}

// ---- この図の電源の端

/** 基準の図に同じ名前で出てくるピンか (名前で比べられるので、電源として読まない)。 */
type IsNamed = (id: string, pin: string) => boolean;

function poleOf(pin: string): { readonly pole: Pole; readonly volts: string | null } | null {
  if (GROUND.test(pin)) return { pole: 'ground', volts: null };
  if (GENERIC_MINUS.test(pin)) return { pole: 'minus', volts: null };
  if (GENERIC_PLUS.test(pin)) return { pole: 'plus', volts: null };
  const volts = voltsOf(pin);
  return volts === null || /^\d+$/.test(pin) ? null : { pole: 'plus', volts };
}

/** `+` と `-` の 2 本だけの機器 (電源)。スピーカーやモーターも同じ形なので、基準の図に無い物が 1 つだけのときに限る。 */
function unitsOf(terminals: readonly Terminal[], base: PartsTable): ReadonlySet<string> {
  const pins = new Map<string, readonly string[]>();
  for (const { id, pin } of terminals) pins.set(id, [...(pins.get(id) ?? []), pin]);
  const isPair = (id: string): boolean => pins.get(id)!.length === 2 && pins.get(id)!.includes('+') && pins.get(id)!.includes('-');
  const isSource = (id: string): boolean => base.has(id) && isCell(headOf(base.get(id)!.type));
  const pairs = [...new Set(terminals.filter(({ part }) => part.type === 'device').map(({ id }) => id))].filter(isPair);
  const known = pairs.filter(isSource);
  const unknown = pairs.filter((id) => !base.has(id));
  return new Set(known.length > 0 ? known : unknown.length === 1 ? unknown : []);
}

/**
 * この図の電源の端を、基準の図の電源の線に結び付ける。結び付いた端は、その線につながっていなければ「合わない」になる。
 * つないでいない + の端は、ほかの端が電源を出しているなら使っていないだけなので、読まない。
 * `values` は、つながるはずの線と違う電圧を書いた電源。
 */
export function supplyLinks(
  base: { readonly nets: readonly Net[]; readonly parts: PartsTable }, here: { readonly nets: readonly Net[]; readonly parts: PartsTable },
): { readonly links: readonly Link[]; readonly symbols: readonly string[]; readonly values: readonly ValueMismatch[] } {
  const baseTerminals = terminalsOf(base.nets, base.parts);
  const sources = baseSources(baseTerminals);
  const rails = railsOf(sources);
  const terminals = terminalsOf(here.nets, here.parts);
  const units = unitsOf(terminals, base.parts);
  const named = new Set(baseTerminals.map(({ id, pin }) => `${id}.${pin}`));
  const isNamed: IsNamed = (id, pin) => named.has(`${id}.${pin}`) || (/^GND/.test(pin) && baseTerminals.some((one) => one.id === id && /^GND/.test(one.pin)));
  const isGate = (id: string): boolean => [...base.parts.values()].some((part) => packageOf(part.id) === id && GATE.test(headOf(part.type)));

  /** 正の電源だけを描いた回路か。負の電源を省いた図 (基板には `AD.V-` がある) では、IC の `V-` の行き先を決めない。 */
  const isSingleSupply = !rails.hasMinus && rails.at('plus', null) !== null && !terminals.some(({ pin, isAlone, part }) => pin === 'V-' && !isAlone && part.type === 'device');

  const ends = terminals.flatMap((one) => {
    const type = headOf(one.part.type);
    const mate = base.parts.get(one.id);
    const cell = isCell(type) ? { pole: one.pin === '1' || one.pin === '+' ? 'plus' as const : 'ground' as const, volts: writtenVolts(one.part.value) } : null;
    const read = cell ?? poleOf(one.pin);
    if (read === null) return [];
    const isDevice = type === 'device' || isUsb(type) || lookupBoardPart(type) !== null;
    const isPolar = one.pin === '+' || one.pin === '-';
    if (cell === null && (isPolar ? !units.has(one.id) : !(isDevice || mate !== undefined || isGate(one.id)))) return [];
    // 名前で比べられるピンは、そちらで比べる。電池どうしは、名前が同じでも電源として読む (結果は同じ)。
    if (cell === null && !units.has(one.id) && isNamed(one.id, one.pin)) return [];
    // 負の電源の無い回路では、IC の `V-` は GND へつなぐ。
    const isUnit = cell !== null || units.has(one.id);
    const volts = isUnit ? writtenVolts(one.part.value) : read.volts;
    // 書いてある電圧の線があればそれ。無くても、線が 1 本なら比べる相手は決まる (電圧の違いは `values` で言う)。
    const found = rails.at(read.pole, volts) ?? (isUnit ? rails.at(read.pole, null) : null) ?? (read.pole === 'minus' && !isDevice && isSingleSupply ? rails.at('ground', null) : null);
    return found === null ? [] : [{ ...one, pole: read.pole, volts: isUnit ? volts : null, found }];
  });
  const isGiver = ({ part }: Terminal): boolean => part.type === 'device' || isCell(headOf(part.type)) || isUsb(headOf(part.type));
  /** 電源をもらう IC か。電源ピンが開いていれば、つなぎ忘れ。 */
  const isPowered = (one: Terminal): boolean => isGate(one.id) && !isGiver(one);
  const isBoard = ({ part }: Terminal): boolean => lookupBoardPart(headOf(part.type)) !== null;
  /** 電源を出す側の端で、つないである物。IC の電源ピンがつながっていても、電源を出していることにはならない。 */
  const wired = ends.filter((one) => !one.isAlone && isGiver(one));
  const used = ends.filter((one) => !one.isAlone || isPowered(one)
    || (one.pole === 'ground' ? !isBoard(one) : !isBoard(one) && !wired.some(({ pole }) => pole === one.pole)));
  const links = used.map(({ ref, found }) => ({ ref, net: found.net, written: found.ref }));
  // 相手の見つかった線の記号は、結び付いた端で比べるので、部品としては比べない。
  const linkedNets = new Set(links.map(({ net }) => net));
  const linked = new Set(links.map(({ ref }) => ref));
  const rest = new Set(terminals.filter(({ ref }) => !linked.has(ref)).map(({ id }) => id));
  const symbols = sources.filter(({ ref, net }) => linkedNets.has(net) && !(ref.includes('.') && rest.has(idOf(ref)))).map(({ ref }) => ref);
  const values = used.flatMap(({ id, part, volts, found }): ValueMismatch[] => {
    const wanted = found.pole === 'ground' ? null : found.volts;
    return volts === null || wanted === null || volts === wanted ? [] : [{ part: id, base: base.parts.get(idOf(found.ref))?.value ?? `${wanted}V`, here: part.value! }];
  });
  return { links, symbols, values };
}

// ---- 計器

const SIGNALS = new Set(['sine', 'square', 'triangle', 'vsource']);
const METERS = new Set(['voltmeter', 'scope']);

/** 記号に添えた字の、TeX の飾りを落とす (`$\\mathrm{CH1}$` → `CH1`)。 */
const plainLabel = (label: string): string => label.replace(/\\[a-z]+/gi, '').replace(/[${}_\s]/g, '').toUpperCase();

/** 計器の端の名前。`CH1` の電圧計なら `1+` `1-`、`W1` の信号源なら `W1`。 */
function channelPins(part: ComparedPart): readonly (readonly [string, RegExp])[] {
  const type = headOf(part.type);
  for (const name of [part.label ?? '', part.id].map(plainLabel)) {
    const [, channel] = METERS.has(type) ? /^(?:CH|SCOPE|C)?(\d)$/.exec(name) ?? [] : [];
    if (channel !== undefined) return [['1', new RegExp(`^(?:CH?)?${channel}\\+$|^CH${channel}$`)], ['2', new RegExp(`^(?:CH?)?${channel}-$`)]];
    const [, wave] = SIGNALS.has(type) ? /^W(\d)$/.exec(name) ?? [] : [];
    if (wave !== undefined) return [['1', new RegExp(`^W${wave}$`)]];
  }
  return [];
}

type Pair = { readonly ref: string; readonly key: PinKey };

/** 名前の合わなかった信号源と `W1` `W2` の端が、どちらも 1 つだけ残ったら、その 2 つは同じ物。 */
function loneSource(base: PartsTable, here: PartsTable, terminals: readonly Terminal[], done: readonly Pair[]): readonly Pair[] {
  const sources = [...base.values()].filter(({ id, type }) => SIGNALS.has(headOf(type)) && !isCell(headOf(type)) && !here.has(id) && !done.some(({ key }) => key.part === id));
  const waves = terminals.filter(({ ref, pin }) => /^W\d$/.test(pin) && !done.some((one) => one.ref === ref));
  return sources.length === 1 && waves.length === 1 ? [{ ref: waves[0]!.ref, key: { part: sources[0]!.id, pin: '1' } }] : [];
}

/** 回路を変えずに見るだけの端 (オシロスコープとロジックアナライザの入口)。 */
const PROBE = /^(?:(?:CH?)?\d[+-]|DIO\d+)$/;
export const isProbe = (part: ComparedPart | undefined, pins: readonly string[]): boolean =>
  part !== undefined && part.type === 'device' && pins.length > 0 && pins.every((pin) => PROBE.test(pin));

/** GND の記号の無い回路図では、信号源の戻りを、その計器の GND と比べる。信号源か GND が 1 つに決まらなければ、結び付けない。 */
function backPairs(base: PartsTable, terminals: readonly Terminal[], sources: readonly { readonly ref: string; readonly part: string; readonly back: string }[]): readonly Pair[] {
  if (sources.length !== 1 || [...base.values()].some(({ type }) => isCell(headOf(type)))) return [];
  const { ref, part, back } = sources[0]!;
  const grounds = terminals.filter((one) => one.id === idOf(ref) && /^GND\d*$/.test(one.pin));
  const found = grounds.filter(({ isAlone }) => !isAlone);
  return found.length === 1 ? [{ ref: found[0]!.ref, key: { part, pin: back } }] : [];
}

/** 回路図の計器の記号と、この図の計器のピン。両方に 1 つずつのときだけ結び付ける。`dropped` は、GND で比べるので外す端。 */
export function channelPairs(base: { readonly nets: readonly Net[]; readonly parts: PartsTable }, here: { readonly nets: readonly Net[]; readonly parts: PartsTable }): {
  readonly pairs: ReadonlyMap<string, PinKey>; readonly dropped: readonly string[];
} {
  const terminals = terminalsOf(here.nets, here.parts).filter(({ part, id }) => part.type === 'device' && !base.parts.has(id));
  // 信号源の戻りは計器の GND。記号を逆さに描いた (`2` の側が信号の) 図もあるので、GND につながる方を戻りと見る。
  const ground = new Set(base.nets.filter(({ refs }) => refs.some((ref) => base.parts.get(ref)?.type === 'ground')).flatMap(({ refs }) => refs));
  const signalPin = (id: string): '1' | '2' => (ground.has(`${id}.1`) && !ground.has(`${id}.2`) ? '2' : '1');
  const read = [...base.parts.values()].filter(({ id }) => !here.parts.has(id)).flatMap((part) => channelPins(part).flatMap(([pin, pattern]) => {
    const found = terminals.filter((one) => pattern.test(one.pin));
    return found.length === 1 ? [{ ref: found[0]!.ref, key: { part: part.id, pin } }] : [];
  }));
  const isSignal = (id: string): boolean => SIGNALS.has(headOf(base.parts.get(id)!.type));
  const labelled = read.filter(({ ref }) => read.filter((one) => one.ref === ref).length === 1);
  const single = [...labelled, ...loneSource(base.parts, here.parts, terminals, labelled)].map(({ ref, key }) => ({
    ref, key: isSignal(key.part) ? { part: key.part, pin: signalPin(key.part) } : key,
  }));
  const sources = single.filter(({ key }) => isSignal(key.part)).map(({ ref, key }) => ({ ref, part: key.part, back: key.pin === '1' ? '2' : '1' }));
  const returns = ground.size > 0 ? [] : backPairs(base.parts, terminals, sources);
  return {
    pairs: new Map([...single, ...returns].map(({ ref, key }) => [ref, key])),
    // GND につながる戻りは、電源の線として比べる。それ以外の戻りは残す (相手が無ければ、比べ残しに出る)。
    dropped: sources.map(({ part, back }) => `${part}.${back}`).filter((ref) => ground.has(ref)),
  };
}

// ---- 電流計

/** この図に無い電流計は、直結と同じ。両端のネットを 1 つにする (理想の電流計は電圧が 0)。相手を教わった物 (`isTold`) は残す。 */
export function withoutAmmeters(nets: readonly Net[], base: PartsTable, here: PartsTable, isTold: (id: string) => boolean): readonly Net[] {
  const meters = [...base.values()].filter(({ id, type }) => headOf(type) === 'ammeter' && !here.has(id) && !isTold(id));
  return meters.reduce<readonly Net[]>((now, { id }) => {
    const own = now.filter(({ refs }) => refs.includes(`${id}.1`) || refs.includes(`${id}.2`));
    const refs = own.flatMap((net) => net.refs).filter((ref) => ref !== `${id}.1` && ref !== `${id}.2`);
    return own.length === 0 ? now : now.flatMap((net) => (net === own[0] ? [{ name: net.name, refs }] : own.includes(net) ? [] : [net]));
  }, nets);
}
