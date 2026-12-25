import { fail, ok } from '../errors.ts';
import type { Result } from '../types.ts';
import type { Mm, Sheet } from './sheet.ts';
import { spotKey } from './sheet.ts';

/** KiCad の線を、フェンスの `wires:` の行にまとめる (52 の docs/215)。 */

/** 図面に置いたピン。 */
export type SpotPin = {
  readonly id: string;
  readonly number: string;
  readonly at: Mm;
  /** 胴へ向かう向き (度。図面の上で、右が 0・下が 90)。 */
  readonly heading: number;
  /** 「つながない」と決めた端子。同じ場所に重ねてあっても、KiCad は互いにつながない。 */
  readonly isOpen: boolean;
};

export type WireEnds = {
  readonly pins: ReadonlyMap<string, readonly SpotPin[]>;
  /** 電源の印・名札・電源の端のある所。 */
  readonly marks: ReadonlySet<string>;
  /** 電源の印の柄が出ている所 (分かれ目の向きに 1 つ数える)。 */
  readonly stems: ReadonlySet<string>;
  /** 図面の座標 → 番地の綴り。 */
  readonly cellAt: (spot: Mm) => string;
};

type Step = { readonly id: string; readonly from: Mm; readonly to: Mm };

/** 黒丸の半径より短く、分かれ目に見えない線の長さ (mm)。 */
const HIDDEN_MM = 0.45;
/** 1 行に並べる番地の数。長い線は途中で行を分ける。 */
const MOST_STOPS = 7;
/** 丸と名札で切った後の線の数の上限。長い線を重ね、上に丸を並べると、掛け算で増える。 */
const MOST_STEPS = 50_000;
const NEAR = 1e-6;

/** 点が線の途中 (両端を除く) に乗っているか。 */
function isOn([a, b]: readonly [Mm, Mm], p: Mm): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  if (Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) > NEAR) return false;
  const along = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx ** 2 + dy ** 2);
  return along > NEAR && along < 1 - NEAR;
}

/**
 * 線を、丸と名札の所で切る。**KiCad は、丸か名札の無い所では、線の途中に乗ったピンも、
 * 線の途中で終わる別の線もつながない** (KiCad にネットリストを書かせて確かめた)。
 */
function cutWires({ wires, labels, junctions }: Sheet): readonly Step[] | null {
  const cuts = [...new Map([...labels.map(({ at }) => at), ...junctions].map((spot) => [spotKey(spot), spot])).values()];
  // 重ねて引いた線は 1 本に数える。
  const steps = new Map<string, Step>();
  let count = 0;
  for (const wire of new Map(wires.map((one) => [one.map(spotKey).sort().join('|'), one])).values()) {
    const [start, end] = wire;
    const far = (p: Mm): number => (p[0] - start[0]) ** 2 + (p[1] - start[1]) ** 2;
    const stops = [start, ...cuts.filter((spot) => isOn(wire, spot)).sort((a, b) => far(a) - far(b)), end];
    count += stops.length - 1;
    if (count > MOST_STEPS) return null;
    for (const [index, to] of stops.slice(1).entries()) {
      const from = stops[index] ?? to;
      const [a, b] = [spotKey(from), spotKey(to)];
      if (a !== b) steps.set([a, b].sort().join('|'), { id: [a, b].sort().join('|'), from, to });
    }
  }
  return [...steps.values()];
}

/** 場所 → そこから出ている線。 */
function stepsBySpot(steps: readonly Step[]): ReadonlyMap<string, readonly Step[]> {
  const next = new Map<string, Step[]>();
  const put = (step: Step): void => {
    const key = spotKey(step.from);
    const here = next.get(key);
    if (here === undefined) next.set(key, [step]);
    else here.push(step);
  };
  for (const step of steps) {
    put(step);
    put({ id: step.id, from: step.to, to: step.from });
  }
  return next;
}

/**
 * 見える向きが 3 つ以上に分かれる丸。ピンの線に配線が重なって進む所は、KiCad は丸を打つが、
 * 図では 1 本の線か曲がり角にしか見えないので数えない。黒丸に隠れるほど短いはみ出しも数えない。
 */
function branchesOf(junctions: readonly Mm[], next: ReadonlyMap<string, readonly Step[]>, { pins, stems }: WireEnds): readonly Mm[] {
  return junctions.filter((spot) => {
    const key = spotKey(spot);
    const wires = (next.get(key) ?? [])
      .filter(({ to }) => Math.hypot(to[0] - spot[0], to[1] - spot[1]) > HIDDEN_MM)
      .map(({ to }) => Math.round(Math.atan2(to[1] - spot[1], to[0] - spot[0]) * 180 / Math.PI));
    const headings = new Set([...wires, ...(pins.get(key) ?? []).map(({ heading }) => heading)].map((degree) => (degree + 360) % 360));
    return headings.size + (stems.has(key) ? 1 : 0) >= 3;
  });
}

/** 枝をつないで 1 行にまとめる。ピン・印・分かれ目・行き止まりで止まる。 */
function walkAll(next: ReadonlyMap<string, readonly Step[]>, isStop: (key: string) => boolean): readonly (readonly Mm[])[] {
  const used = new Set<string>();
  const walk = (first: Step): readonly Mm[] => {
    const path: Mm[] = [first.from];
    for (let step: Step | undefined = first; step !== undefined && !used.has(step.id);) {
      used.add(step.id);
      path.push(step.to);
      const key = spotKey(step.to);
      if (isStop(key) || path.length > MOST_STOPS) break;
      step = next.get(key)?.find(({ id }) => !used.has(id));
    }
    return path;
  };
  // 先に止まる所から歩き、残り (どこでも止まらない輪) を後で拾う。
  return [true, false].flatMap((fromStop) => [...next].flatMap(([key, steps]) => (fromStop && !isStop(key)
    ? [] : steps.flatMap((step) => (used.has(step.id) ? [] : [walk(step)])))));
}

export function wirePaths(sheet: Sheet, ends: WireEnds): Result<{ readonly wires: readonly string[]; readonly branches: readonly Mm[] }> {
  const { pins, marks, cellAt } = ends;
  const steps = cutWires(sheet);
  if (steps === null) return fail(`図面の線が、丸と名札で細かく切れすぎます (${MOST_STEPS} 本まで)`, null);
  const next = stepsBySpot(steps);
  const isStop = (key: string): boolean => pins.has(key) || marks.has(key) || (next.get(key) ?? []).length !== 2;
  const nameOf = (pin: SpotPin): string => `${pin.id}.${pin.number}`;
  const written = (spot: Mm): string => {
    const pin = pins.get(spotKey(spot))?.[0];
    return pin === undefined ? cellAt(spot) : nameOf(pin);
  };
  const straight = (path: readonly Mm[]): readonly Mm[] => path.filter((spot, index) => {
    const [before, after] = [path[index - 1], path[index + 1]];
    return before === undefined || after === undefined || pins.has(spotKey(spot)) || !isOn([before, after], spot);
  });
  const paths = walkAll(next, isStop).map((path) => straight(path).map(written).join(' -- '));
  // 同じ場所に重なったピンと印は、線が無くてもつながる。
  const touching = [...pins].flatMap(([key, [first, ...others]]) => (first === undefined ? [] : [
    ...others.filter((other) => !first.isOpen && !other.isOpen).map((other) => `${nameOf(first)} -- ${nameOf(other)}`),
    ...(marks.has(key) ? [`${cellAt(first.at)} -- ${nameOf(first)}`] : []),
  ]));
  return ok({ wires: [...paths, ...touching], branches: branchesOf(sheet.junctions, next, ends) });
}
