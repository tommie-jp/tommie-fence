import { describe, expect, test } from 'vitest';
import { renderGraph } from './index.ts';

/** 枠の中の字 (text・level・peak・band・点の名札) どうしの重なりを、お知らせで言う。 */

const graph = (notes: readonly string[], y = 'y: 利得 dB -45..30'): string =>
  ['x: 周波数 Hz log 100..10k', y, 'lines:', '  G dB: 0*x', 'notes:', ...notes.map((line) => `  - ${line}`)].join('\n');
const overlaps = (source: string) => renderGraph(source).notices.filter(({ message }) => message.includes('重なって'));

describe('枠の中の字の重なり', () => {
  test('names the pair, at the line of the later one (the labels Claude stacked at 1 kHz)', () => {
    const found = overlaps(graph(['text 1k 13.98dB: Q=5', 'text 1k 16.90dB: Q=7']));
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toBe('枠の中の字が重なって読めない所が 1 組あります: 「Q 5」と「Q 7」 (text は番地を空いた所へ離し、ほかの字は減らすか短くします)');
    expect(found[0]?.line).toBe(7);
  });

  test('puts all pairs of a panel into one notice', () => {
    const found = overlaps(graph(['text 1k 0dB: a1', 'text 1k 1dB: a2', 'text 1k 2dB: a3', 'text 1k 3dB: a4', 'text 1k 4dB: a5']));
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain('ほか');
  });

  test('stays quiet when the labels are apart, side by side or stacked', () => {
    expect(overlaps(graph(['text 1k 0dB: Q=1', 'text 1k 8dB: Q=2', 'text 3k 0dB: Q=3']))).toEqual([]);
  });

  test('sees the values the figure writes itself (level and peak)', () => {
    expect(overlaps(graph(['level -3dB', 'text 9k -3dB: 帯域の端']))).toHaveLength(1);
    expect(overlaps(['x: V 0..10', 'lines:', '  I mA: 25-(x-5)^2', 'notes:', '  - peak', '  - text 5 26mA: 山'].join('\n'))).toHaveLength(1);
  });

  test('does not count labels outside the panel, which are not drawn', () => {
    expect(overlaps(graph(['text 1k 60dB: Q=5', 'text 1k 60dB: Q=7'], 'y: 利得 dB -45..30'))).toEqual([]);
  });

  test('does not count values of peak against each other, which the author cannot move', () => {
    const peaks = (second: string): string => ['x: V 0..10', 'lines:', '  A mA: 25-(x-5)^2', `  B mA: ${second}`, 'notes:', '  - peak'].join('\n');
    expect(overlaps(peaks('25-2*(x-5)^2'))).toEqual([]);
    expect(overlaps(peaks('24.5-(x-5)^2'))).toEqual([]);
  });

  test('leaves clashing point labels to the notice that already speaks', () => {
    const points = Array.from({ length: 12 }, (_, index) => `    - 5 ${5 + index / 100}: 名札の長い点${index}`);
    const source = ['x: V 0..10', 'lines:', '  I mA:', '    path:', ...points.map((line) => `  ${line}`)].join('\n');
    expect(overlaps(source)).toEqual([]);
  });

  test('can be accepted with expect:', () => {
    const source = `${graph(['text 1k 13.98dB: Q=5', 'text 1k 16.90dB: Q=7'])}\nexpect:\n  - match: 字が重なって読めない\n    why: わざと重ねた\n`;
    expect(renderGraph(source).errors).toEqual([]);
    expect(renderGraph(source).notices.map(({ message }) => message).join('\n')).not.toContain('当たるお知らせが出ていません');
  });
});
