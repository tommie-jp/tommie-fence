/**
 * 折れ線を、形を保ったまま少ない点にする。両端から始めて、**今の折れ線からいちばん離れた点**を 1 つずつ足す。
 * 縁の立った波は縁の両側の点が、なめらかな波は曲がりの強い所の点が残る。返すのは残す点の番号。
 *
 * `x` は図の上での横の位置 (対数の軸なら対数にしてから渡す)。`keep` は、離れていなくても必ず残す点 (印を付ける所の両隣)。
 */
type Gap = { readonly from: number; readonly to: number; readonly at: number; readonly error: number };

/** 縦の幅に対してこれだけしか離れていなければ、足しても見た目は変わらない。 */
const INVISIBLE = 0.001;

function widest(x: ArrayLike<number>, y: ArrayLike<number>, from: number, to: number): Gap {
  const [x0, y0] = [x[from] as number, y[from] as number];
  const slope = x[to] === x0 ? 0 : ((y[to] as number) - y0) / ((x[to] as number) - x0);
  let [at, error] = [from, 0];
  for (let index = from + 1; index < to; index += 1) {
    const off = Math.abs((y[index] as number) - y0 - slope * ((x[index] as number) - x0));
    if (off > error) [at, error] = [index, off];
  }
  return { from, to, at, error };
}

export function simplify(x: ArrayLike<number>, y: ArrayLike<number>, limit: number, keep: readonly number[] = []): readonly number[] {
  const last = y.length - 1;
  if (last < 2) return Array.from({ length: y.length }, (_, index) => index);
  let [low, high] = [Infinity, -Infinity];
  for (let index = 0; index <= last; index += 1) {
    low = Math.min(low, y[index] as number);
    high = Math.max(high, y[index] as number);
  }
  const enough = (high - low) * INVISIBLE;
  const kept = [...new Set([0, ...keep, last])].sort((a, b) => a - b);
  let gaps: readonly Gap[] = kept.slice(1).map((to, index) => widest(x, y, kept[index] as number, to));
  while (kept.length < limit) {
    const worst = gaps.reduce((best, gap) => (gap.error > best.error ? gap : best));
    if (worst.error <= enough) break;
    kept.push(worst.at);
    gaps = [...gaps.filter((gap) => gap !== worst), widest(x, y, worst.from, worst.at), widest(x, y, worst.at, worst.to)];
  }
  return kept.sort((a, b) => a - b);
}
