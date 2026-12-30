/**
 * 図の層 (基板・配線・部品・はんだ・文字など)。読み手が層ごとに出し入れできるように、SVG に印を付ける。
 *
 * 役は 2 つに分かれる:
 *
 * - **コアは印を付けるだけ** (`layerMarker`)。頼まれたとき (`layers: true`) だけ、描いた物を `<g data-layer="…">` で包む。
 *   頼まれなければ 1 字も変えない (Markdown に貼る図は今までどおり)。描く順も変えないので、同じ名前の層が何度出てもよい
 *   (配線は部品の下と上の 2 回に分けて描く、など)。
 * - **見せる側 (会話の中の画面・playground) が動かす** — 字を一番手前へ移し (`liftText`)、選んだ層を隠す (`hideLayers`)。
 */

/** 層の名前。**並びは奥から手前**で、釦もこの順に並べる。 */
export const FIGURE_LAYERS = ['board', 'copper', 'grid', 'wire', 'part', 'joint', 'list', 'text'] as const;

export type FigureLayer = (typeof FIGURE_LAYERS)[number];

/** 釦に出す名前。 */
export const LAYER_LABELS: Readonly<Record<'ja' | 'en', Readonly<Record<FigureLayer, string>>>> = {
  ja: {
    board: '基板', copper: '銅箔', grid: '升目', wire: '配線', part: '部品', joint: 'はんだ', list: '部品表・凡例', text: '文字・注釈',
  },
  en: {
    board: 'Board', copper: 'Copper', grid: 'Grid', wire: 'Wires', part: 'Parts', joint: 'Solder', list: 'Parts list', text: 'Text',
  },
};

/** コアの描く口に足す引数。 */
export type LayerOption = {
  /** 描いた物に層の印を付けるか。**既定では付けない** (貼る図は変えない)。 */
  readonly layers?: boolean;
};

/** 描いた物を層で包む。印を付けない図では、渡された字をそのまま返す。 */
export type LayerMark = (name: FigureLayer, svg: string) => string;

const opening = (name: FigureLayer): string => `<g data-layer="${name}">`;

export const plainLayer: LayerMark = (_name, svg) => svg;
const markedLayer: LayerMark = (name, svg) => (svg === '' ? '' : `${opening(name)}${svg}</g>`);

export const layerMarker = (on: boolean | undefined): LayerMark => (on === true ? markedLayer : plainLayer);

/** 字を手前へ移さない層。基板の印字・升目の番号・表の字は、その面に載っている物なので、一緒に出し入れする。 */
const KEEPS_TEXT: ReadonlySet<string> = new Set(['board', 'copper', 'grid', 'list']);

const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|[^">])*)>/g;
const LAYER_NAME = /\sdata-layer="([a-z]+)"/;

type Open = { readonly name: string; readonly tag: string; readonly layer: string | null };

/**
 * 図の字 (`<text>`) を、一番手前の `text` の層へ移す。部品の胴や後から引いた線に、字が隠れない。
 *
 * 字の置き場は、囲んでいる `<g transform>` や入れ子の `<svg>` (切り抜いた図・複数枚の図) で決まるので、
 * **囲みごと写してから**移す。印の付いていない図は、そのまま返す。
 */
export function liftText(svg: string): string {
  const end = svg.lastIndexOf('</svg>');
  if (end < 0 || layersOf(svg).length === 0) return svg;

  const open: Open[] = [];
  const kept: string[] = [];
  const lifted: { readonly around: readonly Open[]; readonly texts: string[] }[] = [];
  let from = 0;
  let textStart: number | null = null;

  for (const match of svg.matchAll(TAG)) {
    const [tag, slash, name = '', rest = ''] = match;
    const at = match.index;
    if (slash === '/') {
      const closed = open.pop();
      if (closed?.name !== 'text' || textStart === null) continue;
      const text = svg.slice(textStart, at + tag.length);
      kept.push(svg.slice(from, textStart));
      from = at + tag.length;
      textStart = null;
      // 根の `<svg>` と層の印は写さない (移した先が `text` の層になる)。
      const around = open.slice(1).filter(({ layer }) => layer === null);
      const last = lifted.at(-1);
      if (last !== undefined && last.around.length === around.length && last.around.every((one, index) => one === around[index])) last.texts.push(text);
      else lifted.push({ around, texts: [text] });
      continue;
    }
    if (name === 'text' && open.length > 0 && isLoose(open)) textStart = at;
    if (!rest.endsWith('/')) open.push({ name, tag, layer: LAYER_NAME.exec(rest)?.[1] ?? null });
  }

  if (lifted.length === 0) return svg;
  const front = lifted.map(({ around, texts }) => (
    around.map(({ tag }) => tag).join('') + texts.join('') + [...around].reverse().map(({ name }) => `</${name}>`).join('')
  )).join('');
  return `${kept.join('')}${svg.slice(from, end)}${opening('text')}${front}</g>${svg.slice(end)}`;
}

/** 手前へ移してよい場所の字か (定義の中と、字を手放さない層の中は動かさない)。 */
const isLoose = (open: readonly Open[]): boolean =>
  !open.some(({ name, layer }) => name === 'defs' || (layer !== null && KEEPS_TEXT.has(layer)));

/** その図にある層 (奥から手前の順)。印の無い図は空。 */
export const layersOf = (svg: string): FigureLayer[] => FIGURE_LAYERS.filter((name) => svg.includes(opening(name)));

/** 選んだ層を隠した SVG。`display` の属性で隠すので、`<img>` で出す図にも効く。 */
export const hideLayers = (svg: string, hidden: readonly FigureLayer[]): string =>
  hidden.reduce((out, name) => out.replaceAll(opening(name), `<g data-layer="${name}" display="none">`), svg);

/** 層を 1 つ、出していれば隠し、隠していれば出す。 */
export const toggleLayer = (hidden: readonly FigureLayer[], name: FigureLayer): FigureLayer[] =>
  FIGURE_LAYERS.filter((one) => hidden.includes(one) !== (one === name));

export const isFigureLayer = (value: unknown): value is FigureLayer => (FIGURE_LAYERS as readonly unknown[]).includes(value);
