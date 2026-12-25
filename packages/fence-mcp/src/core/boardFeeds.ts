import type { BoardPart, BoardWiring } from 'breadboard-fence/src/core';

/** ブレッドボードの、**電源と信号の来ていない所** (レール・電源のピン・信号源・可変抵抗の端)。 */
type Net = BoardWiring['nets'][number];
type IsWired = (id: string, name: string) => boolean;
type Sign = '+' | '-';

export const railName = (strip: string): string => strip.replace('rail:', '').replace('/', ':');

/** 電源のピンの名前。`VCC` `VDD` は受ける側なので入れない。 */
const POWER = /^([+-]?\d+(\.\d+)?V[\d_]*|\+|[-−]|B[+-]|V[+-]|A?GND\d*|COM|0V|VBUS|VSYS|VBAT|OUT[+-])$/i;
/** 測るだけか、受けるだけのピン。 */
const TAKING = /^([1-4][+-]|CH?[1-4][+-]?|DIO\d+)$/i;
/** 電源の側でも、受ける側でも使う名前。 */
const EITHER = /^V(CC|DD|IN)$/i;
/** 電源とレールの間に入る部品。その先のレールにも電気が来る。 */
const PASSING = /^(diode|schottky|fuse|ferrite-bead|inductor|switch|slide-switch|button|reed|relay|transistor|regulator|ic3|sip3|short|potentiometer|trimmer$|transformer)/;
/** 抵抗の先にあっても、電源とは見ない部品 (プルアップの先のボタンや、負荷の抵抗の先のトランジスタ)。 */
const PRESSED = /^(switch|slide-switch|button|reed|transistor|relay)/;
const SOURCE = /^(battery|solar)/;
/** 外から線の来る口。何が来るかは、図からは分からない。 */
const INLET = /^(terminal\d|connector|usb-)/;
/** 信号のピン。抵抗でレールへ引き上げてあっても、電源ではない。 */
const SIGNAL = /^(A\d+|D\d+|IO\d+|GP(IO)?\d+|SDA|SCL|RST|RESET|EN|CE|DQ|DATA)$/i;
const CHIP = /^(dip|sip)\d+/;

/** 電源そのもの (機器・マイコンボード・電池) のピン。 */
const isSource = ({ type, kind }: BoardPart, name: string): boolean => SOURCE.test(type) || (kind !== 'two-lead' && !CHIP.test(type) && !PASSING.test(type) && POWER.test(name));
/** そのレールに電気を送っているかもしれないピン。**分からない物は、送っていると見る**。 */
const mayFeed = (part: BoardPart, name: string): boolean => isSource(part, name) || PASSING.test(part.type) || INLET.test(part.type)
  || (part.kind === 'device' && !TAKING.test(name)) || (CHIP.test(part.type) && /OUT|^VO$|^VIN$|^\+?\d+(\.\d+)?V\d*$|^\/?Q|^\d?Y\d?$|^\d+$/i.test(name));
const signOf = (name: string): Sign => (/^([-−]|B-|V-|-\d.*|A?GND\d*|COM|0V|OUT-)$/i.test(name) ? '-' : '+');

/** 電源の来ていないレールから線を引いている所。上のレールと下のレールは、中でつながっていない。 */
function railDoubts({ parts, wires, nets }: BoardWiring): { readonly sign: Sign; readonly said: string }[] {
  const netOf = (strip: string): Net | undefined => nets.find(({ strips }) => strips.includes(strip));
  const pins = parts.flatMap((part) => part.pins.map(({ name, strip }) => ({ part, name, net: netOf(strip) })));
  const sources = pins.filter(({ part, name }) => isSource(part, name));
  // `VCC` と書いた電源もある。ほかに + の電源が無い図では、送る側と見る。
  const hasPlus = sources.some(({ name }) => signOf(name) === '+');
  // 電源のピンしか無い機器の `VCC` は、別の電圧の電源かもしれない。
  const isPlainSupply = ({ kind, pins: own }: BoardPart): boolean => kind === 'device' && own.every(({ name }) => EITHER.test(name) || POWER.test(name));
  // 抵抗 1 本を挟んだ電源や信号源 (電流を測る抵抗や、電源の雑音を見る図)。
  const through = pins.filter(({ part: { type } }) => type.startsWith('resistor')).flatMap(({ part, net }) => {
    const beyond = pins.find((other) => other.part === part && other.net !== net)?.net;
    return pins.filter((pin) => pin.net === beyond && mayFeed(pin.part, pin.name) && !SIGNAL.test(pin.name) && !PRESSED.test(pin.part.type)).map(({ name }) => ({ net, sign: signOf(name) }));
  });
  // − のレールに来ているエミッタやソースは、そこへ電流を流す側。2 個あれば、仮の GND を作る組かもしれない。
  const emitters = pins.filter(({ part, name }) => part.type.startsWith('transistor') && /^[ES]$/i.test(name));
  const isReturn = (pin: (typeof pins)[number], strip: string): boolean => strip.at(-2) === '-' && emitters.includes(pin) && emitters.filter(({ net }) => net === pin.net).length === 1;
  const isFed = (strip: string): boolean => {
    const net = netOf(strip);
    return pins.some((pin) => pin.net === net && mayFeed(pin.part, pin.name) && !isReturn(pin, strip) && !(hasPlus && EITHER.test(pin.name) && !PASSING.test(pin.part.type) && !CHIP.test(pin.part.type) && !isPlainSupply(pin.part))) || through.some((one) => one.net === net && one.sign === strip.at(-2));
  };
  const railsOf = (net: Net | undefined): readonly string[] => net?.strips.filter((strip) => strip.includes('rail:')) ?? [];
  const fed = sources.map(({ net }) => net);
  // 電源がレールに入っている図だけ (電源を描かない図や、列へ直に入れる図では言わない)。
  if (!fed.some((net) => railsOf(net).length > 0)) return [];
  const used = new Set(wires.flatMap(({ from, to }) => [from, to]).filter(({ kind }) => kind === 'rail').map(({ strip }) => strip));
  return [...used].filter((strip) => !isFed(strip)).map((strip) => {
    const rail = railName(strip);
    const refs = netOf(strip)?.refs ?? [];
    const source = fed.flatMap(railsOf).find((other) => other.at(-2) === strip.at(-2));
    const [col, color] = rail.includes('+') ? [29, 'red'] : [30, 'black'];
    const jumper = source === undefined ? '' : `- ${railName(source)}${col} -- ${rail}${col} ${color}`;
    // 上と下で電圧の違う電源を使う図もある。+ のレールは、つなぐ前に電圧を確かめてもらう。
    const join = source === undefined ? '電源の線をこのレールへ入れます'
      : rail.includes('+') ? `${railName(source)} と同じ電圧で使うなら、つなぎます (${jumper})。違う電圧の電源を使うなら、つながずに、その電源の線をこのレールへ入れます`
        : `電源の来ている ${railName(source)} とつなぎます (${jumper})`;
    return { sign: rail.includes('+') ? '+' : '-', said: `レール ${rail} に電源が来ていません${refs.length === 0 ? '' : ` (${refs.join(', ')} がつないである)`}。上のレールと下のレールは中でつながっていないので、${join}` };
  });
}


/** 電源を出すピン。 */
const GIVES: Readonly<Record<Sign, RegExp>> = { '+': /^(V\+|\+|OUT\+|\+?\d+(\.\d+)?V\d*|VBUS)$/i, '-': /^(V-|[-−]|-\d+(\.\d+)?V)$/i };
const GENERATOR = /^W\d$/i;
/** 自分では電圧を作らない、受けるだけのピン。 */
const CONTROL = /^([BG]|\d?A|V?IN[1-4A-D]?[+-]|[1-4A-D]IN[+-])$/;
const PROBE = /^([1-4]\+|CH?\d)$/i;
/** 電流をほとんど取らない入力。ここにしか行かない摺動子は、分圧に使っている。 */
const SENSING = /^([1-4]\+|CH?\d|A\d+|GP2[6-8]|ADC\d?|AIN\d?|V?IN[1-4A-D]?[+-]|[1-4A-D]IN[+-])$/i;

/** 図に描いてあるのに、線の来ていない電源のピン。レールを使っていて、ほかに電源の無い図だけ。 */
function supplyDoubts({ parts, nets }: BoardWiring, isWired: IsWired): { readonly sign: Sign; readonly ref: string; readonly said: string }[] {
  const pins = parts.flatMap((part) => part.pins.map(({ name }) => ({ part, name, ref: `${part.id}.${name}`, wired: isWired(part.id, name) })));
  const isOther = ({ part, name }: (typeof pins)[number]): boolean => INLET.test(part.type) || SOURCE.test(part.type)
    || (part.kind === 'device' && EITHER.test(name) && part.pins.every((pin) => EITHER.test(pin.name) || POWER.test(pin.name)));
  if (pins.some((pin) => pin.wired && isOther(pin))) return [];
  return (['+', '-'] as const).flatMap((sign) => {
    const giving = pins.filter(({ part, name }) => part.kind !== 'two-lead' && !CHIP.test(part.type) && !PASSING.test(part.type) && GIVES[sign].test(name));
    const loose = giving.find(({ part, wired }) => part.kind === 'device' && !wired);
    if (loose === undefined || giving.some(({ wired }) => wired)) return [];
    const rail = nets.filter(({ refs }) => refs.length > 0 && !refs.some((ref) => pins.some((pin) => pin.ref === ref && (isSource(pin.part, pin.name) || (pin.part.kind === 'device' && !TAKING.test(pin.name) && !EITHER.test(pin.name))))))
      .flatMap(({ strips }) => strips).find((strip) => strip.includes('rail:') && strip.at(-2) === sign);
    return rail === undefined ? [] : [{ sign, ref: loose.ref, said: `${loose.ref} がどこにもつながっていません。レール ${railName(rail)} に電源が来ていないので、${loose.ref} から線を引きます` }];
  });
}

/** 線の来ていない信号源。計器だけが見ている点が残っているか、ほかに電源も信号も無い図だけ。 */
function signalDoubts({ parts, nets }: BoardWiring, isWired: IsWired): string[] {
  const pins = parts.flatMap((part) => part.pins.map(({ name }) => ({ part, name, ref: `${part.id}.${name}` })));
  const loose = pins.filter(({ part, name }) => part.kind === 'device' && GENERATOR.test(name) && !isWired(part.id, name));
  const probes = new Set(pins.filter(({ part, name }) => part.kind === 'device' && PROBE.test(name)).map(({ ref }) => ref));
  const gates = new Set(pins.filter(({ part, name }) => part.type.startsWith('transistor') && /^[BG]$/i.test(name)).map(({ ref }) => ref));
  const seen = nets.filter(({ refs }) => refs.some((ref) => probes.has(ref) || gates.has(ref)));
  const [first] = loose;
  if (first === undefined || seen.length === 0) return [];
  const say = (why: string): string[] => [`${first.ref} がどこにもつながっていません。${why}、${first.ref} から線を引きます`];
  // 残っているのが、受けるだけのピン (ベース・ゲート・IC の入力) と、抵抗などの片端 1 つまでの点。
  const idle = seen.find(({ refs, strips }) => {
    const others = pins.filter(({ ref }) => refs.includes(ref) && !probes.has(ref));
    const passive = others.filter(({ part }) => part.kind === 'two-lead');
    return others.length > 0 && passive.length <= 1 && !strips.some((strip) => strip.includes('rail:')) && others.every((pin) => passive.includes(pin) || CONTROL.test(pin.name));
  });
  if (idle !== undefined) return say(`${idle.refs.join(' と ')} の点に信号が来ていないので`);
  const isPowered = pins.some(({ part, name }) => isWired(part.id, name) && (INLET.test(part.type) || GENERATOR.test(name) || (part.kind !== 'two-lead' && part.kind !== 'device' && !CHIP.test(part.type) && POWER.test(name) && signOf(name) === '+')
    || SOURCE.test(part.type) || EITHER.test(name) || (part.kind === 'device' && !PROBE.test(name) && signOf(name) === '+' && !TAKING.test(name))));
  return isPowered ? [] : say('ほかに電源も信号源も無いので');
}

/** 分圧に使っているのに、端の片方が空いた可変抵抗。端を 1 つだけ使う図 (値の変わる抵抗) は正しい。 */
function dividerDoubts({ parts, nets }: BoardWiring, isWired: IsWired): string[] {
  return parts.filter(({ type }) => /^(potentiometer|trimmer$)/.test(type)).flatMap(({ id, pins }) => {
    const lead = pins.some(({ name }) => /^W/i.test(name)) ? /^W(IPER)?$/i : /^2$/;
    const isMiddle = ({ name }: BoardPart['pins'][number]): boolean => lead.test(name);
    const [middle, ends] = [pins.find(isMiddle), pins.filter((pin) => !isMiddle(pin))];
    const open = ends.filter(({ name }) => !isWired(id, name));
    const used = nets.find(({ refs }) => ends.some((end) => !open.includes(end) && refs.includes(`${id}.${end.name}`)));
    const seen = nets.find(({ refs }) => middle !== undefined && refs.includes(`${id}.${middle.name}`))?.refs.filter((ref) => !ref.startsWith(`${id}.`)) ?? [];
    const joined = nets.filter(({ refs }) => refs.filter((ref) => ref.startsWith(`${id}.`)).length === 2);
    if (ends.length === 2 && open.length === 1 && joined.length === 1) {
      return [`${id}.${open[0]!.name}${open[0]!.hole === null ? '' : ` (${open[0]!.hole})`} がどこにもつながっていません。残りの 2 本は同じ所につながっているので、${id} に電流が流れません。空いた端をつなぎます`];
    }
    // 摺動子が電源に直につながっていると、回し切ったときに、GND の端との間が短絡する。
    const railOf = (name: string): string | undefined => nets.find(({ refs }) => refs.includes(`${id}.${name}`))?.strips.find((strip) => strip.includes('rail:'))?.at(-2);
    const isDriven = parts.some((part) => part.pins.some(({ name }) => isSource(part, name) && signOf(name) === '+' && nets.some(({ refs }) => refs.includes(`${part.id}.${name}`) && refs.includes(`${id}.${middle?.name ?? ''}`))));
    const earthed = ends.find(({ name }) => railOf(name) === '-');
    if (middle !== undefined && ends.length === 2 && isDriven && railOf(middle.name) === '+' && earthed !== undefined) {
      return [`${id}.${middle.name} (摺動子) が + のレールに、${id}.${earthed.name} が − のレールに、直につながっています。回し切ると電源が短絡します。電源は両端 (${ends.map(({ name }) => name).join(' と ')}) へ、出力を ${middle.name} から取ります`];
    }
    if (ends.length !== 2 || open.length !== 1 || seen.length === 0 || !used?.strips.some((strip) => strip.includes('rail:'))) return [];
    if (!seen.every((ref) => SENSING.test(ref.slice(ref.indexOf('.') + 1)))) return [];
    const { name, hole } = open[0]!;
    return [`${id}.${name}${hole === null ? '' : ` (${hole})`} がどこにもつながっていません。端の片方だけでは分圧にならず、回しても電圧が変わりません。空いた端を GND か電源へつなぎます`];
  });
}

/** 電源の + が、GND 側のレールや自分の − と同じネットにある所。 */
function crossedDoubts({ parts, nets }: BoardWiring): string[] {
  return nets.flatMap(({ refs, strips }) => {
    const own = parts.filter(({ kind }) => kind === 'device').flatMap(({ id, pins }) => pins.map(({ name }) => ({ id, name, ref: `${id}.${name}` }))).filter(({ ref }) => refs.includes(ref));
    const plus = own.find(({ name }) => /^V\+$/i.test(name));
    if (plus === undefined) return [];
    const minus = own.find(({ id, name }) => id === plus.id && /^V-$/i.test(name));
    const signs = new Set(strips.filter((strip) => strip.includes('rail:')).map((strip) => strip.at(-2)));
    if (minus === undefined && (signs.size < 2 || own.some(({ name }) => /^A?GND\d*$/i.test(name)))) return [];
    return [`**${plus.ref} と${minus === undefined ? ' − のレール' : ` ${minus.ref} `}が短絡しています** (組むと電源か部品を壊します)。同じネットに ${refs.join(', ')} がいます。+ のレールと − のレールをつないでいる線を消します`];
  });
}

/** + の電源が来ているのに、使う部品の無いレール。部品の側の線を忘れている。 */
function idleRailDoubts({ parts, nets }: BoardWiring): string[] {
  const pins = parts.flatMap((part) => part.pins.map(({ name }) => ({ part, name, ref: `${part.id}.${name}` })));
  const plain = (ref: string): boolean => pins.some((pin) => pin.ref === ref && pin.part.kind === 'device' && (GIVES['+'].test(pin.name) || PROBE.test(pin.name)));
  const fed = nets.filter(({ refs, strips }) => strips.some((strip) => strip.includes('rail:+')) && refs.some((ref) => pins.some((pin) => pin.ref === ref && pin.part.kind === 'device' && GIVES['+'].test(pin.name))));
  const givers = fed.flatMap(({ refs }) => refs.filter((ref) => pins.some((pin) => pin.ref === ref && GIVES['+'].test(pin.name) && !PROBE.test(pin.name))));
  const others = nets.filter((net) => net !== fed[0] && net.refs.length > 0 && net.strips.some((strip) => strip.includes('rail:+')));
  // 機器の + が 2 つあれば、片方は使う側 (モーターや電流計)。
  if (fed.length !== 1 || givers.length !== 1 || others.length > 0 || !fed[0]!.refs.every(plain)) return [];
  const rail = railName(fed[0]!.strips.find((strip) => strip.includes('rail:+'))!);
  return [`レール ${rail} に電源 (${fed[0]!.refs.join(', ')}) は来ていますが、そこから電気を取る部品がありません。使う部品の列へ、${rail} から線を引きます`];
}

/** 電源と信号の来ていない所。`told` は、もう言ったピン。 */
export function feedDoubts(wiring: BoardWiring, isWired: IsWired, told: readonly string[]): string[] {
  if (wiring.wires.length === 0) return [];
  const supplies = supplyDoubts(wiring, isWired);
  const rails = railDoubts(wiring).filter(({ sign }) => !supplies.some((one) => one.sign === sign));
  return [...supplies.filter(({ ref }) => !told.includes(ref)), ...rails].map(({ said }) => said)
    .concat(crossedDoubts(wiring), idleRailDoubts(wiring), signalDoubts(wiring, isWired).filter((said) => !told.some((ref) => said.startsWith(`${ref} `))), dividerDoubts(wiring, isWired).filter((said) => !told.some((ref) => said.startsWith(`${ref} `))));
}
