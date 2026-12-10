import { describe, expect, test } from 'vitest';
import { renderGraph } from './index.ts';

const SOURCE = [
  'x: 時間 ms 0..1',
  'lines:',
  '  入力 V:',
  '    - 0 0',
  '    - 1 1',
  '  LTspice V:',
  '    - 0 0',
  '    - 1 0.8',
  'data: wdf.csv 計算',
].join('\n');

const CSV = '時間 (ms),WDF (V)\n0,0\n1,0.8\n';
const data = (): string => CSV;

const RED = '#c0392b';
const BLUE = '#1f6fb5';
const YELLOW = '#b07d00';

const said = (source: string, options: Parameters<typeof renderGraph>[1] = {}): string => {
  const result = renderGraph(source, options);
  return [...result.errors, ...result.notices].map((error) => error.message).join('\n');
};

describe('colors:', () => {
  test('draws a line written in lines: in the named color', () => {
    // Arrange
    const source = `${SOURCE}\ncolors:\n  入力 V: red`;

    // Act
    const result = renderGraph(source, { data });

    // Assert
    expect(result.errors).toEqual([]);
    expect(result.svg).toMatch(new RegExp(`<polyline[^>]*stroke="${RED}"`));
    expect(result.svg).not.toContain(YELLOW);
  });

  test('draws a column of data: in the named color', () => {
    const result = renderGraph(`${SOURCE}\ncolors:\n  WDF V: red`, { data });

    expect(result.errors).toEqual([]);
    expect(result.svg).toMatch(new RegExp(`<circle[^>]*stroke="${RED}"`));
  });

  test('keeps the order colors of the lines it does not name', () => {
    const result = renderGraph(`${SOURCE}\ncolors:\n  WDF V: red`, { data });

    expect(result.svg).toMatch(new RegExp(`<polyline[^>]*stroke="${YELLOW}"`));
    expect(result.svg).toMatch(new RegExp(`<polyline[^>]*stroke="${BLUE}"`));
  });

  test('changes nothing when colors: is not written', () => {
    const plain = renderGraph(SOURCE, { data });
    const empty = renderGraph(`${SOURCE}\ncolors:\n  LTspice V: blue`, { data });

    expect(empty.svg).toBe(plain.svg);
  });

  test('uses the red of the dark theme', () => {
    const result = renderGraph(`${SOURCE}\nstyle: dark\ncolors:\n  入力 V: red`, { data });

    expect(result.svg).toMatch(/<polyline[^>]*stroke="#ff7b6b"/);
  });

  test('ignores colors in the mono theme', () => {
    const plain = renderGraph(`${SOURCE}\nstyle: mono`, { data });
    const colored = renderGraph(`${SOURCE}\nstyle: mono\ncolors:\n  入力 V: red`, { data });

    expect(colored.svg).toBe(plain.svg);
  });

  test('refuses a color it does not know, naming the ones it takes', () => {
    const message = said(`${SOURCE}\ncolors:\n  入力 V: pink`, { data });

    expect(message).toContain('知らない色です: pink');
    expect(message).toContain('yellow / blue / green / magenta / red');
  });

  test('refuses a key without a unit', () => {
    expect(said(`${SOURCE}\ncolors:\n  入力: red`, { data })).toContain('名前 単位');
  });

  test('refuses the same line twice', () => {
    expect(said(`${SOURCE}\ncolors:\n  入力 V: red\n  "入力 V": blue`, { data })).toContain('2 つあります');
  });

  test('refuses a value that is not a map', () => {
    expect(said(`${SOURCE}\ncolors: red`, { data })).toContain('colors: は');
  });

  test('says when no line has the name, listing the lines there are', () => {
    const result = renderGraph(`${SOURCE}\ncolors:\n  出力 V: red`, { data });
    const notices = result.notices.map((one) => one.message).join('\n');

    expect(result.errors).toEqual([]);
    expect(notices).toContain('出力 V に当たる線がありません');
    expect(notices).toContain('入力 V / LTspice V / WDF V');
  });

  test('does not say a column is a new line when colors: names it', () => {
    const notices = renderGraph(`${SOURCE}\ncolors:\n  WDF V: red`, { data }).notices.map((one) => one.message).join('\n');

    expect(notices).not.toContain('新しい線として打ちました');
  });

  test('still says a column is a new line when colors: names only other lines', () => {
    const notices = renderGraph(`${SOURCE}\ncolors:\n  入力 V: red`, { data }).notices.map((one) => one.message).join('\n');

    expect(notices).toContain('WDF の列は当たる線が無いので、新しい線として打ちました');
  });

  test('does not say so while data: could not be read', () => {
    const notices = renderGraph(`${SOURCE}\ncolors:\n  WDF V: red`).notices.map((one) => one.message).join('\n');

    expect(notices).not.toContain('当たる線がありません');
  });
});
