/**
 * 2 端子部品の字 (`l_=` の名札と `a^=` の値) の置き場。**circuitikz 1.0 の決まりの写し**
 * (`pgfcirclabel.tex` の `\pgf@circ@drawlabels` と `\pgf@circ@drawreglabels`。52 の docs/185)。
 *
 * TeX に描かせていた図と字の置き場を変えないために、決まりをそのまま式にしてある。数は TeX の寸法:
 * 余白は `.75ex` (10pt の字で 3.229pt)、字の箱は `\strut` の高さ (上 8.4pt・下 3.6pt) を持つ。
 *
 * 座標は pt で **y は上向き** (TeX と同じ)。SVG に書くときに裏返すのは呼ぶ側。
 */

export type Vec = { readonly x: number; readonly y: number };

/** `.75ex`。ラベルを記号から離す量で、字の箱の内側の余白はこの半分。 */
export const LABEL_SPACE = 3.229;
const INNER_SEP = LABEL_SPACE / 2;
/** `\strut` の高さと深さ (10pt の字)。字の箱は中身によらずこの高さを持つ。 */
const STRUT_HEIGHT = 8.4;
const STRUT_DEPTH = 3.6;
/** `mid` の高さ (基線から x の高さの半分)。縦に置いた部品の字は、ここを記号の真ん中に合わせる。 */
const MID_RISE = 2.153;

export type LabelSide = 'above' | 'below';

export type PlacedLabel = {
  /** 字の真ん中の x と、基線の y (回す前)。 */
  readonly at: Vec;
  /** 字の箱 (余白と strut を含む)。図の外枠に数える。 */
  readonly box: { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number };
  /** 斜めの部品の字は部品に沿って回す。回す角度 (**時計回り**。SVG の向き) と、その軸。回さない字には無い。 */
  readonly turn?: { readonly angle: number; readonly about: Vec };
};

/** 回して置く字の余白 (TikZ のノードの既定。`.3333em`)。 */
const ROTATED_SEP = 10 / 3;
/** 回して置く字の箱の高さ (目印の `X` の高さ。strut は入らない)。 */
const ROTATED_HEIGHT = 6.833;

/**
 * 斜めの部品 (向きを 90 度で割った余りが 20〜70 度) の字。**部品に沿って回して置く** (`\pgf@circ@drawrotlabels`)。
 * 記号の縁から余白の 1.5 倍 (下に出す字と、左向きの部品の上の字はさらに 1.5 倍) 離し、字の `mid` をそこに合わせる。
 */
function placeRotated(anchorAt: Vec, direction: number, side: LabelSide, width: number): PlacedLabel {
  // 箱は字の幅と目印の `X` の高さに余白を足した物。`mid` (基線から MID_RISE 上) が軸。
  return rotatedBox(anchorAt, direction, side, width / 2 + ROTATED_SEP, ROTATED_HEIGHT + ROTATED_SEP, ROTATED_SEP);
}

/**
 * 回して置く字の箱。`top` `bottom` は基線から箱の上端・下端まで (余白を含む)。返す `at` は回す前の「字の真ん中・基線」。
 * 記号の縁から余白の 1.5 倍 (下に出す字と、左向きの部品の上の字はさらに 1.5 倍) 離した点を `mid` に合わせ、部品に沿って回す。
 */
function rotatedBox(anchorAt: Vec, direction: number, side: LabelSide, halfWidth: number, top: number, bottom: number): PlacedLabel {
  const leftward = direction > 90 && direction < 270;
  const away = 1.5 * LABEL_SPACE * (side === 'below' ? 1.5 : 1) * (leftward && side === 'above' ? 1.5 : 1);
  const out = (direction + (side === 'above' ? 90 : -90)) * DEG;
  const about = { x: anchorAt.x + Math.cos(out) * away, y: anchorAt.y + Math.sin(out) * away };
  // 字が逆さまにならないよう、左向きの部品では 180 度返す。
  const rotation = leftward ? direction - 180 : direction;

  const at = { x: about.x, y: about.y - MID_RISE };
  const corners = [-1, 1].flatMap((sx) => [-bottom - MID_RISE, top - MID_RISE].map((dy) => {
    const dx = sx * halfWidth;
    const cos = Math.cos(rotation * DEG);
    const sin = Math.sin(rotation * DEG);
    return { x: about.x + dx * cos - dy * sin, y: about.y + dx * sin + dy * cos };
  }));
  return {
    at,
    box: {
      left: Math.min(...corners.map((corner) => corner.x)), right: Math.max(...corners.map((corner) => corner.x)),
      bottom: Math.min(...corners.map((corner) => corner.y)), top: Math.max(...corners.map((corner) => corner.y)),
    },
    // 角度は −180〜180 度に収める (同じ向きを 1 つの綴りで書く)。
    turn: { angle: mod(-rotation + 180, 360) - 180, about },
  };
}

const DEG = Math.PI / 180;
const mod = (value: number, by: number): number => ((value % by) + by) % by;

/** 長方形の真ん中から角度 `angle` へ伸ばした線が、縁と交わる点 (TikZ の数の anchor)。 */
function borderPoint(halfWidth: number, halfHeight: number, angle: number): Vec {
  const dx = Math.cos(angle * DEG);
  const dy = Math.sin(angle * DEG);
  const scale = Math.min(
    Math.abs(dx) < 1e-9 ? Infinity : halfWidth / Math.abs(dx),
    Math.abs(dy) < 1e-9 ? Infinity : halfHeight / Math.abs(dy),
  );
  return { x: dx * scale, y: dy * scale };
}

/**
 * 字の置き場を決める。
 *
 * - `centre` 記号の真ん中、`direction` は from → to の向き (度。0 が右、反時計回り、0〜360)
 * - `reach` 記号の真ん中から、字を掛ける縁までの距離 (記号の高さの半分 × 1.1。circuitikz の north / south)
 * - `side` 進む向きの左が `above` (`^`)、右が `below` (`_`)
 * - `width` 字の幅 (pt)
 */
export function placeLabel(centre: Vec, direction: number, reach: number, side: LabelSide, width: number): PlacedLabel {
  const position = side === 'above' ? 90 : -90;
  // 字を掛ける点 (記号の縁)。記号は向きごと回っている。
  const out = (direction + position) * DEG;
  const anchorAt: Vec = { x: centre.x + Math.cos(out) * reach, y: centre.y + Math.sin(out) * reach };

  // 斜めの部品の字は回して置く (circuitikz の `label/align = smart`)。
  if (isSlanted(direction)) return placeRotated(anchorAt, direction, side, width);

  return placeBox(anchorAt, direction, side, width / 2 + INNER_SEP, STRUT_HEIGHT + INNER_SEP, STRUT_DEPTH + INNER_SEP);
}

/** 斜めの部品か (字を部品に沿って回して置く)。 */
export const isSlanted = (direction: number): boolean => {
  const slant = Math.round(mod(direction, 90));
  return slant > 20 && slant < 70;
};

/**
 * 2 行の名札 (`l2_=名札 and 印`。circuitikz の `l2base`)。中身は 2 行の左寄せの tabular (列の余白 2 pt) で、
 * 数式の軸 (基線から 2.5 pt 上) を真ん中に、上下へ行の strut 1 つぶん (8.4 + 3.6 pt) ずつ伸びる。
 * 置き場の決め方は 1 行の名札と同じ (斜めの部品は部品に沿って回し、`turn` を返す)。
 * 返すのは行ごとの「字の真ん中の x と基線の y」と、箱。
 */
const TABCOLSEP = 2;
const MATH_AXIS = 2.5;
const ROW = STRUT_HEIGHT + STRUT_DEPTH;
export function placeStackedLabel(
  centre: Vec, direction: number, reach: number, side: LabelSide, widths: readonly [number, number],
): { readonly rows: readonly [Vec, Vec]; readonly box: PlacedLabel['box']; readonly turn?: PlacedLabel['turn'] } {
  const position = side === 'above' ? 90 : -90;
  const out = (direction + position) * DEG;
  const anchorAt: Vec = { x: centre.x + Math.cos(out) * reach, y: centre.y + Math.sin(out) * reach };
  const inner = Math.max(...widths) + 2 * TABCOLSEP;
  // 斜めの部品は 1 行の名札と同じく回して置く (`\pgf@circ@drawrotlabels`)。余白は TikZ の既定 (`.3333em`)。
  const placed = isSlanted(direction)
    ? rotatedBox(anchorAt, direction, side, inner / 2 + ROTATED_SEP, MATH_AXIS + ROW + ROTATED_SEP, ROW - MATH_AXIS + ROTATED_SEP)
    : placeBox(anchorAt, direction, side, inner / 2 + INNER_SEP, MATH_AXIS + ROW + INNER_SEP, ROW - MATH_AXIS + INNER_SEP);
  const firstBaseline = placed.at.y + MATH_AXIS + ROW - STRUT_HEIGHT;
  const left = placed.at.x - inner / 2 + TABCOLSEP;
  return {
    rows: [
      { x: left + widths[0] / 2, y: firstBaseline },
      { x: left + widths[1] / 2, y: firstBaseline - ROW },
    ],
    box: placed.box,
    ...(placed.turn === undefined ? {} : { turn: placed.turn }),
  };
}

/** 回さずに置く字の箱。`top` `bottom` は基線から箱の上端・下端まで (余白を含む)。 */
function placeBox(hook: Vec, direction: number, side: LabelSide, halfWidth: number, top: number, bottom: number): PlacedLabel {
  let anchorAt = hook;
  const position = side === 'above' ? 90 : -90;
  const labanc = mod(Math.round(direction - 90) + (position < 0 ? 180 : 0), 360);
  const turned = mod(labanc + 90, 180);
  const lean = turned > 135 ? turned - 180 : turned;
  // 箱の中の「字の真ん中・基線」から見た、掛ける点 (anchor) の位置。
  let anchor: Vec;

  if (lean > 84 && lean < 96) {
    // 縦に置いた部品。字は横に出し、高さは `mid` で合わせる。
    const east = Math.round(direction) > 180 ? side === 'below' : side === 'above';
    anchor = { x: east ? halfWidth : -halfWidth, y: MID_RISE };
  } else if (lean > -6 && lean < 6) {
    // 横に置いた部品。上に出す字は基線で、下に出す字は箱の上端で掛ける。
    const lifted = side === 'below' ? labanc > 90 : labanc < 90 || labanc > 180;
    if (lifted) {
      anchorAt = { x: anchorAt.x + Math.cos(-labanc * DEG) * LABEL_SPACE, y: anchorAt.y + Math.sin(-labanc * DEG) * LABEL_SPACE };
      anchor = { x: 0, y: 0 };
    } else {
      anchor = { x: 0, y: top };
    }
  } else {
    // 斜め。箱の縁の、角度 labanc の点で掛ける (箱の真ん中は基線より (上 − 下) / 2 だけ上)。
    const middle = (top - bottom) / 2;
    const border = borderPoint(halfWidth, (top + bottom) / 2, labanc);
    anchor = { x: border.x, y: middle + border.y };
  }

  const at = { x: anchorAt.x - anchor.x, y: anchorAt.y - anchor.y };
  return {
    at,
    box: { left: at.x - halfWidth, right: at.x + halfWidth, bottom: at.y - bottom, top: at.y + top },
  };
}
