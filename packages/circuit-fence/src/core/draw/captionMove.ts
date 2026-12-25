import type { Box, Canvas, Caption, CaptionRole } from './canvas.ts';
import type { Vec } from './metrics.ts';

/**
 * KiCad の記号の名札と値、端子の名前が、ほかの部品・線・字に掛かるときの逃がし先を決める。
 *
 * ふだんの置き場 (胴の左上と左下) で掛かっていなければ動かさない — 動かすのは、1 度描いて掛かった物だけ。
 * 決めた分だけずらして、図を描き直す (drawCircuit.ts)。座標は pt で y は上向き。
 */
export type CaptionShift = Readonly<Partial<Record<CaptionRole, Vec>>>;
/** 部品の番号 (描く順) → 名札と値をずらす量。同じ ID の端子が何個もあるので、ID では引かない。 */
export type CaptionMoves = ReadonlyMap<number, CaptionShift>;

/** 動かせる部品の番号と、その胴の箱。 */
export type Movable = { readonly part: number; readonly body: Box };
/** 斜めの線。`pad` は太さの半分。 */
type Slant = { readonly from: readonly [number, number]; readonly to: readonly [number, number]; readonly pad: number };
/** 1 度描いて控えた物: 名札と値のほかの箱、斜めの線と、`captions` の並びごとの部品の番号。 */
export type Trace = { readonly boxes: Box[]; readonly slants: Slant[]; readonly owners: number[] };
export const newTrace = (): Trace => ({ boxes: [], slants: [], owners: [] });

/** 胴と字の間、字の行の間、線のまわりに空ける幅 (pt)。 */
const GAP = 3;
const LINE_GAP = 1.5;
const MARGIN = 0.6;
/** 同じ行に並ぶ字との間。これより狭いと 1 語につながって読める。 */
const WORD_GAP = 4;
/** 斜めの線を箱に分ける長さ (pt)。 */
const SLICE = 3;
/** 1 つ掛かることの重さ (pt² の面積に足す)。浅く 2 つに掛かるより、深く 1 つに掛かるほうがまし。 */
const HIT_COST = 50;
/** 後ろの置き場ほど選びにくくする重さ。掛かり方が同じなら、先に書いた置き場になる。 */
const ORDER_COST = 0.1;
/** これより小さい得では動かさない (丸めの揺れで動かないように)。 */
const WORTH = 1;
/** 動かした字どうしの取り合いを見直す回数。 */
const SWEEPS = 3;

const boxOf = ({ cx, cy, width, height }: Caption): Box => ({ left: cx - width / 2, right: cx + width / 2, bottom: -cy - height / 2, top: -cy + height / 2 });
const grown = (box: Box, x: number, y: number): Box => ({ left: box.left - x, right: box.right + x, bottom: box.bottom - y, top: box.top + y });

const isTouching = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;

/** 斜めの線を、`area` に入る所だけ短い箱に分ける。長い線でも、箱の数は `area` の大きさで決まる。 */
function slicesIn({ from, to, pad }: Slant, area: Box): readonly Box[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const span = (start: number, step: number, low: number, high: number): readonly [number, number] => {
    const ends = [(low - pad - start) / step, (high + pad - start) / step];
    return [Math.min(...ends), Math.max(...ends)];
  };
  const [x, y] = [span(from[0], dx, area.left, area.right), span(from[1], dy, area.bottom, area.top)];
  const [enter, leave] = [Math.max(0, x[0], y[0]), Math.min(1, x[1], y[1])];
  if (enter >= leave) return [];
  const count = Math.ceil((Math.hypot(dx, dy) * (leave - enter)) / SLICE);
  return Array.from({ length: count }, (_, index) => {
    const [a, b] = [index, index + 1].map((edge) => enter + ((leave - enter) * edge) / count) as [number, number];
    const [xs, ys] = [[from[0] + dx * a, from[0] + dx * b], [from[1] + dy * a, from[1] + dy * b]];
    return grown({ left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) }, pad, pad);
  });
}

/** 描いた物の箱を控える土台。名札と値の字は `captions` にあるので、ここには入れない。 */
export function recording(canvas: Canvas, { boxes, slants }: Trace): Canvas {
  let tagged = false;
  const keep = (points: readonly (readonly [number, number])[], pad: number): void => {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    boxes.push(grown({ left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) }, pad, pad));
  };
  return {
    ...canvas,
    line: (points, width, look) => {
      canvas.line(points, width, look);
      points.slice(1).forEach((end, index) => {
        const start = points[index] ?? end;
        const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
        if (Math.abs(dx) < 1e-6 || Math.abs(dy) < 1e-6) keep([start, end], width / 2);
        else slants.push({ from: start, to: end, pad: width / 2 });
      });
    },
    circle: (x, y, radius, look) => {
      canvas.circle(x, y, radius, look);
      keep([[x, y]], look.reach ?? radius + look.stroke / 2);
    },
    shape: (d, look, points) => {
      canvas.shape(d, look, points);
      if (points.length > 0) keep(points, look.width / 2);
    },
    // 名札と値は、字のすぐ後に箱を渡す。その箱だけを飛ばす。
    text: (markup, x, baseline, look) => {
      canvas.text(markup, x, baseline, look);
      tagged = look.tag !== undefined;
    },
    hold: (box) => {
      canvas.hold(box);
      if (!tagged) boxes.push(box);
      tagged = false;
    },
  };
}

/** 箱が掛かっている物の重さ。0 なら、どれにも掛からない。 */
function costOf(box: Box, things: readonly Box[]): number {
  const own = grown(box, MARGIN, MARGIN);
  return things.reduce((sum, other) => {
    const [width, height] = [Math.min(own.right, other.right) - Math.max(own.left, other.left), Math.min(own.top, other.top) - Math.max(own.bottom, other.bottom)];
    return width <= 0 || height <= 0 ? sum : sum + HIT_COST + width * height;
  }, 0);
}

type Size = { readonly width: number; readonly height: number };
const sizeOf = (box: Box): Size => ({ width: box.right - box.left, height: box.top - box.bottom });
const placedAt = ({ width, height }: Size, left: number, bottom: number): Box => ({ left, right: left + width, bottom, top: bottom + height });

/** 字の行を上から順に積んだ箱。`x` は寄せ (0 が左、1 が右) と、その端の位置。 */
function stack(sizes: readonly Size[], align: 0 | 0.5 | 1, x: number, top: number): readonly Box[] {
  let next = top;
  return sizes.map((size) => {
    const box = placedAt(size, x - size.width * align, next - size.height);
    next = box.bottom - LINE_GAP;
    return box;
  });
}

/** 逃がし先の候補。右・左・上・下の順で、名札と値を並べたまま動かす。 */
function spotsOf(sizes: readonly Size[], body: Box): readonly (readonly Box[])[] {
  const height = sizes.reduce((sum, size) => sum + size.height, LINE_GAP * (sizes.length - 1));
  const [middle, centre] = [(body.top + body.bottom) / 2 + height / 2, (body.left + body.right) / 2];
  const sides = [0, 1, 2].flatMap((far) => [middle, body.top + height / 2, body.bottom + height / 2, body.top + height + GAP, body.bottom - GAP].flatMap((top) => [
    stack(sizes, 0, body.right + GAP * (1 + 2 * far), top), stack(sizes, 1, body.left - GAP * (1 + 2 * far), top),
  ]));
  const ends = [0, 1, 2].flatMap((far) => ([[0.5, centre], [0, body.left], [1, body.right]] as const).flatMap(([align, x]) => [
    stack(sizes, align, x, body.top + GAP * (1 + 2 * far) + height), stack(sizes, align, x, body.bottom - GAP * (1 + 2 * far)),
  ]));
  return [...sides.slice(0, 2), ...ends.slice(0, 6), ...sides.slice(2), ...ends.slice(6)];
}

/** 名札と値が、今の置き場と逃がし先のどれかで占める範囲。掛かる相手は、ここに触れる物だけを見る。 */
function areaOf(now: readonly Box[], body: Box): Box {
  const sizes = now.map(sizeOf);
  const all = [now, ...spotsOf(sizes, body), ...sizes.flatMap((size) => spotsOf([size], body))].flat();
  return grown({
    left: Math.min(...all.map(({ left }) => left)), right: Math.max(...all.map(({ right }) => right)),
    bottom: Math.min(...all.map(({ bottom }) => bottom)), top: Math.max(...all.map(({ top }) => top)),
  }, MARGIN, MARGIN);
}

/** いちばん掛からない置き場。今より良くならなければ null。 */
function bestOf(now: readonly Box[], spots: readonly (readonly Box[])[], things: readonly Box[]): readonly Box[] | null {
  const total = (boxes: readonly Box[]): number => boxes.reduce((sum, box) => sum + costOf(box, things), 0);
  const current = total(now);
  if (current === 0) return null;
  let best: { readonly boxes: readonly Box[]; readonly cost: number } | null = null;
  for (const [index, boxes] of spots.entries()) {
    const cost = total(boxes) + index * ORDER_COST;
    if (cost < (best?.cost ?? current - WORTH)) best = { boxes, cost };
    if (best !== null && best.cost < HIT_COST) break;
  }
  return best?.boxes ?? null;
}

/**
 * 掛かっている名札と値の、動かす量。名札と値は並べたまま動かし、それでも残る字だけを 1 つずつ動かす。
 */
export function captionMoves(captions: readonly Caption[], movable: readonly Movable[], { boxes, slants, owners }: Trace): CaptionMoves {
  const places = captions.map(boxOf);
  const start = [...places];
  const settle = (rows: readonly number[], body: Box, area: Box, near: readonly Box[]): boolean => {
    const others = places.flatMap((box, index) => (rows.includes(index) || !isTouching(grown(box, WORD_GAP, 0), area) ? [] : [grown(box, WORD_GAP, 0)]));
    const now = rows.map((row) => places[row] as Box);
    const found = bestOf(now, spotsOf(now.map(sizeOf), body), [...near, ...others]);
    found?.forEach((box, index) => { places[rows[index] as number] = box; });
    return found !== null;
  };
  const targets = movable.flatMap(({ part, body }) => {
    const rows = captions.flatMap(({ angle }, index) => (owners[index] === part && angle === 0 ? [index] : []));
    if (rows.length === 0) return [];
    const area = areaOf(rows.map((row) => places[row] as Box), body);
    return [{ rows, body, area, near: [...boxes.filter((box) => isTouching(box, area)), ...slants.flatMap((slant) => slicesIn(slant, area))] }];
  });
  for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
    let changed = false;
    for (const { rows, body, area, near } of targets) {
      changed = settle(rows, body, area, near) || changed;
      if (rows.length > 1) for (const row of rows) changed = settle([row], body, area, near) || changed;
    }
    if (!changed) break;
  }
  const moves = new Map<number, CaptionShift>();
  captions.forEach(({ role }, index) => {
    const owner = owners[index] ?? -1;
    const [from, to] = [start[index] as Box, places[index] as Box];
    if (from === to) return;
    moves.set(owner, { ...moves.get(owner), [role]: { x: to.left - from.left, y: to.bottom - from.bottom } });
  });
  return moves;
}
