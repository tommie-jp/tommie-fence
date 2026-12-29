import { hideLayers, layersOf } from 'fence-kit/layers';
import type { FigureLayer } from 'fence-kit/layers';
import { isBag } from './link.ts';
import type { Bag } from './link.ts';

/**
 * 道具の結果 (`fence_render` の CallToolResult) を、画面に出す形に直す。**DOM を知らない。**
 *
 * 結果は外から届く字なので、ここで確かめる — 画像は決めた種類の base64 だけ、リンクは playground の
 * アドレスだけを通す。形が違う物は捨てる (画面は落ちない)。
 */

/** playground のアドレス (`core/share.ts` の `PLAYGROUND_URL` と同じ。画面の束に Node の部品を入れないために別に持つ)。 */
export const PLAYGROUND_PREFIX = 'https://tommie-jp.github.io/tommie-fence/#';

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export type FigureView = {
  readonly index: number;
  readonly kind: string;
  readonly label: string;
  /** 読めなかった所が無い。 */
  readonly ok: boolean;
  /** サーバーが図を描けた。 */
  readonly rendered: boolean;
  /** 画像 (`data:` のアドレス)。届いていなければ null。 */
  readonly image: string | null;
  /** コピーに使う画像。画面に出す `image` を SVG に差し替えても、届いた画像 (PNG など) のまま持つ。 */
  readonly raster: string | null;
  /** 図を出す幅 (px)。PNG の幅で、SVG に差し替えても同じ大きさに出すために覚える。分からなければ null。 */
  readonly width: number | null;
  readonly errors: readonly string[];
  readonly notices: readonly string[];
  readonly erc: readonly string[];
  readonly problems: readonly string[];
  /** playground で開くリンク。無ければ null。 */
  readonly link: string | null;
};

export type ViewModel = {
  readonly figures: readonly FigureView[];
  /** 文書にある図の枚数。 */
  readonly total: number;
  readonly notes: readonly string[];
  /** 道具が「読めなかった」と返した (引数の誤りなど)。 */
  readonly failed: boolean;
  /** 図の形で読めなかったときに、そのまま見せる文面。 */
  readonly text: string;
  /** 描けた図があるのに、画像が 1 枚も届いていない (宿主が画像を落とした)。 */
  readonly missingImages: boolean;
};

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

const str = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);

const svgAddress = (svg: string): string => `${SVG_HEAD}${encodeURIComponent(svg)}`;

/** content の 1 つを、画像のアドレスにする。SVG の文字は `data:` の SVG にする。 */
function imageOf(block: unknown): string | null {
  if (!isBag(block)) return null;
  if (block['type'] === 'image') {
    const { data, mimeType } = block;
    if (typeof data !== 'string' || typeof mimeType !== 'string') return null;
    return IMAGE_TYPES.has(mimeType) && BASE64.test(data) ? `data:${mimeType};base64,${data}` : null;
  }
  if (block['type'] === 'text') {
    const svg = str(block['text']).trim();
    return svg.startsWith('<svg') || svg.startsWith('<?xml') ? svgAddress(svg) : null;
  }
  return null;
}

const linkOf = (value: unknown): string | null => (typeof value === 'string' && value.startsWith(PLAYGROUND_PREFIX) ? value : null);

export function modelOf(result: Bag): ViewModel {
  const content = Array.isArray(result['content']) ? result['content'] : [];
  const [first, ...rest] = content;
  const text = isBag(first) && first['type'] === 'text' ? str(first['text']) : '';
  const report = isBag(result['structuredContent']) ? result['structuredContent'] : {};
  const rows = Array.isArray(report['figures']) ? report['figures'].filter(isBag) : [];
  // 図は、描けた順に content の 2 つ目から並ぶ。
  const images = rest.map(imageOf).filter((image): image is string => image !== null);
  let next = 0;
  const figures = rows.map((row, position): FigureView => {
    const rendered = row['rendered'] === true;
    const image = rendered ? images[next++] ?? null : null;
    return {
      index: typeof row['index'] === 'number' ? row['index'] : position + 1,
      kind: str(row['kind']),
      label: str(row['label']),
      ok: row['ok'] === true,
      rendered,
      image,
      raster: image?.startsWith(SVG_PREFIX) === true ? null : image,
      width: typeof row['width'] === 'number' && row['width'] > 0 ? row['width'] : null,
      errors: strings(row['errors']),
      notices: strings(row['notices']),
      erc: strings(row['erc']),
      problems: strings(row['problems']),
      link: linkOf(row['link']),
    };
  });
  return {
    figures,
    total: typeof report['total'] === 'number' ? report['total'] : figures.length,
    notes: strings(report['notes']),
    failed: result['isError'] === true,
    text,
    missingImages: figures.some(({ rendered }) => rendered) && figures.every(({ image }) => image === null),
  };
}

const SVG_PREFIX = 'data:image/svg+xml';
const SVG_HEAD = `${SVG_PREFIX};charset=utf-8,`;

/** その図は SVG で出ている (拡大してもぼけない)。 */
export const isVector = (figure: FigureView): boolean => figure.image?.startsWith(SVG_PREFIX) === true;

/** `fence_render` を SVG で呼んだ結果から、その番号の図の SVG を取る。無ければ null。 */
export function vectorOf(result: Bag, index: number): string | null {
  const figure = modelOf(result).figures.find((candidate) => candidate.index === index);
  return figure !== undefined && isVector(figure) ? figure.image : null;
}

/** その番号の図の画像を差し替えた、新しいモデル。幅や指摘は元のまま。 */
export const withImage = (model: ViewModel, index: number, image: string): ViewModel => ({
  ...model,
  figures: model.figures.map((figure) => (figure.index === index ? { ...figure, image } : figure)),
});

const svgOf = (figure: FigureView): string | null =>
  (figure.image?.startsWith(SVG_HEAD) === true ? decodeURIComponent(figure.image.slice(SVG_HEAD.length)) : null);

/** その図で出し入れできる層 (奥から手前の順)。SVG が届いていない図と、層の無い図 (計器の画面・グラフ) は空。 */
export function figureLayers(figure: FigureView): readonly FigureLayer[] {
  const svg = svgOf(figure);
  return svg === null ? [] : layersOf(svg);
}

/** 選んだ層を隠した、画像のアドレス。届いた画像 (`figure.image`) は変えない。 */
export function imageHiding(figure: FigureView, hidden: readonly FigureLayer[]): string | null {
  const svg = hidden.length === 0 ? null : svgOf(figure);
  return svg === null ? figure.image : svgAddress(hideLayers(svg, hidden));
}
