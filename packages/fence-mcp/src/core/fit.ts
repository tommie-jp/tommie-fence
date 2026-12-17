/**
 * PNG に焼く倍率を、Claude が縮めずに読める大きさに収める。**純関数** (焼くのは `host/png.ts`)。
 *
 * Claude は画像を 28 px 四方の升で読み、1 升が 1 トークンになる (`⌈幅/28⌉ × ⌈高さ/28⌉`)。長い辺と
 * トークンの数のどちらかが上限を越えると、API が縮めてから読む。縮められると線がにじむので、
 * 初めから収まる倍率で焼く。
 */

/** Claude が画像を読む升の 1 辺 (px)。 */
export const PATCH = 28;

export type FitOptions = {
  /** 頼まれた倍率 (SVG の 1px を何 px にするか)。 */
  readonly scale: number;
  /** 長い辺の上限 (px)。 */
  readonly maxSide: number;
  /** 1 枚のトークンの上限。省けば見ない。 */
  readonly maxTokens?: number;
};

/** その大きさの画像のトークンの数。 */
export const tokensOf = (width: number, height: number): number => Math.ceil(width / PATCH) * Math.ceil(height / PATCH);

/** 倍率を少しずつ下げるときの刻み。升の端数で越えた分を落とすだけなので、数回で止まる。 */
const STEP = 0.995;

/** `width`×`height` の SVG を焼く倍率。上限に収まるなら、頼まれた倍率のまま。 */
export function fitScale(width: number, height: number, { scale, maxSide, maxTokens }: FitOptions): number {
  const longest = Math.max(width, height);
  if (!(longest > 0)) return scale;
  let fitted = Math.min(scale, maxSide / longest);
  if (maxTokens === undefined || !(Math.min(width, height) > 0)) return fitted;
  // 焼いた大きさは端数が切り上がることがあるので、切り上げた大きさで数える。
  const tokens = (factor: number): number => tokensOf(Math.ceil(width * factor), Math.ceil(height * factor));
  if (tokens(fitted) <= maxTokens) return fitted;
  // 面積から見当を付け、升の端数で越えた分を刻んで落とす。
  fitted = Math.min(fitted, Math.sqrt((maxTokens * PATCH * PATCH) / (width * height)));
  while (tokens(fitted) > maxTokens && fitted > 0.01) fitted *= STEP;
  return fitted;
}
