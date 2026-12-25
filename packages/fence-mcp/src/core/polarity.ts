/**
 * **LED の向きと、電源と GND の短絡。** どのピンにも相手がいるので、つなぎ忘れの検査は通ってしまう
 * (見逃しのベンチマークで、逆向きの LED は 1 枚も、電源の短絡は 3〜4 割の図で言えなかった)。
 *
 * 回路図・ブレッドボード・ユニバーサル基板が同じ見方を使う。**言い過ぎると正しい図を直させてしまう** ので、
 * 電圧の分からない物 (信号・交流) につながる LED には何も言わない。
 */
export type PolarNet = {
  readonly refs: readonly string[];
  readonly name?: string;
  /** ブレッドボードのレールの印。両方なら、+ と − のレールがつながっている。 */
  readonly rails?: readonly ('+' | '-')[];
};

export type PolarPart = { readonly id: string; readonly type: string; readonly value?: string };

/**
 * ピンの電圧の見当。`either` は高くも低くもなる物 (IC の出力など)、`wave` は負にも振れるかもしれない信号、
 * `charge` はコンデンサーの先 (直流の道が別にあれば、そちらで決まる)。
 */
type Level = 'plus' | 'minus' | 'either' | 'wave' | 'charge';

const PLUS = /^(\+|B\+|(VCC|V)\+|(A|D|P)?V(CC|DD)\d*|VIN|VBUS|VSYS|VBAT|\d+V\d*|\+\d+(\.\d+)?V)$/i;
const GROUND = /^((A|D|P)?GND\d*|VSS|[-−]|B-|IN-|RTN|0V)$/i;
const NEGATIVE = /^(V-|VCC-|VEE|-\d+(\.\d+)?V\d*)$/i;
/** 負の電圧を作る IC の型番と、負電圧の回路にしか無いピン。出力のピンの名前からは、負と分からない。 */
const NEGATIVE_MAKER = /\b(79[LM]?\d\d|(LM)?337|(ICL|TC|MAX|LMC|SI)?7660|LTC?1044|MAX1044|MAX232)[A-Z]*\b|\bCAP-/i;
/** 電流のほとんど流れない、オペアンプの入力。LED を光のセンサーに使うと、ここにつなぐ。 */
const SENSE = /^V?(IN)?[A-D\d]?(IN)?[A-D\d]?[+-]$/i;
/** 測るだけで、電圧を作らないピン (オシロスコープの入力)。 */
const PROBE = /^([1-4][+-]|CH?[1-4][+-]?)$/i;
const WAVE = /^(W[12]|AWG\d*|WAVEGEN\d*)$/i;
const LOGIC = /^(GP|GPIO|DIO|IO|D|P[A-D]?)\d+$/i;

/** 電流が両向きに通る 2 ピンの部品。ツェナーなどは逆にも流すので、こちらに入れる。 */
const BOTH = /^(resistor|inductor|switch|button|reed|fuse|ferrite-bead|lamp|speaker|buzzer|motor|short|thermistor|photoresistor|varistor|ammeter|potentiometer|slide-switch|spdt|zener|diac|triac|thyristor)/;
const ONE_WAY = /^(led|diode|schottky)$/;
/** 主電流の通らない、トランジスターの操作のピン。 */
const CONTROL = /^(B|G|base|gate)$/i;
const TRANSISTOR = /^(transistor|npn|pnp|phototransistor|[np]mos|[np]jfet|[np]igbt)/;
/** 電流を切ったときに逆向きの電圧を出す物。その先の LED は、逆向きに見えても光る。 */
const COIL = /^(inductor|motor|relay)$/;
const RESISTIVE = /^(resistor|led|diode|schottky|fuse|ammeter)/;
const SOURCE = /^(battery|solar|vsource)$/;
/** 電流をほとんど流さないので、無い物と見る。 */
const IDLE = /^(voltmeter|detector|photodiode|crystal|varicap|mic|earphone|antenna)$/;

const splitRef = (ref: string): readonly [string, string] => {
  const dot = ref.indexOf('.');
  return dot < 0 ? [ref, ''] : [ref.slice(0, dot), ref.slice(dot + 1)];
};

const levelOfName = (name: string): Level | null =>
  (PLUS.test(name) ? 'plus' : GROUND.test(name) || NEGATIVE.test(name) ? 'minus' : null);

const isZero = (value: string | undefined): boolean => /^[-+−]?0(\.0+)?\s*V?$/i.test(value ?? '');
const isNegative = (value: string | undefined): boolean => /^[-−]/.test(value ?? '') && !isZero(value);
const isDc = (value: string | undefined): boolean => /^[+-]?\d+(\.\d+)?\s*m?V?$/i.test(value ?? '');

/** そのピンが電圧を決めるか。決めない物 (抵抗の端など) は null。 */
function levelOf({ type, value }: PolarPart, id: string, pin: string): Level | null {
  if (type === 'vcc') return isNegative(value) || isZero(value) ? 'minus' : 'plus';
  if (type === 'vee' || type === 'ground') return 'minus';
  if (type === 'port') return levelOfName(id) ?? (LOGIC.test(id) ? 'either' : 'wave');
  if (SOURCE.test(type)) return type === 'vsource' && !isDc(value) ? 'wave' : /^[1+]$/.test(pin) ? 'plus' : 'minus';
  if (TRANSISTOR.test(type) || BOTH.test(type) || ONE_WAY.test(type) || IDLE.test(type)) return null;
  if (type === 'opamp') return pin === 'out' ? 'either' : null;
  if (/^(capacitor|ecap)/.test(type)) return 'charge';
  if (/^(transformer|sine|square|triangle|isource|tline)/.test(type)) return 'wave';
  if (PROBE.test(pin)) return null;
  return WAVE.test(pin) ? 'wave' : levelOfName(pin) ?? 'either';
}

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

const UNKNOWN: Omit<PolarPart, 'id'> = { type: '' };

/**
 * ネットの電圧。**決める力の強い物だけを残す**: 電源と GND、レールの印と付けた名前、IC の出力、信号の順。
 * GND にはコンデンサーも信号源の片側もつながるし、IC の出力には見出しの端子が付く。
 */
function levelsOf(net: PolarNet, partOf: ReadonlyMap<string, PolarPart>): ReadonlySet<Level> {
  const own = new Set(net.refs.flatMap((ref) => {
    const [id, pin] = splitRef(ref);
    return levelOf(partOf.get(id) ?? { id, ...UNKNOWN }, id, pin) ?? [];
  }));
  const firm = [...own].filter((level) => level === 'plus' || level === 'minus');
  if (firm.length > 0) return new Set(firm);
  const named = net.name === undefined ? null : levelOfName(net.name);
  const marked = [...(net.rails ?? []).map((sign): Level => (sign === '+' ? 'plus' : 'minus')), ...(named === null ? [] : [named])];
  return marked.length > 0 ? new Set(marked) : own.has('either') ? new Set(['either']) : own;
}

/** GND と別の、負の電源のネットがあるか。あれば GND も電流の出どころになる。 */
const hasNegative = ({ nets, partOf }: Mapped): boolean => nets.some(({ refs }) => {
  const pins = refs.map((ref) => ({ part: partOf.get(splitRef(ref)[0]), pin: splitRef(ref)[1] }));
  return pins.some(({ part, pin }) => part?.type === 'vee' || (part?.type === 'vcc' && isNegative(part.value)) || NEGATIVE_MAKER.test(part?.value ?? '') || NEGATIVE.test(pin))
    && !pins.some(({ part, pin }) => part?.type === 'ground' || GROUND.test(pin));
});

type Way = 'up' | 'down';

const ANODE = /^(1|A|\+)$/;

/**
 * `start` から、電流の来る方 (`up`) か行く方 (`down`) へたどって着く電圧。電源のネットで止まる。
 * `isStrict` なら、ダイオードは通る向きにだけ通る。
 */
function reach({ partOf, levels, netsOf }: Mapped, start: PolarNet, way: Way, own: string, isStrict: boolean): ReadonlySet<Level> {
  const found = new Set<Level>();
  const seen = new Set([start]);
  // 見つけたネットを後ろへ足しながら回る (Set は、回っている間に足した物も回る)。
  for (const net of seen) {
    const here = levels.get(net) ?? new Set();
    for (const level of here) found.add(level);
    if (here.has('plus') || here.has('minus')) continue;
    for (const [id, pin] of net.refs.map(splitRef)) {
      const type = partOf.get(id)?.type ?? '';
      if (id === own || !(BOTH.test(type) || ONE_WAY.test(type) || TRANSISTOR.test(type))) continue;
      const isMain = (at: string): boolean => !TRANSISTOR.test(type) || !CONTROL.test(at);
      if (!isMain(pin)) continue;
      if (isStrict && ONE_WAY.test(type) && ANODE.test(pin) !== (way === 'down')) continue;
      for (const next of netsOf.get(id) ?? []) if (isMain(next.pin)) seen.add(next.net);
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
    for (const [id] of net.refs.map(splitRef)) {
      if (id === own || !through.test(partOf.get(id)?.type ?? '')) continue;
      for (const next of netsOf.get(id) ?? []) seen.add(next.net);
    }
  }
  return seen;
}

/** 逆向きに見えても、わざとそう使う LED。コイルの電圧で光らせる物と、光のセンサーにする物。 */
function isSpecial(mapped: Mapped, ends: readonly PolarNet[], own: string): boolean {
  const { partOf, levels } = mapped;
  const pinsOf = (net: PolarNet): readonly { readonly type: string; readonly pin: string }[] =>
    (isFirm(levels.get(net)) ? [] : net.refs.map(splitRef).map(([id, pin]) => ({ type: partOf.get(id)?.type ?? '', pin })));
  const nearCoil = ends.some((end) => [...besideOf(mapped, end, own, RESISTIVE)].some((net) =>
    pinsOf(net).some(({ type, pin }) => COIL.test(type) && (type !== 'relay' || /^A[12]$/.test(pin)))));
  const isSensor = ends.some((end) => pinsOf(end).some(({ type, pin }) => (type === 'opamp' ? /^[+-]$/.test(pin) : /^(dip|sip|ic|kicad)/.test(type) && SENSE.test(pin))));
  return nearCoil || isSensor;
}

/** 逆向きに入っている LED。正しい向きの道が 1 つも無く、逆の向きの道がある物だけ。`source` は、負の電源を作る IC を探すフェンスの字。 */
export function reversedLedsOf(nets: readonly PolarNet[], parts: readonly PolarPart[], source = ''): ReversedLed[] {
  const partOf = new Map(parts.map((part) => [part.id, part]));
  const mapped: Mapped = { nets, partOf, levels: new Map(nets.map((net) => [net, levelsOf(net, partOf)])), netsOf: pinsByPart(nets) };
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
  return lamps.filter(({ type }) => type === 'led').flatMap(({ id, anode, cathode }) => {
    const back = [reach(mapped, cathode, 'up', id, false), reach(mapped, anode, 'down', id, false)] as const;
    if (!gives(back[0]) || !takes(back[1]) || back.some((levels) => levels.has('wave'))) return [];
    if (gives(reach(mapped, anode, 'up', id, true)) && takes(reach(mapped, cathode, 'down', id, true))) return [];
    // 両側とも電源まで直流で届くか。届かなければ、コンデンサーの先や、正負に振れる出力の先かもしれない。
    const isSettled = back[0].has('plus') && back[1].has('minus');
    if (!isSettled && (back.some((levels) => levels.has('charge')) || isWideTwin(id, anode, cathode))) return [];
    return isTwin(id, anode, cathode) || isSpecial(mapped, [anode, cathode], id) ? [] : [{ id, anode, cathode }];
  });
}

export const reversedLines = (leds: readonly ReversedLed[]): string[] => leds.map(({ id, anode, cathode }) =>
  `${id} の向きが逆で、電流が流れません。カソードが電源の + の側 (${cathode.refs.join(', ')})、アノードが GND の側 (${anode.refs.join(', ')}) に来ています。`
  + `${id} の 2 つの番地を入れ替えます (光らないことを見せる図なら、このままにします)`);

/** 電源と GND が同じネットにある所。電池や電源の機器の両端の短絡は、それぞれの検査が別に言う。 */
export function supplyShortsOf(nets: readonly PolarNet[], parts: readonly PolarPart[]): { readonly net: PolarNet; readonly said: string }[] {
  const partOf = new Map(parts.map((part) => [part.id, part]));
  // 電源を描いた図のレールは、印でなく来ている線で決まる (+ のレールを、正負の電源の GND に使う図がある)。
  const isDrawn = nets.some(({ refs }) => refs.map(splitRef).some(([id, pin]) => {
    const { type } = partOf.get(id) ?? UNKNOWN;
    return SOURCE.test(type) || type === 'vcc' || (type === 'device' && (levelOfName(pin) !== null || PROBE.test(pin)));
  }));
  return nets.flatMap((net) => {
    const pins = net.refs.map((ref) => ({ ref, id: splitRef(ref)[0], pin: splitRef(ref)[1] })).map((one) => ({ ...one, part: partOf.get(one.id) ?? { id: one.id, ...UNKNOWN } }));
    // VSS や VEE は GND のことも多い。電圧を書いた物だけを、別の電源と見る。
    const symbol = pins.find(({ part: { type, value } }) => (type === 'vcc' && !isZero(value)) || (type === 'vee' && isNegative(value)));
    const hasGround = pins.some(({ part }) => part.type === 'ground');
    // 同じ機器や IC の、電源のピンと GND のピン。
    const boxed = pins.find(({ id, pin, part: { type } }) => !BOTH.test(type) && !SOURCE.test(type) && type !== 'opamp' && !PROBE.test(pin)
      && pins.some((other) => other.id === id && ((PLUS.test(pin) && GROUND.test(other.pin)) || (/^OUT\+$/i.test(pin) && /^OUT-$/i.test(other.pin)))));
    const isRail = !isDrawn && new Set(net.rails).size === 2;
    const name = symbol !== undefined && hasGround ? `${symbol.id}${symbol.part.value === undefined ? '' : ` (${symbol.part.value})`}` : boxed !== undefined ? boxed.ref : isRail ? '+ のレール' : null;
    if (name === null) return [];
    return [{ net, said: `**${name} と GND が短絡しています** (組むと電源か部品を壊します)。`
      + `${net.refs.length === 0 ? '' : `同じネットに ${net.refs.join(', ')} がいます。`}電源の線と GND の線がつながっている所を探して、その線を消すか、別の所へ回します` }];
  });
}
