import { layerMarker } from 'fence-kit';
import type { FigureLayer } from 'fence-kit';
import type { NoteAlign } from '../notes.ts';
import { svgTextAnchorOf } from '../notes.ts';
import { CAP_HEIGHT as CAP } from './metrics.ts';

/**
 * 図を積む土台。**座標は pt で y は上向き** (TeX の図と同じ向き)。SVG に書くときにここで裏返す。
 *
 * 外枠は TikZ と同じ数え方にする — 線は通る点から太さの半分だけ外まで (実測)、字と記号は呼ぶ側が渡す箱。
 * TeX に描かせていた図と外枠が同じになれば、題と刻印の置き場も同じになる。
 */

export type Box = { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number };

const round = (value: number): string => String(Math.round(value * 1000) / 1000);

/** 図に出る字のフォント。読み手の環境のゴシック (TeX のフォントには字形が無い字も出す)。 */
export const TEXT_FAMILY = "'Noto Sans CJK JP','Noto Sans JP','Hiragino Sans','Yu Gothic',sans-serif";
/** 元のフェンスの書き出しは等幅で組む。 */
export const MONO_FAMILY = "'Noto Sans Mono CJK JP',ui-monospace,'SFMono-Regular',Consolas,'Liberation Mono',monospace";

/**
 * エンジン (TeX → SVG) の図は、外枠が右下へ 0.27pt ずれている (1 インチを 72.27pt と 72pt で数える差。実測)。
 * 大きさは外枠のまま。同じだけずらして、図の中の物の置き場を揃える。
 */
const ENGINE_SHIFT = 0.27;
/** SVG の外寸 (px) は pt の 4/3 倍。エンジンと同じ。 */
const PX_PER_PT = 4 / 3;

export type TextLook = {
  readonly size: number;
  readonly color: string;
  readonly align?: NoteAlign;
  readonly bold?: boolean;
  readonly mono?: boolean;
  /** 時計回りの角度。字の置き場 (x, 基線) を軸に回す (`about` があればそこを軸に)。 */
  readonly rotate?: number;
  readonly about?: { readonly x: number; readonly y: number };
  /** 回した字を、字の高さの半分だけずらす (IC の上下の辺のピンの名前)。 */
  readonly centred?: boolean;
  /**
   * 部品の名札か値のとき、その役と字の幅 (pt)。`owner` で部品を言ってあれば、字の帯を `captions` に控える
   * (fence-check が名札どうしの衝突を見る。図には出ない)。
   */
  readonly tag?: { readonly role: CaptionRole; readonly width: number };
};

export type CaptionRole = 'name' | 'value';

/**
 * 部品の名札か値の、字の帯。**SVG の向き (pt で y は下向き)** の、真ん中・大きさ・傾き (ラジアン。時計回り)。
 * 余白は含めない — 高さは基線の下 `DESCENT` から大文字の高さまで。
 */
export type Caption = {
  readonly owner: string;
  readonly role: CaptionRole;
  readonly cx: number;
  readonly cy: number;
  readonly width: number;
  readonly height: number;
  readonly angle: number;
};

/** 字の帯の、基線から下の分 (字の大きさ 1 に対する比)。添字 (`R1` の 1) の下がりと同じ。 */
const DESCENT = 0.262;

/** 帯の高さと、基線から帯の真ん中までの上がり (字の大きさとの比)。 */
export const CAPTION_HEIGHT = CAP + DESCENT;
export const CAPTION_RISE = (CAP - DESCENT) / 2;

/** 字の帯を、置き場と回し方から出す。 */
function captionOf(owner: string, x: number, baseline: number, look: TextLook & { readonly tag: NonNullable<TextLook['tag']> }): Caption {
  const { role, width } = look.tag;
  const align = look.align ?? 'left';
  const middle = align === 'center' ? x : align === 'right' ? x - width / 2 : x + width / 2;
  const height = CAPTION_HEIGHT * look.size;
  // 回す前の真ん中 (SVG の向き)。
  const flat = { x: middle, y: -(baseline + CAPTION_RISE * look.size) };
  const degrees = look.rotate ?? 0;
  if (degrees === 0) return { owner, role, cx: flat.x, cy: flat.y, width, height, angle: 0 };
  const about = look.about === undefined ? { x, y: -baseline } : { x: look.about.x, y: -look.about.y };
  const angle = (degrees * Math.PI) / 180;
  const [dx, dy] = [flat.x - about.x, flat.y - about.y];
  return {
    owner, role, width, height, angle,
    cx: about.x + dx * Math.cos(angle) - dy * Math.sin(angle),
    cy: about.y + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
}

export type Canvas = {
  /** 外枠を広げる。 */
  readonly hold: (box: Box) => void;
  /** 折れ線。`points` は通る点。外枠にも数える。 */
  readonly line: (points: readonly (readonly [number, number])[], width: number, look?: { readonly join?: 'bevel'; readonly color?: string; readonly dash?: boolean }) => void;
  /** 丸。`filled` は塗り (`paper` は地の色)。外枠には `reach` (真ん中からの距離) を数える。 */
  readonly circle: (x: number, y: number, radius: number, look: { readonly fill: 'ink' | 'paper' | 'none'; readonly stroke: number; readonly reach?: number; readonly color?: string; readonly opacity?: number }) => void;
  /**
   * 組み上がったパス。`d` は **SVG の向き (y は下向き)** の座標で書いた物をそのまま入れる。
   * 外枠に数える点 (`points`。こちらは y が上向き) は呼ぶ側が渡す。
   */
  readonly shape: (d: string, look: { readonly width: number; readonly fill: 'none' | 'ink' | 'paper'; readonly join?: string; readonly cap?: string; readonly color?: string; readonly dash?: boolean | string }, points: readonly (readonly [number, number])[]) => void;
  /** 字。`markup` は組んだ中身 (書き手の字はエスケープ済み)。外枠は呼ぶ側が `hold` で渡す。 */
  readonly text: (markup: string, x: number, baseline: number, look: TextLook) => void;
  /** これから描く部品 (名札と値の持ち主)。部品を描き終えたら null に戻す。 */
  readonly owner: (id: string | null) => void;
  /** これから描く物の層。`svg` に印を付けるよう頼んだときだけ、図に出る。 */
  readonly layer: (name: FigureLayer) => void;
  /** 控えた名札と値の帯 (描いた順)。 */
  readonly captions: () => readonly Caption[];
  /** 今の外枠 (まだ何も無ければ null)。 */
  readonly bounds: () => Box | null;
  /** SVG にする。`layers` なら、描いた物を層ごとに包む (fence-kit の `layers.ts`)。 */
  readonly svg: (layers?: boolean) => string;
};

/** 線と記号の色。描き上がったあと、テーマの色に塗り替わる (render/theme.ts)。 */
export const INK = '#000';
const PAPER = '#fff';

export function createCanvas(): Canvas {
  const runs: { readonly layer: FigureLayer; readonly items: string[] }[] = [{ layer: 'part', items: [] }];
  let items = runs[0]!.items;
  const captions: Caption[] = [];
  let owner: string | null = null;
  let box: Box | null = null;

  const hold = (next: Box): void => {
    box = box === null
      ? next
      : {
        left: Math.min(box.left, next.left), right: Math.max(box.right, next.right),
        bottom: Math.min(box.bottom, next.bottom), top: Math.max(box.top, next.top),
      };
  };

  return {
    hold,
    line: (points, width, look = {}) => {
      if (points.length < 2) return;
      for (const [x, y] of points) hold({ left: x - width / 2, right: x + width / 2, bottom: y - width / 2, top: y + width / 2 });
      const d = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${round(x)} ${round(-y)}`).join('');
      const join = look.join === undefined ? '' : ` stroke-linejoin="${look.join}"`;
      const dash = look.dash === true ? ' stroke-dasharray="3 3"' : '';
      items.push(`<path fill="none" stroke="${look.color ?? INK}" stroke-width="${round(width)}"${join}${dash} d="${d}"/>`);
    },
    circle: (x, y, radius, look) => {
      const reach = look.reach ?? radius + look.stroke / 2;
      hold({ left: x - reach, right: x + reach, bottom: y - reach, top: y + reach });
      const color = look.color ?? INK;
      const fill = look.fill === 'none' ? 'none' : look.fill === 'paper' ? PAPER : color;
      const stroke = look.stroke === 0 ? ' stroke="none"' : ` stroke="${color}" stroke-width="${round(look.stroke)}"`;
      const opacity = look.opacity === undefined ? '' : ` opacity="${round(look.opacity)}"`;
      items.push(`<circle cx="${round(x)}" cy="${round(-y)}" r="${round(radius)}" fill="${fill}"${stroke}${opacity}/>`);
    },
    shape: (d, look, points) => {
      const pad = look.width / 2;
      for (const [x, y] of points) hold({ left: x - pad, right: x + pad, bottom: y - pad, top: y + pad });
      const color = look.color ?? INK;
      const fill = look.fill === 'none' ? 'none' : look.fill === 'paper' ? PAPER : color;
      const stroke = look.width === 0 ? ' stroke="none"' : ` stroke="${color}" stroke-width="${round(look.width)}"`;
      const join = look.join === undefined ? '' : ` stroke-linejoin="${look.join}"`;
      const cap = look.cap === undefined ? '' : ` stroke-linecap="${look.cap}"`;
      const dash = look.dash === true ? ' stroke-dasharray="3 3"' : typeof look.dash === 'string' ? ` stroke-dasharray="${look.dash}"` : '';
      items.push(`<path fill="${fill}"${stroke}${join}${cap}${dash} d="${d}"/>`);
    },
    owner: (id) => { owner = id; },
    layer: (name) => {
      items = [];
      runs.push({ layer: name, items });
    },
    captions: () => captions,
    text: (markup, x, baseline, look) => {
      if (owner !== null && look.tag !== undefined) captions.push(captionOf(owner, x, baseline, { ...look, tag: look.tag }));
      const anchor = svgTextAnchorOf(look.align ?? 'left');
      const sx = round(x);
      const sy = round(-baseline);
      const attributes = [
        `x="${sx}"`, `y="${sy}"`, `fill="${look.color}"`, 'stroke="none"',
        `font-family="${look.mono === true ? MONO_FAMILY : TEXT_FAMILY}"`, `font-size="${round(look.size)}"`,
        ...(look.bold === true ? ['font-weight="bold"'] : []),
        ...(anchor === null ? [] : [`text-anchor="${anchor}"`]),
        ...(look.rotate === undefined || look.rotate === 0
          ? []
          : [`transform="rotate(${round(look.rotate)} ${look.about === undefined ? `${sx} ${sy}` : `${round(look.about.x)} ${round(-look.about.y)}`})"`]),
        ...(look.centred === true && look.rotate !== undefined && look.rotate !== 0 ? ['dy="0.35em"'] : []),
        ...(look.mono === true ? ['xml:space="preserve"'] : []),
      ];
      items.push(`<text ${attributes.join(' ')}>${markup}</text>`);
    },
    bounds: () => box,
    svg: (layers = false) => {
      const mark = layerMarker(layers);
      const held = box ?? { left: 0, right: 0, bottom: 0, top: 0 };
      const left = held.left + ENGINE_SHIFT;
      const top = -held.top + ENGINE_SHIFT;
      const width = held.right - held.left;
      const height = held.top - held.bottom;
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width * PX_PER_PT)}" height="${round(height * PX_PER_PT)}"`
        + ` viewBox="${round(left)} ${round(top)} ${round(width)} ${round(height)}">`
        + `<g stroke-miterlimit="10">${runs.map((run) => mark(run.layer, run.items.join(''))).join('')}</g></svg>`;
    },
  };
}
