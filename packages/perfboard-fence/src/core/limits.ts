/**
 * 入力の大きさの上限。図は他人の書いたノートから渡ってくることがあり、
 * 描画は同期処理なので、上限が無いと 1 枚のフェンスで拡張ホストを止められる。
 *
 * **Phase 0 に要るものだけ**を置いている。部品・配線の上限は
 * それを読むようになった Phase で足す (先回りしない)。
 */
export const LIMITS = {
  /** 報告に添える行の中身の長さ。長い行を丸ごと載せると帯が読めなくなる。 */
  snippetLength: 120,
  /** 識別子の長さ。報告に載せる綴りの切り詰めにも使う。 */
  idLength: 32,
  /**
   * 基板の大きさの上限。実在する一番大きい基板 (秋月 A タイプ 155×114mm) でも
   * 55 × 40 穴 (外形図に 2200 穴と書いてある) なので十分な余裕がある。
   * 上限が無いと、フェンス 1 つで巨大な SVG を作らせられる。
   */
  cols: 120,
  rows: 120,
  /** 基板に載せられる部品の数。実在の基板を大きく超えているが、必ず頭を打たせる。 */
  parts: 200,
  /** 図に出る値・ラベルの長さ。 */
  labelLength: 60,
  /** 引ける配線の本数。全穴独立なので、ブレッドボードより線は多くなる。 */
  wires: 500,
  /** `points:` に置ける名前の数。 */
  points: 100,
  /** `unused:` に並べられるピンの数。 */
  unused: 200,
  /** `shorted:` に並べられる部品の数。 */
  shorted: 50,
  /** 図の題の長さ。 */
  titleLength: 60,
  /** `view:` に並べる物の数。これより多いなら図を分けたほうが読める。 */
  viewTargets: 12,
  /** 基板の外の機器 1 つが持てるピンの数と、ピンの名前の長さ。 */
  devicePins: 64,
  pinNameLength: 24,
  /** 注釈の数と、1 つの字数。 */
  notes: 200,
  noteLength: 120,
  /** 注釈の字の行の数 (`\n` で改行した字)。 */
  noteLines: 8,
  /**
   * `- source` が図に書き出すフェンスの行数。**切ったことは図に書く**ので
   * 黙って消えない (`fence-kit` の `keptSourceLines`)。
   *
   * **1000 行まで通す** (実測 2026-09-04)。項目ごとの上限を全部使い切ると
   * フェンスは 1000 行を超えるので、80 行では自分の図の書き出しさえ切れていた。
   * 709 行のフェンスで 0.06 秒・530KB・高さ 8232 と測れたので、重さは問題にならない。
   */
  sourceLines: 1000,
  /**
   * 書き出す 1 行の長さ。**行数だけ止めても足りない** — 4,000 字の 1 行で
   * 画布が 2 万 px に伸びる (`cols` / `rows` に上限を置いたのと同じ穴)。
   */
  sourceLineLength: 160,
} as const;

/** 選べるテーマ。**既定は light**。 */
export const THEME_NAMES = ['light', 'dark', 'mono'] as const;

/** 英字の大小。**既定は upper** (基板のシルクが大文字なので、そちらに合わせる)。 */
export const LABEL_CASES = ['upper', 'lower'] as const;

/**
 * 穴の名前を出す辺。**既定は左と上だけ** — 4 辺に出すと、小さい基板では
 * 名前のほうが基板より目立つ。大きい基板で端から数え直したいときに増やす。
 */
export const LABEL_SIDES = ['left', 'right', 'top', 'bottom'] as const;

/** `style:` に書ける大きさの範囲。図として成立する幅に収める。 */
export const STYLE_RANGES = {
  // 上限は、フェンス 1 つで巨大なラスタ画像を作らせないための頭打ちでもある。
  width: { min: 120, max: 4000 },
} as const;

/** 配線から `R1` の形で参照できる名前か。参照できない名前は書き間違いとして弾く。 */
export const isReferenceable = (name: string): boolean =>
  /^[\w-]+$/.test(name) && name.length > 0 && name.length <= LIMITS.idLength;

/** ピンの名前は空白を含まない短い名前 (`V+` `1-` `GND` など)。 */
export const isPinName = (name: string): boolean =>
  name.length > 0 && name.length <= LIMITS.pinNameLength && !/\s/.test(name);

/** 図に載る文字の長さを切る。サロゲートペアを割らないようコードポイントで数える。 */
export function clampText(text: string, max: number): string {
  const characters = [...text];
  return characters.length > max ? `${characters.slice(0, max).join('')}…` : text;
}
