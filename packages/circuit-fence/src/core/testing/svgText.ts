/**
 * 試験用: 図 (SVG) に書かれた字を取り出す。
 * `<text>` ごとに中の `<tspan>` などの字をつなぎ (添字の `R` + `1` は `R1`)、
 * 実体参照を戻す。`<text>` の間は改行で区切る。
 */
export const svgTextRows = (svg: string): string[] =>
  [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(([, inner = '']) => unescapeXml(inner.replace(/<[^>]*>/g, '')));

/** 図の字をすべて改行でつないだ 1 本の文字列。 */
export const svgTextOf = (svg: string | null): string => svgTextRows(svg ?? '').join('\n');

const unescapeXml = (text: string): string =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_all, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_all, digits: string) => String.fromCodePoint(Number(digits)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
