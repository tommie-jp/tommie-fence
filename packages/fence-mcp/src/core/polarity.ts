/**
 * **LED の向きと、電源と GND の短絡。** どのピンにも相手がいるので、つなぎ忘れの検査は通ってしまう
 * (見逃しのベンチマークで、逆向きの LED は 1 枚も、電源の短絡は 3〜4 割の図で言えなかった)。
 *
 * 回路図・ブレッドボード・ユニバーサル基板が同じ見方を使う。**言い過ぎると正しい図を直させてしまう** ので、
 * 電圧の分からない物 (信号・交流) につながる LED には何も言わない。
 */
import { BOTH, CONTROL, GROUND, NEGATIVE, NEGATIVE_MAKER, ONE_WAY, PLUS, PROBE, SENSE, SOURCE, TRANSISTOR, isAmplifierInput, isNegative, isZero, levelOf, levelOfName } from './pinLevels.ts';
import type { Level, PolarPart } from './pinLevels.ts';
import { colorIn, withMeters } from './partWords.ts';

export type PolarNet = {
  readonly refs: readonly string[];
  readonly name?: string;
  /** ブレッドボードのレールの印。両方なら、+ と − のレールがつながっている。 */
  readonly rails?: readonly ('+' | '-')[];
};

/** 逆につないだことや、2 つの向きを見せる図だと、フェンスの字に書いてある。 */
const SHOWS_BOTH_WAYS = /逆接|逆向き|逆につな|極性|正負|[2２二]\s?色|polarity|bi-?colou?r|reversed?\b/i;
/** 電流を切ったときに逆向きの電圧を出す物。その先の LED は、逆向きに見えても光る。 */
const COIL = /^(inductor|motor|relay)$/;
/** コイルを探すときに通る物。同期整流のように、トランジスターの先にコイルのある電源もある。 */
const TOWARD_COIL = /^(resistor|led|diode|schottky|fuse|ammeter|transistor|[np]mos|npn|pnp)/;

const splitRef = (ref: string): readonly [string, string] => {
  const dot = ref.indexOf('.');
  return dot < 0 ? [ref, ''] : [ref.slice(0, dot), ref.slice(dot + 1)];
};

const ANODE = /^(1|A|\+)$/;

type Mapped = {
  readonly nets: readonly PolarNet[];
  readonly partOf: ReadonlyMap<string, PolarPart>;
  readonly levels: ReadonlyMap<PolarNet, ReadonlySet<Level>>;
  /** 部品の ID → つながっているネットと、そこに居るピン。 */
  readonly netsOf: ReadonlyMap<string, readonly { readonly net: PolarNet; readonly pin: string }[]>;
};

function pinsByPart(nets: readonly PolarNet[]): Mapped['netsOf'] {
  const found = new Map<string, { net: PolarNet; pin: string }[]>();
  for (const net of nets) {
    for (const [id, pin] of net.refs.map(splitRef)) {
      const own = found.get(id);
      if (own === undefined) found.set(id, [{ net, pin }]);
      else own.push({ net, pin });
    }
  }
  return found;
}

/** 変圧器の同じ巻線の、反対の端。直流はそのまま通る。 */
const isWinding = (type: string, one: string, other: string): boolean => type.startsWith('transformer') && one !== other && /^[AB]/.test(one) && one[0] === other[0];

/** 昇圧コイルの端。巻線の反対の端が電源の + にあり、トランジスターが引くので、GND より上にしか振れない。 */
function isBoosted(net: PolarNet, partOf: ReadonlyMap<string, PolarPart>, netsOf: Mapped['netsOf']): boolean {
  const pins = net.refs.map(splitRef);
  const isPulled = pins.some(([id, pin]) => TRANSISTOR.test(partOf.get(id)?.type ?? '') && /^(C|D|collector|drain)$/i.test(pin));
  const isPlus = ({ refs }: PolarNet): boolean => refs.map(splitRef).some(([id, pin]) => !/^(transformer|capacitor)/.test(partOf.get(id)?.type ?? '') && levelOf(partOf.get(id), id, pin) === 'plus');
  return isPulled && pins.some(([id, pin]) => (netsOf.get(id) ?? []).some((far) => isWinding(partOf.get(id)?.type ?? '', pin, far.pin) && isPlus(far.net)));
}

/**
 * ネットの電圧。**決める力の強い物だけを残す**: 電源と GND、レールの印と付けた名前、IC の出力、信号の順。
 * GND にはコンデンサーも信号源の片側もつながるし、IC の出力には見出しの端子が付く。
 */
function levelsOf(net: PolarNet, partOf: ReadonlyMap<string, PolarPart>, netsOf: Mapped['netsOf']): ReadonlySet<Level> {
  const boosted = isBoosted(net, partOf, netsOf);
  const own = new Set(net.refs.flatMap((ref) => {
    const [id, pin] = splitRef(ref);
    return boosted && partOf.get(id)?.type.startsWith('transformer') === true ? [] : levelOf(partOf.get(id), id, pin) ?? [];
  }));
  const firm = [...own].filter((level) => level === 'plus' || level === 'minus');
  if (firm.length > 0) return new Set(firm);
  const named = net.name === undefined ? null : /^(PWR|POWER)$/i.test(net.name) ? 'plus' : levelOfName(net.name);
  const marked = [...(net.rails ?? []).map((sign): Level => (sign === '+' ? 'plus' : 'minus')), ...(named === null ? [] : [named])];
  return marked.length > 0 ? new Set(marked) : own.has('either') ? new Set(['either']) : own;
}

/** ダイオードと並んで、同じ向きに入っている LED。ダイオードが先に電流を流すので、どちら向きの電圧でも光らない。 */
export function clampedLines(nets: readonly PolarNet[], parts: readonly PolarPart[]): string[] {
  const at = pinsByPart(nets);
  const lamps = parts.filter(({ type }) => ONE_WAY.test(type)).flatMap(({ id, type }) => {
    const pins = at.get(id) ?? [];
    const [anode, cathode] = [pins.find(({ pin }) => ANODE.test(pin))?.net, pins.find(({ pin }) => !ANODE.test(pin))?.net];
    return anode === undefined || cathode === undefined || anode === cathode ? [] : [{ id, type, anode, cathode }];
  });
  return lamps.filter(({ type }) => type === 'led').flatMap(({ id, anode, cathode }) => {
    const clamp = lamps.find((one) => one.type !== 'led' && one.anode === anode && one.cathode === cathode);
    // 部品の形を並べて見せる図では、抵抗も無しに同じレールの間へ並べる。
    const isLimited = [anode, cathode].some(({ refs }) => refs.some((ref) => /^resistor/.test(parts.find(({ id: own }) => own === splitRef(ref)[0])?.type ?? '')));
    if (!isLimited) return [];
    return clamp === undefined ? [] : [`${id} と ${clamp.id} が同じ向きで並んでいます。${clamp.id} が先に (0.6 V ほどで) 電流を流すので、${id} は光りません。${clamp.id} が逆電圧から守るための物なら、${id} の 2 つの番地を入れ替えます`];
  });
}

/** GND と別の、負の電源のネットがあるか。あれば GND も電流の出どころになる。 */
const hasNegative = ({ nets, partOf }: Mapped): boolean => nets.some(({ refs }) => {
  const pins = refs.map((ref) => ({ part: partOf.get(splitRef(ref)[0]), pin: splitRef(ref)[1] }));
  return pins.some(({ part, pin }) => part?.type === 'vee' || (part?.type === 'vcc' && isNegative(part.value)) || NEGATIVE_MAKER.test(part?.value ?? '') || NEGATIVE_MAKER.test(pin) || NEGATIVE.test(pin))
    && !pins.some(({ part, pin }) => part?.type === 'ground' || GROUND.test(pin));
});

type Way = 'up' | 'down';

const isAlternating = (levels: ReadonlySet<Level> | undefined): boolean => levels?.has('wave') === true && !levels.has('either');

/**
 * オペアンプや IC の出力が決めているネット。その先 (帰還の抵抗や入力の端子) をたどっても、向きは分からない。
 * 電源を描いていないオペアンプは、正負の電源かもしれないので、先もたどる。
 */
const isDriven = (net: PolarNet, partOf: ReadonlyMap<string, PolarPart>): boolean => net.refs.map(splitRef).some(([id, pin]) => {
  const type = partOf.get(id)?.type ?? '';
  return type === 'opamp' ? pin === 'out' && [...partOf.values()].some((part) => part.type === 'vcc' || SOURCE.test(part.type)) : /^(dip|sip|ic)/.test(type) && /^V?([1-4A-D]?OUT|OUT[1-4A-D]?)$/i.test(pin);
});

/** 整流ダイオードのカソードと、平滑のコンデンサーだけで決まるネット。+ にしか充電されない。 */
const isRectified = (net: PolarNet, partOf: ReadonlyMap<string, PolarPart>): boolean => {
  const pins = net.refs.map(splitRef).map(([id, pin]) => ({ type: partOf.get(id)?.type ?? '', pin }));
  return pins.some(({ type, pin }) => /^(diode|schottky)$/.test(type) && !ANODE.test(pin)) && pins.some(({ type }) => /^(capacitor|ecap)/.test(type))
    && pins.every(({ type, pin }) => (/^(diode|schottky)$/.test(type) ? !ANODE.test(pin) : /^(capacitor|ecap|resistor|led|voltmeter|voltage-probe)/.test(type) || PROBE.test(pin)));
};

/**
 * `start` から、電流の来る方 (`up`) か行く方 (`down`) へたどって着く電圧。電源のネットで止まる。
 * `isStrict` なら、ダイオードは通る向きにだけ通る。
 */
function reach({ partOf, levels, netsOf }: Mapped, start: PolarNet, way: Way, own: string, isStrict: boolean): ReadonlySet<Level> {
  const found = new Set<Level>();
  const seen = new Set([start]);
  // 見つけたネットを後ろへ足しながら回る (Set は、回っている間に足した物も回る)。
  for (const net of seen) {
    if (isRectified(net, partOf)) {
      found.add('plus');
      continue;
    }
    const here = levels.get(net) ?? new Set();
    for (const level of here) found.add(level);
    if (here.has('plus') || here.has('minus') || isDriven(net, partOf)) continue;
    for (const [id, pin] of net.refs.map(splitRef)) {
      const type = partOf.get(id)?.type ?? '';
      if (id === own || !(BOTH.test(type) || ONE_WAY.test(type) || TRANSISTOR.test(type) || type.startsWith('transformer'))) continue;
      const isMain = (at: string): boolean => !TRANSISTOR.test(type) || !CONTROL.test(at);
      if (!isMain(pin)) continue;
      const isAlong = ONE_WAY.test(type) && ANODE.test(pin) === (way === 'down');
      if (isStrict && ONE_WAY.test(type) && !isAlong) continue;
      for (const next of netsOf.get(id) ?? []) {
        if (next.net === net || !isMain(next.pin) || (type.startsWith('transformer') && !isWinding(type, pin, next.pin))) continue;
        // 交流も、整流ダイオードを順向きに越えた先では、向きが決まる。
        if (isAlong && type !== 'led' && isAlternating(levels.get(next.net))) found.add(way === 'up' ? 'plus' : 'minus');
        else seen.add(next.net);
      }
    }
  }
  return found;
}

export type ReversedLed = { readonly id: string; readonly anode: PolarNet; readonly cathode: PolarNet };

const isFirm = (levels: ReadonlySet<Level> | undefined): boolean => levels?.has('plus') === true || levels?.has('minus') === true;

/** 抵抗とダイオードだけを通って行けるネット。電源のネットの先へは行かない。 */
function besideOf({ partOf, levels, netsOf }: Mapped, start: PolarNet, own: string, through: RegExp): ReadonlySet<PolarNet> {
  const seen = new Set([start]);
  for (const net of seen) {
    if (isFirm(levels.get(net))) continue;
    for (const [id, pin] of net.refs.map(splitRef)) {
      const type = partOf.get(id)?.type ?? '';
      const isMain = (at: string): boolean => !TRANSISTOR.test(type) || !CONTROL.test(at);
      if (id === own || !through.test(type) || !isMain(pin)) continue;
      for (const next of netsOf.get(id) ?? []) if (isMain(next.pin)) seen.add(next.net);
    }
  }
  return seen;
}

/** 逆向きに見えても、わざとそう使う LED。コイルの電圧で光らせる物と、光のセンサーにする物。 */
function isSpecial(mapped: Mapped, ends: readonly PolarNet[], own: string): boolean {
  const { partOf, levels } = mapped;
  const pinsOf = (net: PolarNet): readonly { readonly type: string; readonly pin: string }[] =>
    (isFirm(levels.get(net)) ? [] : net.refs.map(splitRef).map(([id, pin]) => ({ type: partOf.get(id)?.type ?? '', pin })));
  const nearCoil = ends.some((end) => [...besideOf(mapped, end, own, TOWARD_COIL)].some((net) =>
    pinsOf(net).some(({ type, pin }) => COIL.test(type) && (type !== 'relay' || /^(A[12]|\d+)$/.test(pin)))));
  const isSensor = ends.some((end) => pinsOf(end).some(({ type, pin }) => (type === 'opamp' ? /^[+-]$/.test(pin) : /^(dip|sip|ic|kicad)/.test(type) && SENSE.test(pin))));
  return nearCoil || isSensor;
}

/** 逆向きに入っている LED。正しい向きの道が 1 つも無く、逆の向きの道がある物だけ。`source` は、負の電源を作る IC を探すフェンスの字。 */
export function reversedLedsOf(nets: readonly PolarNet[], written: readonly PolarPart[], source = ''): ReversedLed[] {
  const parts = withMeters(written, nets.flatMap(({ refs }) => refs.map((ref) => splitRef(ref)[0])), source);
  const partOf = new Map(parts.map((part) => [part.id, part]));
  const netsOf = pinsByPart(nets);
  const mapped: Mapped = { nets, partOf, levels: new Map(nets.map((net) => [net, levelsOf(net, partOf, netsOf)])), netsOf };
  const isSplit = NEGATIVE_MAKER.test(source) || hasNegative(mapped);
  const gives = (levels: ReadonlySet<Level>): boolean => levels.has('plus') || levels.has('either') || (isSplit && levels.has('minus'));
  const takes = (levels: ReadonlySet<Level>): boolean => levels.has('minus') || levels.has('either');
  const lamps = parts.filter(({ type }) => ONE_WAY.test(type)).flatMap(({ id, type }) => {
    const pins = mapped.netsOf.get(id) ?? [];
    const [anode, cathode] = [pins.find(({ pin }) => ANODE.test(pin))?.net, pins.find(({ pin }) => !ANODE.test(pin))?.net];
    return anode === undefined || cathode === undefined || anode === cathode ? [] : [{ id, type, anode, cathode }];
  });
  // 逆並列の組は、どちらの向きの電流も通すために 2 個で使う。
  const isTwin = (id: string, anode: PolarNet, cathode: PolarNet): boolean =>
    lamps.some((other) => other.id !== id && other.anode === cathode && other.cathode === anode);
  /** 抵抗を 1 本ずつ持つ逆並列の組。両側の先が同じネットに着く。 */
  const isWideTwin = (id: string, anode: PolarNet, cathode: PolarNet): boolean => {
    const wide = (net: PolarNet, own: string): ReadonlySet<PolarNet> => besideOf(mapped, net, own, /^resistor/);
    const [up, down] = [wide(anode, id), wide(cathode, id)];
    const meets = (a: ReadonlySet<PolarNet>, b: ReadonlySet<PolarNet>): boolean => [...a].some((net) => b.has(net));
    return lamps.some((other) => other.id !== id && meets(up, wide(other.cathode, other.id)) && meets(down, wide(other.anode, other.id)));
  };
  /**
   * 電池の向きを 2 色で見せる組。電池や機器は逆につなげるが、電源の記号と IC の出力は向きが決まっている。
   * 同じ色の 2 個や 3 個以上の並びは、1 個を逆に入れた間違いと見る。
   */
  const isIndicator = (id: string, anode: PolarNet, cathode: PolarNet): boolean => {
    const pair = lamps.filter(({ type }) => type === 'led');
    if (pair.length !== 2 || !isWideTwin(id, anode, cathode)) return false;
    if (SHOWS_BOTH_WAYS.test(source)) return true;
    const colors = pair.map((lamp) => colorIn(source, lamp.id));
    // ユニバーサル基板の部品の一覧に、基板の外の機器は入らない。ネットにだけ居る。
    const isSwappable = nets.some(({ refs }) => refs.some((ref) => /^(battery|solar|vsource|device|)$/.test(partOf.get(splitRef(ref)[0])?.type ?? '')));
    return colors.every((color) => color !== undefined) && colors[0] !== colors[1] && isSwappable && !parts.some(({ type }) => type === 'vcc' || type === 'vee');
  };
  return lamps.filter(({ type }) => type === 'led').flatMap(({ id, anode, cathode }) => {
    const back = [reach(mapped, cathode, 'up', id, false), reach(mapped, anode, 'down', id, false)] as const;
    if (!gives(back[0]) || !takes(back[1]) || back.some((levels) => levels.has('wave'))) return [];
    if (gives(reach(mapped, anode, 'up', id, true)) && takes(reach(mapped, cathode, 'down', id, true))) return [];
    // 両側とも電源まで直流で届くか。届かなければ、コンデンサーの先や、正負に振れる出力の先かもしれない。
    const isSettled = back[0].has('plus') && back[1].has('minus');
    if (!isSettled && (back.some((levels) => levels.has('charge')) || isWideTwin(id, anode, cathode))) return [];
    return isTwin(id, anode, cathode) || isIndicator(id, anode, cathode) || isSpecial(mapped, [anode, cathode], id) ? [] : [{ id, anode, cathode }];
  });
}

/** KiCad の記号は番地が 1 つなので、回して直す。 */
const isKicad = (source: string, id: string): boolean => source.split('\n').some((line) => line.trimStart().startsWith(`${id}: kicad `));

export const reversedLines = (leds: readonly ReversedLed[], source = ''): string[] => leds.map(({ id, anode, cathode }) =>
  `${id} の向きが逆で、電流が流れません。カソードが電源の + の側 (${cathode.refs.join(', ')})、アノードが GND の側 (${anode.refs.join(', ')}) に来ています。`
  + `${id} ${isKicad(source, id) ? 'の記号を 180 度回します' : 'の 2 つの番地を入れ替えます'} (光らないことを見せる図なら、このままにします)`);

/** 電源と GND が同じネットにある所。電池や電源の機器の両端の短絡は、それぞれの検査が別に言う。 */
export function supplyShortsOf(nets: readonly PolarNet[], parts: readonly PolarPart[]): { readonly net: PolarNet; readonly said: string }[] {
  const partOf = new Map(parts.map((part) => [part.id, part]));
  // 電源を描いた図のレールは、印でなく来ている線で決まる (+ のレールを、正負の電源の GND に使う図がある)。
  const isDrawn = nets.some(({ refs }) => refs.map(splitRef).some(([id, pin]) => {
    const type = partOf.get(id)?.type ?? '';
    return SOURCE.test(type) || type === 'vcc' || (type === 'device' && (levelOfName(pin) !== null || PROBE.test(pin)));
  }));
  return nets.flatMap((net) => {
    const pins = net.refs.map((ref) => ({ ref, id: splitRef(ref)[0], pin: splitRef(ref)[1] })).map((one) => ({ ...one, part: partOf.get(one.id) ?? { id: one.id, type: '' } }));
    // VSS や VEE は GND のことも多い。電圧を書いた物だけを、別の電源と見る。
    const symbol = pins.find(({ part: { type, value } }) => (type === 'vcc' && !isZero(value)) || (type === 'vee' && isNegative(value)));
    const hasGround = pins.some(({ part }) => part.type === 'ground');
    // 同じ機器や IC の、電源のピンと GND のピン。
    const boxed = pins.find(({ id, pin, part }) => !BOTH.test(part.type) && !SOURCE.test(part.type) && part.type !== 'opamp' && !PROBE.test(pin) && !isAmplifierInput(part, pin)
      && pins.some((other) => other.id === id && ((PLUS.test(pin) && GROUND.test(other.pin)) || (/^OUT\+$/i.test(pin) && /^OUT-$/i.test(other.pin)))));
    const isRail = !isDrawn && new Set(net.rails).size === 2;
    const name = symbol !== undefined && hasGround ? `${symbol.id}${symbol.part.value === undefined ? '' : ` (${symbol.part.value})`}` : boxed !== undefined ? boxed.ref : isRail ? '+ のレール' : null;
    if (name === null) return [];
    return [{ net, said: `**${name} と GND が短絡しています** (組むと電源か部品を壊します)。`
      + `${net.refs.length === 0 ? '' : `同じネットに ${net.refs.join(', ')} がいます。`}電源の線と GND の線がつながっている所を探して、その線を消すか、別の所へ回します` }];
  });
}
