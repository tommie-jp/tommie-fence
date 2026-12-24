import { describe, expect, it } from 'vitest';
import { compareFigures, compareSummary, compareText, topicOf } from './compare.ts';
import type { NetFigure } from './compare.ts';

const net = (name: string, ...refs: string[]) => ({ name, refs });

const SCHEMATIC = [net('N1', 'V1.1', 'R1.1'), net('N2', 'R1.2', 'D1.1'), net('GND', 'V1.2', 'D1.2', 'G1')];
const BOARD = [net('N1', 'R1.1', 'V1.+'), net('N2', 'R1.2', 'D1.1'), net('N3', 'D1.2', 'V1.-')];
/** D1 のカソードから電源へ戻る線を 1 本抜いた基板。 */
const OPEN_BOARD = [net('N1', 'R1.1', 'V1.+'), net('N2', 'R1.2', 'D1.1'), net('N3', 'D1.2'), net('N4', 'V1.-')];

const figure = (id: number, circuit: boolean, title: string | null, netlist = circuit ? SCHEMATIC : BOARD, failed = 0): NetFigure => ({
  id, label: `図${id}`, circuit, title, netlist, failed,
});

describe('topicOf', () => {
  it('題の頭の呼び名と番号を落とす', () => {
    expect(topicOf('回路図03 温度センサー (LM35)')).toBe('温度センサー (LM35)');
    expect(topicOf('図03 温度センサー (LM35)')).toBe('温度センサー (LM35)');
    expect(topicOf('図 1-2: LED')).toBe('LED');
    expect(topicOf('Fig. 3 Blink')).toBe('Blink');
    expect(topicOf('LED を点ける')).toBe('LED を点ける');
  });

  it('末尾に添えた図の呼び名を落とす。ほかの括弧は残す', () => {
    expect(topicOf('図02 LED をつける (実体配線図)')).toBe('LED をつける');
    expect(topicOf('図01 LED をつける（回路図）')).toBe('LED をつける');
    expect(topicOf('Blink (breadboard)')).toBe('Blink');
    expect(topicOf('温度計 (LM35)')).toBe('温度計 (LM35)');
  });

  it('番号の無い「図」で始まる題は落とさない。題が無い・頭だけの題は null', () => {
    expect(topicOf('図書館の回路')).toBe('図書館の回路');
    expect(topicOf(null)).toBeNull();
    expect(topicOf('図01')).toBeNull();
  });
});

describe('compareFigures (題で組む)', () => {
  it('同じ題の回路図と基板図を組にする。基準は回路図 (後に書いてあっても)', () => {
    const result = compareFigures([
      figure(1, false, '図01 LED と抵抗'), figure(2, true, '回路図01 LED と抵抗'), figure(3, false, '図02 LED と抵抗'),
    ]);
    expect(result.pairs.map(({ base, here }) => [base.id, here.id])).toEqual([[2, 1], [2, 3]]);
    expect(result.ok).toBe(true);
    expect(result.notes).toEqual([]);
  });

  it('線を 1 本抜いた基板は、合わない所がちょうど 1 つ', () => {
    const result = compareFigures([figure(1, true, '回路図01 LED'), figure(2, false, '図01 LED', OPEN_BOARD)]);
    expect(result.ok).toBe(false);
    expect(result.pairs[0]?.result.mismatches).toHaveLength(1);
    expect(compareSummary(result)).toBe('図 1 組を突き合わせました。1 組に合わない所があります。');
  });

  it('回路図の無い組は、先に書いた図が基準', () => {
    const result = compareFigures([figure(4, false, '図01 LED'), figure(9, false, '図02 LED')]);
    expect(result.pairs.map(({ base, here }) => [base.id, here.id])).toEqual([[4, 9]]);
  });

  it('題の違う図は当て推量で組まない。相手の無い図は名前を挙げる', () => {
    const result = compareFigures([
      figure(1, true, '回路図01 LED'), figure(2, false, '図01 LED'), figure(3, false, '図02 ブザー'), figure(4, false, null),
    ]);
    expect(result.pairs).toHaveLength(1);
    expect(result.notes).toEqual(['同じ題の相手が無いので比べなかった図: 図3 / 図4']);
  });

  it('題で組めなければ、2 枚だけの文書でも比べない。選べる図を言う', () => {
    const result = compareFigures([figure(1, false, 'LED の基板'), figure(2, true, 'LED の回路')]);
    expect(result.ok).toBe(false);
    expect(result.pairs).toEqual([]);
    expect(result.notes).toEqual(['同じ題の図の組が見つかりません (題の頭の「回路図03」「図03」と、末尾の「(実体配線図)」などを除いて比べます)。比べる図を番号で選びます: 図1 / 図2']);
    expect(compareText(result).at(-1)).toBe('突き合わせた組はありません。');
  });

  it('比べられるネットが無い組は、合わない所とは別に数える', () => {
    const other = [net('N1', 'X1.1', 'X2.1')];
    const result = compareFigures([figure(1, true, '回路図01 LED'), figure(2, false, '図01 LED', other), figure(3, false, '図02 LED')]);
    expect(result.ok).toBe(false);
    expect(compareSummary(result)).toBe('図 2 組を突き合わせました。合わない所はありません。1 組は比べられるネットがありませんでした。');
  });

  it('読めなかった所のある図・ネットリストの無い図は比べない', () => {
    const result = compareFigures([
      figure(1, true, '回路図01 LED'), figure(2, false, '図01 LED', BOARD, 2), figure(3, false, '図01 LED', []),
    ]);
    expect(result.ok).toBe(false);
    expect(result.notes).toEqual([
      '図2: 読めなかった所があるので比べません (先にそこを直します)',
      '図3: ネットリストが空なので比べません',
      '比べられる図 (ネットリストを持つ回路図・基板図) が 2 枚以上ありません',
    ]);
  });
});

describe('compareFigures (番号で選ぶ)', () => {
  const figures = [figure(1, true, 'A'), figure(2, false, 'B'), figure(3, false, 'C', OPEN_BOARD), figure(4, true, 'D')];

  it('figures だけなら、選んだ中の回路図が基準', () => {
    const result = compareFigures(figures, { figures: [2, 1] });
    expect(result.pairs.map(({ base, here }) => [base.id, here.id])).toEqual([[1, 2]]);
    expect(result.ok).toBe(true);
  });

  it('base だけなら、ほかの全部と比べる', () => {
    const result = compareFigures(figures, { base: 2 });
    expect(result.pairs.map(({ base, here }) => [base.id, here.id])).toEqual([[2, 1], [2, 3], [2, 4]]);
  });

  it('base は figures に無くてもよい。二重に書いても 1 回', () => {
    expect(compareFigures(figures, { figures: [3, 3], base: 1 }).pairs.map(({ base, here }) => [base.id, here.id])).toEqual([[1, 3]]);
    expect(compareFigures(figures, { figures: [1, 3], base: 1 }).pairs).toHaveLength(1);
  });

  it('無い番号は選べる番号と一緒に言う', () => {
    const result = compareFigures(figures, { figures: [1, 7] });
    expect(result.ok).toBe(false);
    expect(result.notes[0]).toBe('figures の 7 は、ネットリストを持つ図 (回路図・基板図) の番号ではありません。選べるのは 図1 / 図2 / 図3 / 図4');
    expect(result.notes[1]).toBe('図1 と比べる図がありません。figures に 2 枚以上を選びます');
    expect(compareFigures(figures, { base: 9 }).pairs).toEqual([]);
  });

  it('same は全部の組に渡る', () => {
    const renamed = [net('N1', 'R1.1', 'BAT.+'), net('N2', 'R1.2', 'D1.1'), net('N3', 'D1.2', 'BAT.-')];
    const without = compareFigures([figure(1, true, '回路図01 A'), figure(2, false, '図01 A', renamed)]);
    expect(without.pairs[0]?.result.complete).toBe(false);
    const result = compareFigures([figure(1, true, '回路図01 A'), figure(2, false, '図01 A', renamed)], { same: ['V1=BAT'] });
    expect(result.pairs[0]?.result.onlyHere).toEqual([]);
    expect(result.pairs[0]?.result.matched).toBe(3);
  });
});

describe('compareText', () => {
  it('組ごとの結果、比べなかった図、空行、まとめの順', () => {
    const lines = compareText(compareFigures([figure(1, true, '回路図01 LED'), figure(2, false, '図01 LED'), figure(3, false, '図02 別')]));
    expect(lines[0]).toBe('図2 を 図1 と突き合わせました: 同じ回路です (合ったネット 3)');
    expect(lines.at(-3)).toBe('同じ題の相手が無いので比べなかった図: 図3');
    expect(lines.at(-2)).toBe('');
    expect(lines.at(-1)).toBe('図 1 組を突き合わせました。どれも同じ回路です。');
  });

  it('比べなかった物がある組は「同じ回路」と言わない', () => {
    const partial = [net('N1', 'R1.1', 'V1.+'), net('N2', 'R1.2', 'D1.1'), net('N3', 'D1.2', 'V1.-', 'X1.1')];
    const result = compareFigures([figure(1, true, 'A'), figure(2, false, 'B', partial)], { figures: [1, 2] });
    expect(compareSummary(result)).toBe('図 1 組を突き合わせました。合わない所はありません。1 組は比べなかった物があります。');
  });
});
