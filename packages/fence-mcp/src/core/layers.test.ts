import { readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIGURE_LAYERS, layersOf, liftText } from 'fence-kit/layers';
import { describe, expect, it } from 'vitest';
import { readLocal } from '../host/local.ts';
import { runDocument } from './check.ts';
import { finishCircuit } from './circuit.ts';
import type { Figure } from './check.ts';

/**
 * **例の全部で、層の印が図を変えないことを見る。** 印を外せば頼まなかったときの図と 1 字も違わず、
 * 字を手前へ移しても、描いた物が増えも減りもしない。描く物を足して層に入れ忘れたときも、ここで落ちる。
 */
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const KINDS = ['circuit', 'breadboard', 'perfboard', 'copper'] as const;

const figuresOf = (kind: (typeof KINDS)[number], layers: boolean): Figure[] => {
  const directory = join(ROOT, 'packages', `${kind}-fence`, 'examples');
  return readdirSync(directory).sort()
    .map((name) => join(directory, name))
    .filter((path) => statSync(path).isFile() && extname(path) === '.md')
    .flatMap((path) => {
      const { doc, context } = readLocal(path, kind);
      return runDocument(doc, { ...context, layers }).figures.filter((figure) => figure.kind === kind);
    });
};

const svgOf = ({ ran }: Figure): string => (ran.circuit === null ? ran.svg : finishCircuit(ran.circuit, ran.circuit.compiled.svg ?? ''));

/** 層の印 (`<g data-layer>` と、対の `</g>`) だけを外す。`outside` は、どの層にも入っていない要素の名前。 */
function unmarked(svg: string): { readonly svg: string; readonly outside: ReadonlySet<string> } {
  const marks: boolean[] = [];
  const outside = new Set<string>();
  const out = svg.replace(/<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|[^">])*)>/g, (tag, slash: string, name: string, rest: string) => {
    if (slash === '/') return marks.pop() === true ? '' : tag;
    const isMark = rest.includes(' data-layer="');
    if (!isMark && !marks.includes(true) && !['svg', 'g', 'defs', 'pattern', 'text'].includes(name)) outside.add(`${name}${rest}`);
    if (!rest.endsWith('/')) marks.push(isMark);
    return isMark ? '' : tag;
  });
  return { svg: out, outside };
}

/** 見える物 (囲みの `g` `svg` を除いた要素) の並びを、順番によらず数える。 */
const drawn = (svg: string): string[] => (svg.match(/<(?!\/|g[ >]|svg[ >])[^>]+>/g) ?? []).sort();

describe.each(KINDS)('%s の例の全部', (kind) => {
  const plain = figuresOf(kind, false).map(svgOf);
  const marked = figuresOf(kind, true).map(svgOf);

  it('頼まなければ印は付かず、印を外せば同じ図になる', () => {
    expect(plain.length).toBeGreaterThan(5);
    expect(plain.filter((svg) => svg.includes('data-layer'))).toEqual([]);
    marked.forEach((svg, index) => {
      // breadboard は描いた物を改行で区切るので、行の区切りだけは見ない。
      expect(unmarked(svg).svg.replaceAll('\n', '')).toBe((plain[index] ?? '').replaceAll('\n', ''));
    });
  });

  it('層に入っていないのは、画布の地と、切り抜いた図の縁だけ', () => {
    const outside = marked.flatMap((svg) => [...unmarked(svg.replace(/<defs>.*?<\/defs>/gs, '')).outside]);
    expect(outside.filter((one) => !one.startsWith('rect x="0" y="0"') && !one.includes('class="view-edge"') && !/^rect .*fill="none" stroke="#[0-9a-f]+" stroke-width="2"\/$/.test(one))).toEqual([]);
  });

  it('字を手前へ移しても、描いた物は増えも減りもしない。文字の層は最後に来る', () => {
    for (const svg of marked) {
      const lifted = liftText(svg);
      expect(drawn(lifted)).toEqual(drawn(svg));
      expect(layersOf(lifted).at(-1)).toBe('text');
      expect(lifted.lastIndexOf('data-layer="text"')).toBe(Math.max(...FIGURE_LAYERS.map((name) => lifted.lastIndexOf(`data-layer="${name}"`))));
    }
  });
});
