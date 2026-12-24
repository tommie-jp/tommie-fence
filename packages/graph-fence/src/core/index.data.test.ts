import { describe, expect, test } from 'vitest';
import { renderGraph } from './index.ts';

const SOURCE = [
  'x: 周波数 Hz log 2k..32k',
  'lines:',
  '  出力 50Ω mA:',
  '    - 2k 0.38',
  '    - 15.9k 17.6',
  '    - 32k 2.0',
  'data: 9-1.csv',
  'notes:',
  '  - mark 15.9k',
].join('\n');

const CSV = '# 手で測った値\n周波数 (kHz),出力 50Ω (mA)\n2,0.40\n15.9,17.1\n32,2.1\n';

const notices = (data?: (name: string) => string | null): string =>
  renderGraph(SOURCE, data === undefined ? {} : { data }).notices.map((one) => one.message).join('\n');

describe('data:', () => {
  test('says the host cannot read it, and still draws the ideal line', () => {
    const result = renderGraph(SOURCE);
    expect(notices()).toContain('この宿主では 9-1.csv を読めません');
    expect((result.svg.match(/<polyline/g) ?? []).length).toBe(1);
  });

  test('says the file is not there, and when the reader throws', () => {
    expect(notices(() => null)).toContain('9-1.csv が見つかりません');
    expect(notices(() => {
      throw new Error('EACCES');
    })).toContain('9-1.csv が見つかりません');
  });

  test('says why it cannot read the file', () => {
    expect(notices(() => 'x (V),a\n1,2\n')).toContain('9-1.csv を読めません: 1 列目の単位 (V) が横軸 (Hz) と違います');
  });

  test('puts the measured points on the line and reads them at the mark', () => {
    const result = renderGraph(SOURCE, { data: () => CSV });
    expect(result.errors).toEqual([]);
    expect(result.notices).toEqual([]);
    expect(result.readingLines[0]).toBe('読み値 — 理想 (計算) と 実測 (9-1.csv)');
    expect(result.readingLines.join('\n')).toContain('15.9 kHz  17.6 mA   17.1 mA');
    expect(result.svg).toContain('出力 50Ω (実測)');
  });

  test('draws a data-only graph, with the readings from the measurement', () => {
    const result = renderGraph('x: 周波数 Hz log 2k..32k\ndata: 9-1.csv\nnotes:\n  - mark 15.9k', { data: () => CSV });
    expect(result.errors).toEqual([]);
    expect(result.readingLines[0]).toBe('読み値 — 実測 (9-1.csv)');
  });

  test('passes on what the file said', () => {
    expect(notices(() => '周波数 (kHz),a (mA),b (mA)\n2,1,\n')).toContain('9-1.csv: b の列は値が無いので読み捨てました');
  });
});

/** 点の多い列。**描く点だけを間引き、読み値は元の点から読む**。 */
describe('data: — more points than the figure draws', () => {
  const csv = (y: (x: number) => number): string => `x (s),a (V)\n${Array.from({ length: 20_001 }, (_, x) => `${x},${y(x)}`).join('\n')}\n`;
  const run = (y: (x: number) => number, note: string) => renderGraph(`x: t s 0..20000\ny: a V 0..10\ndata: m.csv\nnotes:\n  - ${note}`, { data: () => csv(y) });

  test('draws and reads a peak of one point', () => {
    const result = run((x) => (x === 12_345 ? 9 : 1), 'peak');
    expect(result.readingLines.join('\n')).toContain('9.00 V');
    expect(result.readingLines.join('\n')).toContain('12.3 ks');
    expect(result.svg).toContain('cy="82"');
  });

  test('reads the mark at the nearest point of the file, not of the figure', () => {
    // 1 点おきに 2 と 8。間引いた山と谷だけから読むと、隣の値になる。
    for (const at of [5001, 5002, 5003, 5004]) {
      expect(run((x) => (x === at ? 5 : x % 2 === 0 ? 2 : 8), `mark ${at}`).readingLines.join('\n')).toContain('5.00 V');
    }
  });
});

/** `data:` のファイル名の後に凡例の名前を書ける (vna と同じ)。書かなければ実測。 */
describe('renderGraph — the name of the overlay', () => {
  const named = (name: string): string => SOURCE.replace('data: 9-1.csv', `data: 9-1.csv ${name}`);
  const run = (name: string) => renderGraph(named(name), { data: () => CSV });

  test('names the overlay as written after the file, in the legend and the readings', () => {
    const result = run('計算');
    expect(result.errors).toEqual([]);
    expect(result.svg).toContain('出力 50Ω (計算)');
    expect(result.svg).not.toContain('実測');
    expect(result.readingLines[0]).toBe('読み値 — 理想 (計算) と 計算 (9-1.csv)');
  });

  test('keeps the words of a name with spaces', () => {
    expect(run('QucsStudio の計算').readingLines[0]).toBe('読み値 — 理想 (計算) と QucsStudio の計算 (9-1.csv)');
  });

  test('escapes the name in the figure', () => {
    const result = run('<b>&');
    expect(result.svg).toContain('&lt;b&gt;&amp;');
    expect(result.svg).not.toContain('<b>');
  });

  test('refuses a name that is too long, and says how long it may be', () => {
    const result = run('あ'.repeat(21));
    expect(result.errors.map((error) => error.message).join('\n')).toContain('20 字まで');
  });

  test('accepts a name of exactly 20 characters', () => {
    expect(run('あ'.repeat(20)).errors).toEqual([]);
  });
});
