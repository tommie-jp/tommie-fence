import { wiringsOfBreadboard } from 'breadboard-fence/src/core';
import type { BoardPart, BoardWire, BoardWireEnd, BoardWiring } from 'breadboard-fence/src/core';
import type { CardTable } from 'fence-kit';
import { chargeDoubtsOf } from './charge.ts';
import { deadLedLines, deadLedsOf } from './deadLeds.ts';
import { reversedLedsOf, reversedLines, supplyShortsOf } from './polarity.ts';
import type { PolarNet, ReversedLed } from './polarity.ts';

/**
 * ブレッドボード図の、**組みやすさと追いやすさの助言**と、組んでも動かないかもしれない所。
 *
 * ブレッドボードは同じ列の 5 穴が中でつながっているので、要らないジャンパーを足しても、線を斜めに渡しても、
 * 電気としては正しい。エラーにも崩れにも出ないまま、線の追いにくい図になる (ベンチマークで人が「惜しい」と言った図に多い)。
 * 回路図の助言 (`tips.ts`) と同じく、**書き替え方まで 1 行で言い**、`ok` もお知らせの数も変えない。
 */

const PLUS = /^(\+|OUT\+|V\+)$/;
const MINUS = /^([-−]|OUT-|V-|GND)$/;
/** 5 穴の行。上の半分と下の半分。 */
const ROWS = ['abcde', 'fghij'] as const;
const HOLE = /^((?:\d+:)?)([a-j])(\d+)$/;

type Spot = { readonly tier: string; readonly row: string; readonly col: number };

function spotOf(hole: string | null): Spot | null {
  const found = HOLE.exec(hole ?? '');
  return found === null ? null : { tier: found[1]!, row: found[2]!, col: Number(found[3]) };
}

const halfOf = ({ tier, row }: Spot): string => `${tier}${ROWS[0].includes(row) ? 'top' : 'bottom'}`;

/** 板の外の電源。線の出るピンが + と − だけの機器。 */
const isSupply = ({ kind, pins }: BoardPart): boolean =>
  kind === 'device' && pins.some(({ name }) => PLUS.test(name)) && pins.every(({ name }) => PLUS.test(name) || MINUS.test(name));

const endName = ({ hole, pin }: BoardWireEnd): string => hole ?? pin ?? '';
const written = ({ from, to }: BoardWire): string => `${endName(from)} -- ${endName(to)}`;

const usedHoles = ({ parts, wires }: BoardWiring): ReadonlySet<string> => new Set([
  ...parts.flatMap(({ pins }) => pins.flatMap(({ hole }) => hole ?? [])),
  ...wires.flatMap(({ from, to }) => [from.hole, to.hole].flatMap((hole) => hole ?? [])),
]);

/** 2 つの部品だけをつなぐジャンパー。片方をもう片方の列へ挿せば消える。 */
function spareTips({ parts, wires, nets }: BoardWiring): { readonly said: string; readonly lines: readonly BoardWire[] }[] {
  const leads = parts.filter(({ kind }) => kind === 'two-lead')
    .flatMap((part) => part.pins.map((pin) => ({ part, pin, ref: `${part.id}.${pin.name}` })));
  return nets.flatMap(({ refs, strips }) => {
    const [one, other] = refs.map((ref) => leads.find((lead) => lead.ref === ref));
    if (refs.length !== 2 || one === undefined || other === undefined || one.part === other.part) return [];
    const [here, there] = [spotOf(one.pin.hole), spotOf(other.pin.hole)];
    if (here === null || there === null || one.pin.strip === other.pin.strip) return [];
    const lines = wires.filter(({ from, to }) => strips.includes(from.strip) && strips.includes(to.strip));
    const moved = there.col - here.col;
    const along = halfOf(here) === halfOf(there) && moved !== 0
      ? `${other.part.id} を ${Math.abs(moved)} 列${moved > 0 ? '左' : '右'}へ寄せ (もう片方のピンと、そこへ行く線の列も同じだけ動かす)、`
      : `${other.part.id} を挿し直し、`;
    const said = `${one.ref} と ${other.ref} をつなぐ線 ${lines.map(written).join('、')} は要りません。同じ列の 5 穴は中でつながっているので、`
      + `${along}${other.pin.name} を ${one.pin.hole} と同じ ${here.col} 列の空いた穴へ挿して、この線を消します`;
    return [{ said, lines }];
  });
}

/** 同じ半分の中で、行も列も違う穴へ渡す線。両端の列に空いた行があれば、まっすぐにできる。 */
function slantTips(wiring: BoardWiring, spare: ReadonlySet<BoardWire>): string[] {
  // 助言どうしが同じ穴や同じ道を取り合わないように、すすめた線の道も使用済みに数える。
  const used = new Set(usedHoles(wiring));
  return wiring.wires.flatMap((wire) => {
    const [a, b] = [spotOf(wire.from.hole), spotOf(wire.to.hole)];
    if (spare.has(wire) || a === null || b === null || a.row === b.row || a.col === b.col || halfOf(a) !== halfOf(b)) return [];
    const own = [wire.from.hole, wire.to.hole];
    const free = (row: string, col: number): boolean => own.includes(`${a.tier}${row}${col}`) || !used.has(`${a.tier}${row}${col}`);
    const [left, right] = [Math.min(a.col, b.col), Math.max(a.col, b.col)];
    // 間の穴に何も挿さっていない行ほどよい (線が、つながっていない穴の上を通らない)。
    const crowd = (row: string): number => [...used].filter((hole) => {
      const spot = spotOf(hole);
      return spot !== null && spot.tier === a.tier && spot.row === row && spot.col > left && spot.col < right;
    }).length;
    const rows = [...(ROWS.find((half) => half.includes(a.row)) ?? '')].filter((row) => free(row, a.col) && free(row, b.col))
      .sort((x, y) => crowd(x) - crowd(y));
    const row = rows[0];
    if (row !== undefined) for (let col = left; col <= right; col += 1) used.add(`${a.tier}${row}${col}`);
    return [`線 ${written(wire)} が斜めに走っています。${row === undefined
      ? '両端を同じ行の穴にします (同じ列なら、どの行の穴でも同じです)'
      : `同じ行にして - ${a.tier}${row}${a.col} -- ${b.tier}${row}${b.col} と書きます (同じ列なら、どの行の穴でも同じです)`}`];
  });
}

/** レールから、違う列や溝の向こうの穴へ斜めに渡す線。 */
function railTips({ wires }: BoardWiring): string[] {
  const steps = wires.flatMap(({ from, to }) => {
    const [rail, hole] = from.kind === 'rail' ? [from, to] : [to, from];
    const spot = spotOf(hole.hole);
    const found = /^((?:\d+:)?)([+-])([tb])(\d+)$/.exec(rail.hole ?? '');
    if (rail.kind !== 'rail' || hole.kind !== 'hole' || spot === null || found === null) return [];
    const [side, row] = ROWS[0].includes(spot.row) ? ['t', 'a'] : ['b', 'j'];
    if (side === found[3] && Number(found[4]) === spot.col) return [];
    const [sign, color] = found[2] === '+' ? ['+', 'red'] : ['-', 'black'];
    return [`${endName(rail)} -- ${endName(hole)} → - ${found[1]}${sign}${side}${spot.col} -- ${spot.tier}${row}${spot.col} ${color}`];
  });
  return steps.length === 0 ? [] : [`レールからの線が斜めに走っています。使う穴と同じ列から、上の半分へは上のレール、下の半分へは下のレールで縦に下ろします`
    + ` (下のレールを使うなら - +t1 -- +b1 red と - -t2 -- -b2 black で電源を渡す): ${steps.join('、')}`];
}

/** 板の外の電源から、レールを通さずに部品の列へ入る線。 */
function aroundTips({ parts, wires, rails }: BoardWiring): string[] {
  if (!rails) return [];
  const supplies = parts.filter(isSupply).map(({ id }) => id);
  const direct = wires.flatMap(({ from, to }) => ([[from, to], [to, from]] as const)
    .filter(([pin, hole]) => supplies.some((id) => pin.pin?.startsWith(`${id}.`)) && hole.kind === 'hole'));
  if (direct.length === 0) return [];
  const steps = direct.map(([pin, hole]) => {
    const [sign, color] = MINUS.test(pin.pin!.slice(pin.pin!.indexOf('.') + 1)) ? ['-', 'black'] : ['+', 'red'];
    const spot = spotOf(hole.hole);
    const side = spot !== null && ROWS[1].includes(spot.row) ? 'b' : 't';
    const link = side === 't' ? '' : ` と - ${sign}t${sign === '+' ? 29 : 30} -- ${sign}b${sign === '+' ? 29 : 30} ${color} (上と下のレールをつなぐ)`;
    return `- ${pin.pin} -- ${sign}t${sign === '+' ? 2 : 3} ${color}${link} と - ${sign}${side}${spot?.col ?? ''} -- ${hole.hole} ${color}`;
  });
  return [`電源の線が、レールを通らずに部品の列へ直に入っています。電源はまずレール (+t / -t) へ入れ、部品へはレールから同じ列へ縦に下ろします: ${steps.join('、')}`];
}

/** 電源の線の色。+ のレールは赤、− のレールは黒 (負の電源に使う青は言わない)。 */
function colorTips({ parts, wires }: BoardWiring): string[] {
  const supplies = parts.filter(isSupply).map(({ id }) => id);
  const signOf = ({ kind, hole, pin, strip }: BoardWireEnd): '+' | '-' | null => {
    if (kind === 'rail' && hole !== null) return strip.includes('rail:+') ? '+' : '-';
    if (pin === null || !supplies.some((id) => pin.startsWith(`${id}.`))) return null;
    return MINUS.test(pin.slice(pin.indexOf('.') + 1)) ? '-' : '+';
  };
  return ([['+', 'red', '赤 (red)'], ['-', 'black', '黒 (black)']] as const).flatMap(([sign, color, name]) => {
    const wrong = wires.filter((wire) => [wire.from, wire.to].some((end) => signOf(end) === sign)
      && wire.color !== color && !(sign === '-' && wire.color === 'blue'));
    return wrong.length === 0 ? [] : [`電源の ${sign === '+' ? '+' : '−'} 側の線は${name}にします: ${wrong.map(written).join('、')}`];
  });
}

/** 図 1 枚への助言。無ければ空。 */
export const boardTipsOf = (source: string, cards?: CardTable): string[] =>
  wiringsOfBreadboard(source, cards === undefined ? {} : { cards })
    .flatMap((wiring) => {
      const spare = spareTips(wiring);
      const gone = new Set(spare.flatMap(({ lines }) => lines));
      return [...aroundTips(wiring), ...railTips(wiring), ...spare.map(({ said }) => said), ...slantTips(wiring, gone), ...colorTips(wiring)];
    });

type Net = BoardWiring['nets'][number];

const railName = (strip: string): string => strip.replace('rail:', '').replace('/', ':');

/** `from` から `to` まで、線をたどる道 (幅優先)。無ければ空。 */
function pathOf(wires: readonly BoardWire[], from: string, to: string): readonly { readonly wire: BoardWire; readonly strip: string }[] {
  const seen = new Set([from]);
  let paths: { readonly at: string; readonly steps: readonly { readonly wire: BoardWire; readonly strip: string }[] }[] = [{ at: from, steps: [] }];
  while (paths.length > 0) {
    const next: typeof paths = [];
    for (const { at, steps } of paths) {
      if (at === to) return steps;
      for (const wire of wires) {
        const ends = [wire.from.strip, wire.to.strip];
        const other = ends[0] === at ? ends[1] : ends[1] === at ? ends[0] : undefined;
        if (other === undefined || seen.has(other)) continue;
        seen.add(other);
        next.push({ at: other, steps: [...steps, { wire, strip: other }] });
      }
    }
    paths = next;
  }
  return [];
}

/** + と − が同じネットにある電源。**どの線をたどるとつながるか**と、ぶつかっている列まで言う。 */
function supplyShorts({ parts, wires, nets }: BoardWiring): { readonly said: string; readonly net: Net }[] {
  return parts.filter(isSupply).flatMap(({ id, pins }) => {
    const plus = pins.find(({ name }) => PLUS.test(name));
    const minus = pins.find(({ name }) => MINUS.test(name));
    const net = plus === undefined ? undefined : nets.find(({ refs }) => refs.includes(`${id}.${plus.name}`));
    if (plus === undefined || minus === undefined || net === undefined || !net.refs.includes(`${id}.${minus.name}`)) return [];
    const steps = pathOf(wires, plus.strip, minus.strip);
    const holes = steps.slice(0, -1).filter(({ strip }) => !strip.includes('rail:')).flatMap(({ wire, strip }) =>
      [wire.from, wire.to].find((end) => end.strip === strip && end.hole !== null)?.hole ?? []);
    const where = [...new Set(holes.flatMap((hole) => {
      const spot = spotOf(hole);
      return spot === null ? [] : [`${spot.tier}${spot.col} 列の${ROWS[0].includes(spot.row) ? '上 (a〜e 行)' : '下 (f〜j 行)'}`];
    }))];
    const path = steps.length === 0 ? '' : ` + から − まで、線 ${steps.map(({ wire }) => written(wire)).join(' → ')} でつながっています。`;
    const cross = where.length === 0 ? '' : `${where.join('、')}は中でつながった 1 つの組なので、+ の線と − の線の片方だけを挿します。`;
    return [{ net, said: `**電源 ${id} の + と − が短絡しています** (組むと電源か部品を壊します)。${path}${cross}`
      + 'IC の電源のピンと GND のピンは別の列か、溝の反対側にあるので、ピンの穴を確かめて挿し分けます' }];
  });
}

/** 両端が同じネットにある 2 ピンの部品。図を見せるだけの、線の無い図では言わない。 */
function shortDoubts({ parts, nets, wires }: BoardWiring, blamed: readonly Net[]): string[] {
  if (wires.length === 0) return [];
  return parts.filter(({ kind, pins }) => kind === 'two-lead' && pins.length === 2).flatMap(({ id, pins }) => {
    const [one, other] = pins.map(({ name }) => nets.find(({ refs }) => refs.includes(`${id}.${name}`)));
    // 電源ごと短絡しているネットは、先にその 1 つを直す。
    if (one === undefined || one !== other || blamed.includes(one)) return [];
    return [`${id} の両端が同じネットにあり、短絡しています (${one.refs.join(', ')})。同じ列の 5 穴は中でつながっているので、片方のピンか線を別の列へ挿します`];
  });
}

/** 両端が同じネットの組に、同じ向きで乗っている LED。 */
function sharedDoubts({ parts, nets }: BoardWiring): string[] {
  const netOf = (ref: string): string => nets.find(({ refs }) => refs.includes(ref))?.name ?? ref;
  const leds = parts.filter(({ type }) => type === 'led')
    .map(({ id, pins }) => ({ id, between: pins.map(({ name }) => netOf(`${id}.${name}`)).join('|') }));
  return [...new Set(leds.map(({ between }) => between))]
    .map((between) => leds.filter((led) => led.between === between).map(({ id }) => id))
    .filter((ids) => ids.length > 1)
    .map((ids) => `${ids.join(' と ')} が並列で、電流を決める抵抗を共用しています。順方向電圧のわずかな差で電流が片方に寄るので、LED 1 個ごとに抵抗を 1 本ずつ直列に入れます`);
}

const SUPPLY_PINS = [/^(A|D|P)?V(CC|DD)\d*$|^V\+$/i, /^(A|D|P)?GND\d*$|^VSS$/i] as const;

/** 電源の来ていないレールから線を引いている所。上のレールと下のレールは、中でつながっていない。 */
function railDoubts({ parts, wires, nets }: BoardWiring): string[] {
  const netOf = (strip: string): Net | undefined => nets.find(({ strips }) => strips.includes(strip));
  const fed = parts.filter(isSupply).flatMap(({ pins }) => pins.map(({ strip }) => netOf(strip)));
  const railsOf = (net: Net | undefined): readonly string[] => net?.strips.filter((strip) => strip.includes('rail:')) ?? [];
  // 電源がレールに入っている図だけ (電源を描かない図や、列へ直に入れる図では言わない)。
  if (!fed.some((net) => railsOf(net).length > 0)) return [];
  const used = new Set(wires.flatMap(({ from, to }) => [from, to]).filter(({ kind }) => kind === 'rail').map(({ strip }) => strip));
  return [...used].filter((strip) => !fed.includes(netOf(strip))).map((strip) => {
    const rail = railName(strip);
    const refs = netOf(strip)?.refs ?? [];
    const source = fed.flatMap(railsOf).find((other) => other.at(-2) === strip.at(-2));
    const [col, color] = rail.includes('+') ? [29, 'red'] : [30, 'black'];
    const join = source === undefined ? '電源の線をこのレールへ入れます'
      : `電源の来ている ${railName(source)} とつなぎます (- ${railName(source)}${col} -- ${rail}${col} ${color})`;
    return `レール ${rail} に電源が来ていません${refs.length === 0 ? '' : ` (${refs.join(', ')} がつないである)`}。上のレールと下のレールは中でつながっていないので、${join}`;
  });
}

/** 片方のピンだけがつながっている 2 ピンの部品。 */
function looseDoubts({ parts, nets, wires }: BoardWiring): string[] {
  const isLone = (ref: string): boolean => (nets.find(({ refs }) => refs.includes(ref))?.refs.length ?? 1) === 1;
  const ends = wires.flatMap(({ from, to }) => [from.hole, to.hole]).flatMap((hole) => hole ?? []);
  return parts.filter(({ kind, pins }) => kind === 'two-lead' && pins.length === 2).flatMap(({ id, pins }) => {
    const lone = pins.filter(({ name }) => isLone(`${id}.${name}`));
    const [pin] = lone;
    const spot = spotOf(pin?.hole ?? null);
    if (lone.length !== 1 || pin === undefined || spot === null) return [];
    const across = ends.find((hole) => {
      const end = spotOf(hole);
      return end !== null && end.col === spot.col && end.tier === spot.tier && halfOf(end) !== halfOf(spot);
    });
    return [`${id}.${pin.name} (${pin.hole}) がどこにもつながっていません。${across === undefined
      ? `つなぐ相手を同じ ${spot.col} 列の、溝の同じ側の穴へ挿します`
      : `同じ列の ${across} に線が来ていますが、a〜e 行と f〜j 行は溝で切れています。線の端を ${pin.hole} と同じ側の空いた穴へ移します`}`];
  });
}

const THROUGH = /^(resistor|inductor|capacitor|switch|fuse|lamp|thermistor|photoresistor)/;

/** 片側しか電源に届いていない LED。片方のピンが空いているだけの物は `looseDoubts` が言う。 */
function deadDoubts({ parts, nets }: BoardWiring, reversed: readonly ReversedLed[]): string[] {
  const leds = parts.filter(({ type, pins }) => type === 'led' && pins.length === 2)
    .map(({ id, pins }) => ({ id, anode: pins[0]!.name, cathode: pins[1]!.name }));
  const dead = deadLedsOf({
    nets: nets.map(({ refs, strips }) => ({ refs, fed: strips.some((strip) => strip.includes('rail:')) })),
    leds,
    through: new Set(parts.filter(({ kind, type }) => kind === 'two-lead' && THROUGH.test(type)).map(({ id }) => id)),
  });
  return deadLedLines(dead.filter(({ id, refs }) => refs.length > 1 && !reversed.some((led) => led.id === id)));
}

/** 電源か GND のピンに何も来ていない IC。1 本もつないでいない IC (形の見本) では言わない。 */
function powerDoubts({ parts, nets }: BoardWiring): string[] {
  // レールへ線があれば、つないではある (そのレールに電源が来ているかは `railDoubts`)。
  const isWired = (id: string, name: string): boolean => nets.some(({ refs, strips }) =>
    refs.includes(`${id}.${name}`) && (refs.some((ref) => !ref.startsWith(`${id}.`)) || strips.some((strip) => strip.includes('rail:'))));
  return parts.filter(({ kind }) => kind === 'dip').flatMap(({ id, pins }) => {
    if (!pins.some(({ name }) => isWired(id, name))) return [];
    return SUPPLY_PINS.flatMap((names, index) => {
      const group = pins.filter(({ name }) => names.test(name));
      const first = group[0];
      if (first === undefined || group.some(({ name }) => isWired(id, name))) return [];
      const spot = spotOf(first.hole);
      const [sign, color] = index === 0 ? ['+', 'red'] : ['-', 'black'];
      const [side, row] = spot !== null && ROWS[1].includes(spot.row) ? ['b', 'j'] : ['t', 'a'];
      return [`${id}.${first.name} がどこにもつながっていません。レールから同じ列へ線を引きます (- ${sign}${side}${spot?.col ?? ''} -- ${row}${spot?.col ?? ''} ${color}。`
        + '上のレールと下のレールは中でつながっていないので、使う側にも電源を渡します)'];
    });
  });
}

/** レールの印を付けたネット (`polarity.ts` の形)。名前はレールの名前なので渡さない。 */
const polarNets = ({ nets }: BoardWiring): (PolarNet & { readonly from: Net })[] => nets.map((net) => ({
  from: net, refs: net.refs, rails: net.strips.flatMap((strip) => (strip.includes('rail:') ? [strip.includes('rail:+') ? '+' as const : '-' as const] : [])),
}));

/** 組んでも動かないかもしれない所。無ければ空。 */
export const boardDoubtsOf = (source: string, cards?: CardTable): string[] =>
  wiringsOfBreadboard(source, cards === undefined ? {} : { cards })
    .flatMap((wiring) => {
      const own = supplyShorts(wiring);
      const nets = polarNets(wiring);
      const others = supplyShortsOf(nets, wiring.parts).flatMap(({ net, said }) => {
        const from = nets.find((one) => one === net)?.from;
        return from === undefined || own.some((short) => short.net === from) ? [] : [{ said, net: from }];
      });
      const shorts = [...own, ...others];
      const reversed = reversedLedsOf(nets, wiring.parts, source);
      return [...shorts.map(({ said }) => said), ...shortDoubts(wiring, shorts.map(({ net }) => net)), ...railDoubts(wiring), ...looseDoubts(wiring), ...powerDoubts(wiring), ...sharedDoubts(wiring), ...reversedLines(reversed), ...deadDoubts(wiring, reversed),
        ...chargeDoubtsOf(wiring.nets, new Set(wiring.parts.filter(({ type }) => type.startsWith('capacitor')).map(({ id }) => id)))];
    });
