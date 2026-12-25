import { fenceError, safeToken } from '../errors.ts';
import { lookupConnectorSymbol } from 'fence-kit';
import { DEVICE, partTypeOf, pinPlaces, shownPinName } from '../parts.ts';
import type { Circuit } from './circuit.ts';
import { unusedNodes, usedAfterAll } from './unused.ts';
import type { Net } from './nets.ts';
import { wiringOf } from './nets.ts';
import { formatAddress } from './address.ts';
import { unconnectableAnchors } from '../kicadPart.ts';
import { cellOf as addressOf, nameOfEndpoint } from '../types.ts';
import type { FenceError, PartSpec } from '../types.ts';

/**
 * ERC — **図のとおりに組んでも動かない**、という指摘。読めなかったわけでも
 * 描けなかったわけでもないので、エラーではなくお知らせで返す
 * (perfboard の `erc/erc.ts` と同じ立て付け。3 つのフェンスで同じ扱いにする)。
 *
 * ここで見るのは次の物 (描き忘れた電源のユニットは `powerUnits.ts`、出力どうしの衝突は `outputClash.ts`)。**どれも「書いた人が気づけない」種類の間違い**で、図としては
 * 成立してしまうものを選んである:
 *
 * - どこにも届いていないピン (2 端子・1 端子)
 * - 配線が 1 本も指していないピン (多端子)
 * - 両端が同じネットに来ている部品 (配線で跨がれている)
 * - 部品のピンに届いていない配線
 * - 使わないと書いてあるのに、つながっているピン (`unused.ts`)
 *
 * `unused:` に書かれたピンと、KiCad の記号が「つながない」とするピン (`NC`) は、空いていても言わない。
 *
 * **うるさくしない線引きが本体。** 正しい図が毎回叱られると、帯を読まなくなる。
 */

/** 1 件に並べるピンの数の上限。これを超えたら数で言う。 */
const MAX_SHOWN = 4;

/**
 * ピンの並びがパッケージで決まる種類。**余ったピンを言わない** — `dip8` に 8 本
 * つなげとは言えないし、どのピンを使うかは型番の話で種類名からは決まらない
 * (`pico` の 40 本なら、使わないピンのほうが多い)。
 */
const PACKAGED = /^(dip|sip)\d+$/;

/**
 * **コネクタも余ったピンを言わない** — USB の D+ / D- は電源だけの回路では使わず、
 * ピンは差し出しているだけで、全部つなげという部品ではない。Type-A は 4 本なので
 * 上の「5 本以上」には掛からない (52 の docs/58)。
 */
const isPackaged = (part: PartSpec): boolean =>
  PACKAGED.test(part.type) || lookupConnectorSymbol(part.type) !== null
  // **機器も言わない** — モジュールのピンは差し出しているだけで、使うのは一部
  // (超音波センサーの 4 本、Analog Discovery の 30 本)。
  || part.type === DEVICE
  // **リレーも言わない** — 2 回路 (G5V-2) のうち 1 つしか使わないのが普通で、
  // NC か NO の片方だけ使うことも多い (52 の docs/66)。フォトカプラの 4 本は
  // 全部要るので言う。7 セグはピンの名前を刷った箱 (5 本以上) なので下で外れる。
  || part.type === 'relay'
  || (partTypeOf(part)?.pinLabels?.length ?? 0) > 4;

/**
 * どこにも届いていないピン。**自分しか乗っていないまとまり**にいて、しかも
 * **配線が 1 本も来ていない**端子は、つなぐ相手が居ない。
 *
 * 見逃すものが 3 つある。どれも「正しい図が毎回叱られる」のを避けるため:
 *
 * - **配線が来ている端**。交点まで線を引いて終える書き方は、記号のピンを見せる
 *   図 (文法リファレンスの記号表) がそうしている。線が引いてあるのは
 *   「ここまでは意図した」という印で、その先が空でも書いた人は見えている
 * - **`points:` で名前を付けた節点**。名前を付けたのは「ここから信号が
 *   出入りする」という意思表示
 * - **図に名前が出る記号** (`port` / `vcc` / `vee`)。それ自体が「外から来る」印。
 *   グラウンドは入らない — 名前は出るが、つながっていないグラウンドは間違い
 */
function looseTerminals(circuit: Circuit): FenceError[] {
  const unused = unusedNodes(circuit);
  const { rootOf, members } = wiringOf(circuit);
  const named = new Set([...circuit.points.values()].map((address) => rootOf(formatAddress(address))));
  const wired = new Set<string>();
  for (const wire of circuit.wires) {
    for (const endpoint of [wire.from, wire.to]) wired.add(rootOf(nameOfEndpoint(endpoint)));
  }

  const byRoot = new Map<string, typeof members>();
  for (const member of members) {
    const root = rootOf(member.cell);
    byRoot.set(root, [...(byRoot.get(root) ?? []), member]);
  }

  const found: FenceError[] = [];
  for (const [root, group] of byRoot) {
    const alone = group[0];
    if (group.length > 1 || alone === undefined || wired.has(root) || named.has(root)) continue;
    if (partTypeOf(alone.part)?.idLabel !== undefined || unused.has(alone.ref)) continue;
    found.push(fenceError(`${safeToken(alone.ref)} はどこにもつながっていません`, alone.part.line));
  }
  return found;
}

/**
 * 配線が 1 本も指していない多端子のピン。**多端子は指されて初めてネットに乗る**
 * ので、指されていないピンはネットリストに現れず、上の検査では見えない。
 */
function unusedPins(circuit: Circuit): FenceError[] {
  // **突き合わせるのはアンカー名。** ピンは `B` でも `base` でも書けるが、
  // 読んだ時点で 1 つに揃っている (`resolvePins`) ので、こちらもそちらで数える
  // — 人に見せる綴りで比べると、`Q1.B` と書いたピンを「指していない」と言う。
  const used = new Set(unusedNodes(circuit));
  for (const wire of circuit.wires) {
    for (const endpoint of [wire.from, wire.to]) {
      if (endpoint.kind === 'pin') used.add(`${endpoint.part}.${endpoint.pin}`);
    }
  }

  const found: FenceError[] = [];
  for (const part of circuit.parts) {
    if (part.kind !== 'multi-terminal' || isPackaged(part)) continue;
    const type = partTypeOf(part);
    if (type === null || type === undefined) continue;

    const free = unconnectableAnchors(part.id, part.type, part.value);
    const loose = pinPlaces(type)
      .filter((place) => !used.has(`${part.id}.${place.anchor}`) && !free.has(place.anchor))
      .map((place) => shownPinName(type, place.anchor));
    if (loose.length === 0) continue;

    const shown = loose.length > MAX_SHOWN
      ? `${loose.slice(0, MAX_SHOWN).join('、')} ほか ${loose.length - MAX_SHOWN} 本`
      : loose.join('、');
    found.push(fenceError(
      `${safeToken(part.id)} のピン ${shown} をどの配線も指していません`,
      part.line,
    ));
  }
  return found;
}

/**
 * 両端が同じネットに来ている部品。**配線で自分を跨がれている** —
 * 抵抗を入れたつもりが線で短絡していた、という取り違えを拾う。
 */
function shorted(circuit: Circuit, netlist: readonly Net[]): FenceError[] {
  const netOf = new Map<string, number>();
  for (const [index, net] of netlist.entries()) {
    for (const ref of net.refs) netOf.set(ref, index);
  }

  return circuit.parts.flatMap((part) => {
    if (part.kind !== 'two-terminal') return [];
    const one = netOf.get(`${part.id}.1`);
    const two = netOf.get(`${part.id}.2`);
    return one === undefined || one !== two
      ? []
      : [fenceError(`${safeToken(part.id)} の両端が同じネットに来ています (配線で短絡しています)`, part.line)];
  });
}

/**
 * 部品のピンに届いていない配線。**ネットリストには出てこない**
 * (`computeNets` はピンの乗ったまとまりしか出さない) ので、ここで言わないと
 * 黙って消える。
 */
function looseWires(circuit: Circuit): FenceError[] {
  const { rootOf, members } = wiringOf(circuit);
  const live = new Set(members.map((member) => rootOf(member.cell)));

  return circuit.wires.flatMap((wire) => {
    const ends = [wire.from, wire.to].map((endpoint) => rootOf(nameOfEndpoint(endpoint)));
    if (ends.some((root) => live.has(root))) return [];

    const spell = (endpoint: typeof wire.from): string => {
      const cell = addressOf(endpoint);
      return cell === null ? nameOfEndpoint(endpoint) : formatAddress(cell);
    };
    return [fenceError(
      `${spell(wire.from)} ${wire.operator} ${spell(wire.to)} は部品のピンを 1 つもつないでいません`,
      wire.line,
    )];
  });
}

/**
 * **配線が 1 本も無い図は回路ではない。** 記号を並べた表や、部品 1 つを見せる
 * 図がそれで、つながっていないのは当たり前 — そこで「つながっていません」と
 * 言うと、正しい図が毎回叱られて帯を読まなくなる
 * (文法リファレンスと例の図の半分がこれに当たる)。
 */
export const checkErc = (circuit: Circuit, netlist: readonly Net[]): FenceError[] =>
  (circuit.wires.length === 0
    ? []
    : [
      ...looseTerminals(circuit), ...unusedPins(circuit),
      ...shorted(circuit, netlist), ...looseWires(circuit), ...usedAfterAll(circuit, netlist),
    ]);
