import { describe, expect, it } from 'vitest';
import { hideLayers, isFigureLayer, layerMarker, layersOf, liftText, toggleLayer } from './layers.ts';

const mark = layerMarker(true);
const figure = (body: string): string => `<svg viewBox="0 0 9 9">${body}</svg>`;

describe('層の印', () => {
  it('頼まれなければ 1 字も変えない', () => {
    expect(layerMarker(false)('wire', '<path/>')).toBe('<path/>');
    expect(layerMarker(undefined)('wire', '<path/>')).toBe('<path/>');
  });

  it('描く物が無ければ、空の層を作らない', () => {
    expect(mark('wire', '')).toBe('');
  });

  it('図にある層を、奥から手前の順に並べる', () => {
    expect(layersOf(figure(mark('part', '<rect/>') + mark('board', '<rect/>') + mark('part', '<rect/>')))).toEqual(['board', 'part']);
    expect(layersOf(figure('<rect/>'))).toEqual([]);
  });
});

describe('liftText', () => {
  it('部品の字を、図の一番手前の文字の層へ移す', () => {
    const svg = figure(mark('part', '<rect/><text x="1">R1</text>') + mark('wire', '<path/>'));
    expect(liftText(svg)).toBe(figure(mark('part', '<rect/>') + mark('wire', '<path/>') + mark('text', '<text x="1">R1</text>')));
  });

  it('囲みの移動・回転・濃さを写すので、字の置き場は変わらない', () => {
    const svg = figure(mark('part', '<g transform="rotate(90)"><g opacity="0.3"><rect/><text>A</text><text>B</text></g></g>'));
    expect(liftText(svg)).toContain('<g data-layer="text"><g transform="rotate(90)"><g opacity="0.3"><text>A</text><text>B</text></g></g></g></svg>');
  });

  it('入れ子の svg (切り抜いた図・複数枚の図) の字は、入れ子ごと写す', () => {
    const svg = figure(`<svg x="5" viewBox="0 0 2 2">${mark('part', '<text>A</text>')}</svg>`);
    expect(liftText(svg)).toContain('<g data-layer="text"><svg x="5" viewBox="0 0 2 2"><text>A</text></svg></g></svg>');
  });

  it('基板の印字・升目の番号・部品表の字は動かさない', () => {
    const svg = figure(mark('board', '<text>1</text>') + mark('grid', '<text>2</text>') + mark('list', '<text>3</text>'));
    expect(liftText(svg)).toBe(svg);
  });

  it('層に入っていない字 (題・版の印) も、文字の層へ移す', () => {
    expect(layersOf(liftText(figure(`<text>題</text>${mark('part', '<rect/>')}`)))).toEqual(['part', 'text']);
  });

  it('字の中の添字も、属性の中の山括弧も崩さない', () => {
    const text = '<text data-x="a>b">R<tspan dy="1">1</tspan></text>';
    expect(liftText(figure(mark('part', `${text}<rect/>`)))).toBe(figure(mark('part', '<rect/>') + mark('text', text)));
  });

  it('印の無い図は、そのまま返す', () => {
    const svg = figure('<text>A</text>');
    expect(liftText(svg)).toBe(svg);
  });
});

describe('層の出し入れ', () => {
  it('選んだ層だけを、出てくる全部の所で隠す', () => {
    const svg = figure(mark('wire', '<path/>') + mark('part', '<rect/>') + mark('wire', '<path/>'));
    const hidden = hideLayers(svg, ['wire']);
    expect(hidden.match(/data-layer="wire" display="none"/g)).toHaveLength(2);
    expect(hidden).toContain('<g data-layer="part">');
    expect(hideLayers(svg, [])).toBe(svg);
  });

  it('押すたびに、隠すと出すが入れ替わる (渡した並びは変えない)', () => {
    const before = ['text'] as const;
    expect(toggleLayer(before, 'wire')).toEqual(['wire', 'text']);
    expect(toggleLayer(['wire', 'text'], 'wire')).toEqual(['text']);
    expect(before).toEqual(['text']);
  });

  it('知らない名前は層と認めない', () => {
    expect(isFigureLayer('wire')).toBe(true);
    expect(isFigureLayer('wires')).toBe(false);
  });
});
