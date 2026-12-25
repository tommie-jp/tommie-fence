import type { Box, Canvas, Caption, CaptionRole } from './canvas.ts';
import type { Vec } from './metrics.ts';

/**
 * KiCad の記号の名札と値、端子の名前が、ほかの部品・線・字に掛かるときの逃がし先を決める。
 *
 * ふだんの置き場 (胴の左上と左下) で掛かっていなければ動かさない — 動かすのは、1 度描いて掛かった物だけ。
 * 決めた分だけずらして、図を描き直す (drawCircuit.ts)。座標は pt で y は上向き。
 */
/** 字の真ん中をずらす量。`isUpright` なら、そこで縦に回す (下から上へ読む)。`scale` は字の大きさの倍率 (無ければ 1)。 */
export type CaptionMove = Vec & { readonly isUpright?: boolean; readonly scale?: number };
export type CaptionShift = Readonly<Partial<Record<CaptionRole, CaptionMove>>>;
/** 部品の番号 (描く順) → 名札と値をずらす量。同じ ID の端子が何個もあるので、ID では引かない。 */
export type CaptionMoves = ReadonlyMap<number, CaptionShift>;

/**
 * 動かせる部品の番号と、その胴の箱。`isMark` は線に添えた印 (端子と電源の印) — 名前が隣の印や線の物に見える所へは逃がさない。
 * `hug` は、線に沿わせて置ける名前 (端子) の、線の通る点。
 */
export type Movable = { readonly part: number; readonly body: Box; readonly isMark?: boolean; readonly hug?: Vec };
/** 斜めの線。`pad` は太さの半分。 */
type Slant = { readonly from: readonly [number, number]; readonly to: readonly [number, number]; readonly pad: number };
/** 1 度描いて控えた物: 名札と値のほかの箱、そのうち注釈の物、斜めの線と、`captions` の並びごとの部品の番号。 */
export type Trace = { readonly boxes: Box[]; readonly notes: Box[]; readonly slants: Slant[]; readonly owners: number[] };
export const newTrace = (): Trace => ({ boxes: [], notes: [], slants: [], owners: [] });

/** 胴と字の間、字の行の間、線のまわりに空ける幅 (pt)。 */
const GAP = 3;
const LINE_GAP = 1.5;
const MARGIN = 0.6;
/** ふつうの大きさではどこにも置けない端子の名前の大きさ。KiCad の字と番地の間隔の比 (フェンスの字は、その約 1.2 倍) にそろえる。 */
const SMALL = 0.8;
/** 0.8 倍でも空きの無い名前の大きさ。部品の値の字とほぼ同じで、これより小さくはしない。 */
const SMALLEST = 0.65;
/** 線に沿わせて置く字と、線の真ん中の間。線の太さの半分と `MARGIN` より広い。 */
const HUG_GAP = 1.2;
/** 線に沿わせて置く字を、端子の丸の縁から線の先へ離す量。 */
const HUG_STEPS = [1, 6, 12, 20, 30, 42] as const;
/** 同じ行に並ぶ字との間。これより狭いと 1 語につながって読める。 */
const WORD_GAP = 4;
/** 斜めの線を箱に分ける長さ (pt)。 */
const SLICE = 3;
/** 1 つ掛かることの重さ (pt² の面積に足す)。浅く 2 つに掛かるより、深く 1 つに掛かるほうがまし。 */
const HIT_COST = 50;
/** 後ろの置き場ほど選びにくくする重さ。掛かり方が同じなら、先に書いた置き場になる。 */
const ORDER_COST = 0.1;
/** 名前が隣の印や線の物に見えることの重さ。1 本の線に掛かるより悪い (つなぐ相手を読み違える)。 */
const ASTRAY_COST = 4 * HIT_COST;
/** 隣の印のほうがこれだけ近ければ、隣の物に見える (pt)。線の下の名前と電源の印の名前は、同じくらいでも (これだけ遠くても) 隣の物に見える。 */
const NEARER = 2;
/** 部品どうしは胴が付くほど並ぶので、隣のほうがはっきり近いときだけ、隣の物に見える。 */
const PART_SLACK = 0.5;
/** これより小さい得では動かさない (丸めの揺れで動かないように)。 */
const WORTH = 1;
/**
 * 見直す回ごとの、端子の名前の置き方の手 (`hugSpots` の `level`)。動かした字どうしの取り合いを先に 2 度見直し、
 * それでも掛かる字だけを、縦に回し (1)、小さくする (2)。
 */
const SWEEP_LEVELS = [0, 0, 1, 2, 2, 3, 4, 5, 5] as const;
/**
 * この手からは、胴 (端子なら自分の線) のまわりを細かく探す (`tightSpots`)。3 はそのままの大きさ、4 は `SMALL`、5 は `SMALLEST` まで。
 * 値の字はもともと小さいので、`SMALL` で止める。
 */
const TIGHT_LEVEL = 3;
/** 細かく探すときの刻みと、胴から離してよい距離 (pt)。遠すぎる字は、どの部品の物か分からない。 */
const TIGHT_STEP = 2;
const TIGHT_REACH = 24;
/** 端子の名前を、線に沿って離してよい距離 (pt)。 */
const TIGHT_HUG_REACH = 60;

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

/** どれにも掛からないか。`costOf` が 0 かと同じで、1 つ掛かれば残りは見ない。 */
const isClear = (box: Box, things: readonly Box[]): boolean => { const own = grown(box, MARGIN, MARGIN); return !things.some((thing) => isTouching(own, thing)); };

/** 2 つの箱の、いちばん近い点の組。 */
function nearest(a: Box, b: Box): readonly [Vec, Vec] {
  const along = (aLow: number, aHigh: number, bLow: number, bHigh: number): readonly [number, number] => {
    if (aHigh < bLow) return [aHigh, bLow];
    if (bHigh < aLow) return [aLow, bHigh];
    const middle = (Math.max(aLow, bLow) + Math.min(aHigh, bHigh)) / 2;
    return [middle, middle];
  };
  const [x, y] = [along(a.left, a.right, b.left, b.right), along(a.bottom, a.top, b.bottom, b.top)];
  return [{ x: x[0], y: y[0] }, { x: x[1], y: y[1] }];
}
const distance = (a: Box, b: Box): number => { const [from, to] = nearest(a, b); return Math.hypot(to.x - from.x, to.y - from.y); };

/** 印の名前が、隣の印 (`rivals`) か、間を横切る線の物に見えるか。自分に触れている線は数えない。 */
function isAstray(box: Box, { body, hug, isMark }: Movable, rivals: readonly Box[], things: readonly Box[]): boolean {
  const own = distance(box, body);
  // 横の線の名前は、線の上に添えて読む。上に添えてあれば、下の行の印には見えない。
  const isAbove = hug !== undefined && (box.bottom + box.top) / 2 > hug.y;
  if (rivals.some((rival) => distance(box, rival) < own + (isAbove ? -NEARER : isMark === true ? NEARER : -PART_SLACK))) return true;
  const [from, to] = nearest(body, box);
  const path: Box = { left: Math.min(from.x, to.x), right: Math.max(from.x, to.x), bottom: Math.min(from.y, to.y), top: Math.max(from.y, to.y) };
  return things.some((thing) => isTouching(grown(path, MARGIN, MARGIN), thing) && !isTouching(grown(body, MARGIN, MARGIN), thing) && !isTouching(box, thing));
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

/** 字の置き場。`isUpright` は縦に回して、`scale` は大きさを変えて置くとき。 */
type Spot = { readonly boxes: readonly Box[]; readonly isUpright?: boolean; readonly scale?: number };

/**
 * 端子の名前を、線に沿わせて置く場所 (KiCad の名札と同じ置き方)。横の線のすぐ上か下、縦の線のすぐ横に回して、の順。
 * 線の並ぶ間が狭くて、離した置き場 (`spotsOf`) が隣の線に届くときに使う。
 */
function hugSpots({ width, height }: Size, body: Box, { x, y }: Vec, level: number): readonly Spot[] {
  const flat = HUG_STEPS.flatMap((step) => [y + HUG_GAP, y - HUG_GAP - height].flatMap((bottom) => [
    { boxes: [placedAt({ width, height }, body.left - step - width, bottom)] }, { boxes: [placedAt({ width, height }, body.right + step, bottom)] },
  ]));
  if (level === 0) return flat;
  const stood = { width: height, height: width };
  const upright = HUG_STEPS.flatMap((step) => [x - HUG_GAP - height, x + HUG_GAP].flatMap((left) => [
    { boxes: [placedAt(stood, left, body.top + step)], isUpright: true }, { boxes: [placedAt(stood, left, body.bottom - step - width)], isUpright: true },
  ]));
  if (level === 1) return [...flat, ...upright];
  const small = hugSpots({ width: width * SMALL, height: height * SMALL }, body, { x, y }, 1).map((spot) => ({ ...spot, scale: SMALL }));
  return [...flat, ...upright, ...small];
}

const steps = (from: number, to: number, by: number): readonly number[] => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, index) => from + index * by);

/** 線に沿わせる置き場 (`hugSpots`) を、細かい刻みで。線から遠い所ほど後ろ。 */
function tightHugs({ width, height }: Size, body: Box, { x, y }: Vec): readonly Spot[] {
  return steps(HUG_STEPS[0], TIGHT_HUG_REACH, TIGHT_STEP).flatMap((step): readonly Spot[] => [
    ...[y + HUG_GAP, y - HUG_GAP - height].flatMap((bottom) => [body.left - step - width, body.right + step].map((left) => ({ boxes: [placedAt({ width, height }, left, bottom)] }))),
    ...[x - HUG_GAP - height, x + HUG_GAP].flatMap((left) => [body.top + step, body.bottom - step - width]
      .map((bottom) => ({ boxes: [placedAt({ width: height, height: width }, left, bottom)], isUpright: true }))),
  ]);
}

/** 胴のまわりの置き場を、細かい刻みで。横のまま・縦に回しての順に、胴に近い所から。 */
function tightRing(size: Size, body: Box): readonly Spot[] {
  const ring = ({ width, height }: Size): readonly Box[] => {
    const [xs, ys] = [steps(body.left - TIGHT_REACH - width, body.right + TIGHT_REACH, TIGHT_STEP), steps(body.bottom - TIGHT_REACH - height, body.top + TIGHT_REACH, TIGHT_STEP)];
    return xs.flatMap((left) => ys.map((bottom) => placedAt({ width, height }, left, bottom)))
      .map((box) => ({ box, far: distance(box, body) }))
      .filter(({ box, far }) => far <= TIGHT_REACH && !isTouching(box, body))
      .sort((a, b) => a.far - b.far).map(({ box }) => box);
  };
  return [...ring(size).map((box) => ({ boxes: [box] })), ...ring({ width: size.height, height: size.width }).map((box) => ({ boxes: [box], isUpright: true }))];
}

/** 詰まった所の 1 つの字の置き場。大きい字から順に。 */
function tightSpots({ width, height }: Size, { body, hug }: Movable, level: number, role: CaptionRole): readonly Spot[] {
  const scales = [1, SMALL, ...(role === 'name' ? [SMALLEST] : [])].slice(0, level - TIGHT_LEVEL + 1);
  return scales.flatMap((scale) => {
    const size = { width: width * scale, height: height * scale };
    const spots = hug === undefined ? tightRing(size, body) : tightHugs(size, body, hug);
    return scale === 1 ? spots : spots.map((spot) => ({ ...spot, scale }));
  });
}

/** `tightSpots` のどれかに触れる範囲。 */
function tightArea({ width, height }: Size, { body, hug }: Movable): Box {
  const reach = (hug === undefined ? TIGHT_REACH : TIGHT_HUG_REACH) + TIGHT_STEP + Math.max(width, height);
  return grown(body, reach, reach);
}

/** 名札と値が、今の置き場と逃がし先のどれかで占める範囲。掛かる相手は、ここに触れる物だけを見る。 */
function areaOf(now: readonly Box[], body: Box, hug: Vec | undefined): Box {
  const sizes = now.map(sizeOf);
  const hugs = hug === undefined ? [] : sizes.flatMap((size) => hugSpots(size, body, hug, 1).map(({ boxes }) => boxes));
  const all = [now, ...spotsOf(sizes, body), ...sizes.flatMap((size) => spotsOf([size], body)), ...hugs].flat();
  return grown({
    left: Math.min(...all.map(({ left }) => left)), right: Math.max(...all.map(({ right }) => right)),
    bottom: Math.min(...all.map(({ bottom }) => bottom)), top: Math.max(...all.map(({ top }) => top)),
  }, MARGIN, MARGIN);
}

/** いちばん掛からない置き場。今より良くならなければ null。 */
function bestOf(now: readonly Box[], spots: readonly Spot[], things: readonly Box[], strays: (box: Box) => boolean): Spot | null {
  const total = (boxes: readonly Box[]): number => boxes.reduce((sum, box) => sum + costOf(box, things), 0);
  const current = total(now);
  if (current === 0) return null;
  // 今の置き場も同じ物差しで見る。
  const astray = (boxes: readonly Box[]): number => (boxes.some(strays) ? ASTRAY_COST : 0);
  const limit = current + astray(now) - WORTH;
  let best: { readonly spot: Spot; readonly cost: number } | null = null;
  for (const [index, spot] of spots.entries()) {
    const hit = total(spot.boxes) + index * ORDER_COST;
    if (hit >= (best?.cost ?? limit)) continue;
    const cost = hit + astray(spot.boxes);
    if (cost < (best?.cost ?? limit)) best = { spot, cost };
    if (best !== null && best.cost < HIT_COST) break;
  }
  return best?.spot ?? null;
}

/**
 * 掛かっている名札と値の、動かす量。名札と値は並べたまま動かし、それでも残る字だけを 1 つずつ動かす。
 */
export function captionMoves(captions: readonly Caption[], movable: readonly Movable[], { boxes, notes, slants, owners }: Trace): CaptionMoves {
  const places = captions.map(boxOf);
  const start = [...places];
  const looks = new Map<number, Pick<CaptionMove, 'isUpright' | 'scale'>>();
  const marks = movable.filter((one) => one.isMark === true);
  const settle = (rows: readonly number[], one: Movable, area: Box, near: readonly Box[], level: number): boolean => {
    const { body, hug, isMark, part } = one;
    const others = places.flatMap((box, index) => {
      if (rows.includes(index)) return [];
      // 語の間を空けるのは、字の並ぶ向きだけ。
      const spaced = looks.get(index)?.isUpright === true ? grown(box, 0, WORD_GAP) : grown(box, WORD_GAP, 0);
      return isTouching(spaced, area) ? [spaced] : [];
    });
    const now = rows.map((row) => places[row] as Box);
    const around = [...near, ...others];
    // 電源の印の名前は、矢の先がいちばん読みやすい。注釈に触れただけでは動かさない (注釈の箱は行の余白を含み、字より大きい)。
    if (isMark === true && hug === undefined && !now.some((box) => around.some((thing) => !notes.includes(thing) && isTouching(grown(box, MARGIN, MARGIN), thing)))) return false;
    // 大きさは、回す前の字で決める。
    const sizes = rows.map((row) => sizeOf(start[row] as Box));
    const [only] = sizes;
    const isTight = level >= TIGHT_LEVEL;
    const hugs = hug === undefined || only === undefined || sizes.length > 1 ? [] : hugSpots(only, body, hug, level);
    const checksRivals = isMark === true || isTight;
    const rivals = checksRivals ? (isMark === true ? marks : movable).flatMap((mark) => (mark.part === part || !isTouching(mark.body, area) ? [] : [mark.body])) : [];
    const strays = (box: Box): boolean => checksRivals && isAstray(box, one, rivals, near);
    // 細かく探すときは、どこにも掛からず、隣の物にも見えない置き場だけを選ぶ (縦に回したり縮めたりしたうえに、まだ掛かるのでは読みにくいだけ)。
    const found = isTight && only !== undefined
      ? tightSpots(only, one, level, captions[rows[0] ?? 0]?.role ?? 'name').find(({ boxes: [box] }) => box !== undefined && isClear(box, around) && !strays(box)) ?? null
      : bestOf(now, [...spotsOf(sizes, body).map((boxes) => ({ boxes })), ...hugs], around, strays);
    if (found === null) return false;
    rows.forEach((row, index) => {
      places[row] = found.boxes[index] as Box;
      looks.set(row, { ...(found.isUpright === true ? { isUpright: true } : {}), ...(found.scale === undefined ? {} : { scale: found.scale }) });
    });
    return true;
  };
  const targets = movable.flatMap((one) => {
    const { part, body, hug } = one;
    const rows = captions.flatMap(({ angle }, index) => (owners[index] === part && angle === 0 ? [index] : []));
    if (rows.length === 0) return [];
    const area = areaOf(rows.map((row) => places[row] as Box), body, hug);
    return [{ rows, one, area, near: [...boxes.filter((box) => isTouching(box, area)), ...slants.flatMap((slant) => slicesIn(slant, area))] }];
  });
  const nearIn = (area: Box): readonly Box[] => [...boxes.filter((box) => isTouching(box, area)), ...slants.flatMap((slant) => slicesIn(slant, area))];
  for (const level of SWEEP_LEVELS) {
    for (const { rows, one, area, near } of targets) {
      if (level >= TIGHT_LEVEL) {
        for (const row of rows) {
          // まだ掛かっている字だけ、広く見る。
          const now = places[row] as Box;
          if (isClear(now, near) && isClear(now, places.filter((_, index) => index !== row))) continue;
          const wide = tightArea(sizeOf(start[row] as Box), one);
          settle([row], one, wide, nearIn(wide), level);
        }
        continue;
      }
      settle(rows, one, area, near, level);
      if (rows.length > 1) for (const row of rows) settle([row], one, area, near, level);
    }
  }
  const moves = new Map<number, CaptionShift>();
  captions.forEach(({ role }, index) => {
    const owner = owners[index] ?? -1;
    const [from, to] = [start[index] as Box, places[index] as Box];
    if (from === to) return;
    moves.set(owner, { ...moves.get(owner), [role]: {
      x: (to.left + to.right - from.left - from.right) / 2, y: (to.bottom + to.top - from.bottom - from.top) / 2, ...looks.get(index),
    } });
  });
  return moves;
}
