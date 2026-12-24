import { svgTextRows } from './svgText.ts';

/** 試験用: 図 (SVG) の字の箱を見積もり、重なりを探す。`kicad.test.ts` と、KiCad の記号の全数試験 (`scripts/kicad-sweep/`) が使う。 */
export type Box = { readonly text: string; readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };

/** 図の字の箱 (SVG の座標)。幅は 1 字 0.6 em、高さは大文字の高さで見積もる。版の字 (灰色) は除く。 */
export function textBoxes(svg: string): Box[] {
  return [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].filter(([, look = '']) => !look.includes('fill="gray"')).map(([whole, look = '']) => {
    const read = (name: string): number => Number(new RegExp(` ${name}="([-\\d.]+)"`).exec(look)?.[1]);
    const [x, y, size] = [read('x'), read('y'), read('font-size')];
    const text = svgTextRows(whole)[0] ?? '';
    const [width, height] = [[...text].length * size * 0.6, size * 0.7];
    const before = look.includes('text-anchor="middle"') ? width / 2 : look.includes('text-anchor="end"') ? width : 0;
    if (!look.includes('rotate(270')) return { text, left: x - before, right: x - before + width, top: y - height, bottom: y };
    const right = look.includes('dy=') ? x + height / 2 : x;
    return { text, left: right - height, right, top: y + before - width, bottom: y + before };
  });
}

/** 重なっている字の組 (`GAIN × BYPASS`)。 */
export function overlaps(svg: string): string[] {
  const boxes = textBoxes(svg);
  return boxes.flatMap((a, index) => boxes.slice(index + 1)
    .filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0)
    .map((b) => `${a.text} × ${b.text}`));
}
