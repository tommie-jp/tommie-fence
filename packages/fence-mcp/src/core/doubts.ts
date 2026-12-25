import { looksOfCircuit, openEndsOf, scenesOfCircuit } from 'circuit-fence/src/core';
import type { CircuitLooks, PinCell } from 'circuit-fence/src/core';
import { checkScene } from 'fence-check';
import type { CardTable } from 'fence-kit';
import { chargeDoubtsOf } from './charge.ts';
import { deadLedLines, deadLedsOf } from './deadLeds.ts';
import { missingPins } from './neededPins.ts';
import { namesakeLines, signalLines } from './signalDoubts.ts';
import { timerDoubts } from './timerDoubts.ts';
import type { PinRow } from './pins.ts';
import { clampedLines, reversedLedsOf, reversedLines, supplyShortsOf } from './polarity.ts';
import { wordsOf } from './partWords.ts';
import type { NetRow, Ran } from './ran.ts';

/**
 * 回路図の、**組んでも動かないかもしれない所**。短絡した部品と、ネットの違う線の重なりと、IC の電源・GND のピンの空きと、
 * 抵抗を共用する並列の LED と、片側しか電源に届いていない LED と、逆向きの LED と、電源と GND の短絡。
 *
 * コアの ERC は、ピンの多い箱の余ったピンを言わない (使わないピンがあるのが普通なので)。しかし電源と GND だけは
 * 要らないことがまず無く、図の上では GND の記号がピンに触れていても、番地が重なるだけではつながらない
 * (ベンチマークの 555 の題で、AI がこれに気づかないまま完成とした)。
 * 名札を見せるだけの図もあるので、`ok` もお知らせの数も変えない。
 */

const GROUND = /^(A|D|P)?GND\d*$|^VSS$/i;
const SUPPLY = /^(A|D|P)?V(CC|DD)\d*$|^V\+$|^VS$/i;

/** ピンの外側へ 1 マス出た番地。 */
function outside({ side, at }: PinCell): string {
  const [col = 0, row = 0] = at.split(',').map(Number);
  const moved = { left: [col - 1, row], right: [col + 1, row], top: [col, row - 1], bottom: [col, row + 1] }[side];
  return moved.map((value) => Math.round((value ?? 0) * 100) / 100).join(',');
}

function powerDoubts({ part, pins }: PinRow, wired: ReadonlySet<string>): string[] {
  const isWired = ({ name, number }: PinCell): boolean => wired.has(`${part}.${name}`) || wired.has(`${part}.${number ?? name}`);
  // 1 本もつないでいない箱は、形を見せるだけの図。
  if (!pins.some(isWired)) return [];
  return ([[SUPPLY, 'VCC: vcc', ' 5V'], [GROUND, 'G: ground', '']] as const).flatMap(([names, symbol, value]) => {
    // 同じ名前のピンが何本もある箱 (マイコンボードの GND) は、どれか 1 本がつながっていればよい。
    const group = pins.filter(({ name }) => names.test(name));
    const first = group[0];
    if (first === undefined || group.some(isWired)) return [];
    const cell = outside(first);
    return [`${part}.${first.name} がどこにもつながっていません (記号を同じ番地に置いて触れているだけでは、つながりません)。`
      + `${symbol} ${cell}${value} を置き、- ${part}.${first.name} -- ${cell} と線を引きます`];
  });
}

/** 両端が同じネットの組に、同じ向きで乗っている LED。 */
export function sharedDoubts(leds: readonly string[], netlist: readonly NetRow[]): string[] {
  const netOf = (ref: string): string | undefined => netlist.find(({ refs }) => refs.includes(ref))?.name;
  const between = leds.map((id) => ({ id, nets: `${netOf(`${id}.1`) ?? id}|${netOf(`${id}.2`) ?? id}` }));
  const groups = [...new Set(between.map(({ nets }) => nets))].map((nets) => between.filter((one) => one.nets === nets).map(({ id }) => id));
  return groups.filter((ids) => ids.length > 1).map((ids) =>
    `${ids.join(' と ')} が並列で、電流を決める抵抗を共用しています。順方向電圧のわずかな差で電流が片方に寄るので、LED 1 個ごとに抵抗を 1 本ずつ直列に入れます`);
}

/** 両端が同じネットに来ている部品 (コアの ERC の指摘)。わざとだと書いた物 (`expect:`) は言わない。 */
const shortDoubts = (erc: readonly string[], netlist: readonly NetRow[]): string[] => erc.flatMap((entry) => {
  const id = /([^\s:]+) の両端が同じネットに来ています/.exec(entry)?.[1];
  if (id === undefined || entry.includes('[想定どおり')) return [];
  const net = netlist.find(({ refs }) => refs.includes(`${id}.1`));
  return [`${id} が配線で短絡しています${net === undefined ? '' : ` (両端がネット ${net.name}: ${net.refs.join(', ')})`}。`
    + 'つながるはずの無い線どうしが、途中で触れているか重なっています。その線を別の行か列へ回します'];
});

/**
 * ネットの違う 2 本が、同じ道に重なって走る所。**図では 1 本に見える**ので、図のとおりに組むと短絡する
 * (ネットリストは正しいので、ほかの検査は通ってしまう)。部品の足と重なる線は、両端のどちらのネットでもないときだけ言う。
 */
function overlapDoubts(source: string, netlist: readonly NetRow[], cards?: CardTable): string[] {
  const refsOf = (net: string): string => {
    const refs = netlist.find(({ name }) => name === net)?.refs ?? [];
    return refs.length === 0 ? '部品につながっていない線' : `ネット ${net}: ${refs.join(', ')}`;
  };
  return scenesOfCircuit(source, cards).flatMap((scene) => {
    const netsOf = (id: string): readonly string[] => {
      const net = scene.wires.find((wire) => wire.id === id && wire.lead !== true)?.net;
      return net == null ? netlist.filter(({ refs }) => refs.includes(`${id}.1`) || refs.includes(`${id}.2`)).map(({ name }) => name) : [net];
    };
    const say = (id: string, nets: readonly string[]): string => (nets.length === 1 ? `${id} (${refsOf(nets[0]!)})` : id);
    return checkScene(scene).filter(({ kind }) => kind === 'wire-overlap').flatMap(({ a, b }) => {
      const [one, other] = [netsOf(a), netsOf(b)];
      if (one.some((net) => other.includes(net))) return [];
      return [`${say(a, one)} と ${say(b, other)} が同じ道に重なっています。つながっていない 2 本が、図では 1 本に見えます。片方の線を別の行か列へ回します`];
    });
  });
}

/** 電源のピンを描かない記号。電源の記号を 1 つ置いて「ここに電源をつなぐ」と見せる図がある。 */
const PINLESS = /^(opamp|not|buffer|x?n?(and|or))$/;
const SYMBOLS: Readonly<Record<string, string>> = { ground: 'GND', vcc: '電源', vee: '電源' };

/** 何も無い番地で終わる線と、どこにもつながっていない記号。番地の数え間違いか、線の書き忘れ。 */
function openDoubts(source: string, kinds: CircuitLooks['kinds'], isPowerTold: boolean, cards?: CardTable): string[] {
  const { ends, symbols } = openEndsOf(source, cards);
  // 電源のピンの空いた IC があれば、そちらが先 (記号は、そのピンに触れて置いてあることが多い)。
  const isTold = (type: string): boolean => (type === 'ground' ? isPowerTold : /^v(cc|ee)$/.test(type) && (isPowerTold || kinds.some((one) => PINLESS.test(one.type))));
  return [
    ...ends.map(({ wire, at }) => `線 ${wire} の端 ${at} に、つなぐ相手がいません (部品のピンも、ほかの線も来ていません)。番地を数え違えていないか確かめます。`
      + 'わざと開いておく端なら、そばに text の注釈で「開放」のように書くか、points: で番地に名前を付けます'),
    ...symbols.filter(({ type }) => !isTold(type)).map(({ id, type, at }) =>
      `${id} (${at} の${SYMBOLS[type] ?? '端子'}の記号) がどこにもつながっていません。つなぐ相手から ${at} まで線を引きます。使わないなら消します`),
  ];
}

/** 使っている回路の、空いた入力 (DIP のオペアンプとゲート)。 */
function inputDoubts(pins: readonly PinRow[], kinds: CircuitLooks['kinds'], wired: ReadonlySet<string>): string[] {
  return pins.flatMap(({ part, pins: cells }) => {
    const type = kinds.find(({ id }) => id === part)?.type ?? '';
    if (!/^(ic|device|dip\d+|sip\d+|relay.*|transformer.*|photocoupler.*|usb-.*)$/.test(type)) return [];
    const names = cells.map(({ name }) => name);
    const missing = missingPins(type, names, (name) => wired.has(`${part}.${name}`));
    const spots = cells.filter(({ name }) => missing.includes(name)).map(({ name, at }) => `${part}.${name} (${at})`);
    return spots.length === 0 ? [] : [`${spots.join('、')} がどこにもつながっていません。${type === 'device' ? 'つなぐ線を書きます。使わないピンなら、pins: から外します' : !/^(ic|dip|sip)/.test(type) ? '配線にピンの名前を書いてつなぎます' : '使っている回路の入力なので、空けたままにできません。配線にピンの名前を書いてつなぎます'}`];
  });
}

/** 線の 1 本も無い図の、片側しかつないでいない電源。部品の端を重ねるだけで描いた図の、最後の 1 本を忘れた所。 */
function lonelySupplies(netlist: Ran['netlist'], kinds: CircuitLooks['kinds']): string[] {
  const alone = (ref: string): boolean => !netlist.some(({ refs }) => refs.includes(ref) && refs.length > 1);
  return kinds.filter(({ type }) => /^(battery|vsource|sine)$/.test(type)).flatMap(({ id }) => {
    const open = [`${id}.1`, `${id}.2`].filter(alone);
    return open.length === 1 ? [`${open[0]} がどこにもつながっていません。電流の戻る道が無いので、回路が閉じるように線を引きます`] : [];
  });
}

/** 図 1 枚の、確かめる所。無ければ空。 */
export function doubtsOf(source: string, { netlist, erc }: Pick<Ran, 'netlist' | 'erc'>, pins: readonly PinRow[], cards?: CardTable): string[] {
  const looks = looksOfCircuit(source, cards);
  // 使わないと書いてあるピン (`unused:`) は、空いていても言わない。
  const wired = new Set([...netlist.flatMap(({ refs }) => refs), ...(looks?.unused ?? [])]);
  const leds = looks?.leds ?? [];
  const power = pins.flatMap((row) => powerDoubts(row, wired));
  const kinds = looks?.kinds ?? [];
  const reversed = reversedLedsOf(netlist, kinds, wordsOf(source, cards));
  const dead = deadLedsOf({ nets: netlist, leds: leds.map((id) => ({ id, anode: '1', cathode: '2' })), through: new Set(looks?.through) });
  return [...supplyShortsOf(netlist, kinds).map(({ said }) => said), ...shortDoubts(erc, netlist), ...overlapDoubts(source, netlist, cards), ...openDoubts(source, kinds, power.length > 0, cards), ...power, ...(/^wires:/m.test(source) ? [] : lonelySupplies(netlist, kinds)), ...inputDoubts(pins, kinds, wired), ...timerDoubts(netlist, kinds, pins.filter((row) => row.pins.some(({ name }) => name === 'DISCH')).map(({ part }) => part)), ...signalLines(netlist, kinds), ...namesakeLines(netlist, kinds, pins), ...sharedDoubts(leds, netlist), ...clampedLines(netlist, kinds), ...reversedLines(reversed, source),
    ...deadLedLines(dead.filter(({ id }) => !reversed.some((led) => led.id === id))),
    ...chargeDoubtsOf(netlist, new Set(looks?.capacitors))];
}

/** 文面に足す行。 */
export const doubtLines = (doubts: readonly string[]): string[] => (doubts.length === 0 ? [] : [
  '  このままでは動かないかもしれない所:',
  ...doubts.map((doubt) => `    ・${doubt}`),
]);
