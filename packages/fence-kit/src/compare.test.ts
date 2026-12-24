import { describe, expect, test } from 'vitest';
import { compareNetlists, comparisonLines } from './compare.ts';
import type { ComparedNet } from './compare.ts';

const net = (name: string, ...refs: string[]): ComparedNet => ({ name, refs });

/** 回路図: 電源 → 抵抗 → LED → GND。 */
const SCHEMATIC = [
  net('N1', 'V1.1', 'R1.1'),
  net('N2', 'R1.2', 'D1.1'),
  net('GND', 'V1.2', 'D1.2', 'G1'),
];

/** 同じ回路のユニバーサル基板。電源は基板の外の機器 (`+` `-`)。 */
const BOARD = [
  net('N1', 'R1.1', 'V1.+'),
  net('N2', 'R1.2', 'D1.1'),
  net('N3', 'D1.2', 'V1.-'),
];

describe('compareNetlists', () => {
  test('ネットの名前が違っても、ピンの組が同じなら同じ回路', () => {
    const result = compareNetlists(SCHEMATIC, BOARD);
    expect(result.ok).toBe(true);
    expect(result.complete).toBe(true);
    expect(result.matched).toBe(3);
    expect(result.mismatches).toEqual([]);
    expect(result.onlyBase).toEqual([{ part: 'G1', pins: [] }]);
  });

  test('配線を 1 本抜くと、合わない所がちょうど 1 つ返る', () => {
    // R1.2 と D1.1 をつなぐ線を抜いた基板。
    const cut = [net('N1', 'R1.1', 'V1.+'), net('N2', 'R1.2'), net('N4', 'D1.1'), net('N3', 'D1.2', 'V1.-')];
    const result = compareNetlists(SCHEMATIC, cut);
    expect(result.ok).toBe(false);
    expect(result.matched).toBe(2);
    expect(result.mismatches).toEqual([{ base: [['R1.2', 'D1.1']], here: [['R1.2'], ['D1.1']] }]);
  });

  test('ピンが 1 本もネットリストに出てこなくなっても (宙に浮いた)、そのピンを言う', () => {
    const cut = [net('N1', 'R1.1', 'V1.+'), net('N3', 'D1.2', 'V1.-'), net('N2', 'R1.2')];
    const result = compareNetlists(SCHEMATIC, cut);
    expect(result.mismatches).toEqual([]);
    // D1.1 はこの図のどのネットにも無い。比べられないので、黙って「合った」にしない。
    expect(result.loose.base).toEqual(['D1.1']);
    expect(result.alone).toEqual(['R1.2']);
    expect(result.complete).toBe(false);
  });

  test('どちらの図でもつながっていないピンは、食い違いにも比べ残しにも数えない', () => {
    const base = [net('N1', 'U1.OUT', 'R1.1'), net('N2', 'U1.NC'), net('N3', 'R1.2')];
    const here = [net('A', 'R1.1', 'U1.OUT'), net('B', 'U1.NC'), net('C', 'R1.2')];
    const result = compareNetlists(base, here);
    expect(result.idle).toEqual(['U1.NC', 'R1.2']);
    expect(result.alone).toEqual([]);
    expect(result).toMatchObject({ ok: true, complete: true, matched: 1 });
    expect(comparisonLines('基準', 'この図', result).join('\n')).toContain('どちらの図でも、どこにもつながっていないピン: U1.NC, R1.2');
  });

  test('2 つのネットを取り違えてつなぐと、合わない所 1 つにまとまる', () => {
    const swapped = [net('N1', 'R1.1', 'V1.-'), net('N2', 'R1.2', 'D1.1'), net('N3', 'D1.2', 'V1.+')];
    const result = compareNetlists(SCHEMATIC, swapped);
    expect(result.mismatches).toHaveLength(1);
    expect(result.mismatches[0]!.base).toEqual([['V1.1', 'R1.1'], ['V1.2', 'D1.2']]);
    expect(result.mismatches[0]!.here).toEqual([['R1.1', 'V1.-'], ['D1.2', 'V1.+']]);
  });

  test('ショートは、基準の 2 つの組がこの図で 1 つになったと返る', () => {
    const shorted = [net('N1', 'R1.1', 'V1.+', 'R1.2', 'D1.1'), net('N3', 'D1.2', 'V1.-')];
    const result = compareNetlists(SCHEMATIC, shorted);
    expect(result.mismatches).toEqual([
      { base: [['V1.1', 'R1.1'], ['R1.2', 'D1.1']], here: [['R1.1', 'V1.+', 'R1.2', 'D1.1']] },
    ]);
  });
});

describe('呼び名の読み替え', () => {
  test('+ - と A K は 1 2 に読む (先に書いた側が + / アノード)', () => {
    const bread = [net('+t', 'R1.1', 'BAT.+'), net('N1', 'R1.2', 'D1.A'), net('-t', 'D1.K', 'BAT.-')];
    const result = compareNetlists(SCHEMATIC, bread, { same: ['V1=BAT'] });
    expect(result.ok).toBe(true);
    expect(result.matched).toBe(3);
  });

  test('向きの決まった部品を逆に挿すと、入れ替えで済ませず、合わない所として返す', () => {
    const reversed = [net('+t', 'R1.1', 'V1.+'), net('N1', 'R1.2', 'D1.K'), net('-t', 'D1.A', 'V1.-')];
    const result = compareNetlists(SCHEMATIC, reversed);
    expect(result.flipped).toEqual([]);
    expect(result.mismatches).toHaveLength(1);
    expect(result.mismatches[0]!.here).toEqual([['R1.2', 'D1.K'], ['D1.A', 'V1.-']]);
  });

  test('base collector emitter は B C E に読む', () => {
    const schematic = [net('N1', 'R1.2', 'Q1.base'), net('N2', 'R2.1', 'Q1.collector'), net('GND', 'Q1.emitter', 'R3.1')];
    const board = [net('N1', 'Q1.B', 'R1.2'), net('N2', 'Q1.C', 'R2.1'), net('N3', 'Q1.E', 'R3.1')];
    expect(compareNetlists(schematic, board).matched).toBe(3);
  });

  test('IC のピンがたまたま A という名前でも、ほかのピンが表に無ければ読み替えない', () => {
    const schematic = [net('N1', 'U1.A', 'R1.1'), net('N2', 'U1.Y', 'R2.1')];
    const board = [net('N1', 'U1.A', 'R1.1'), net('N2', 'U1.Y', 'R2.1')];
    expect(compareNetlists(schematic, board).ok).toBe(true);
  });

  test('1a 1b 2a 2b は読み替えない (スイッチとコイルを名前で見分けられない)', () => {
    const schematic = [net('N1', 'SW1.1', 'R1.1'), net('N2', 'SW1.2', 'R2.1')];
    const board = [net('N1', 'SW1.1a', 'SW1.1b', 'R1.1'), net('N2', 'SW1.2a', 'SW1.2b', 'R2.1')];
    const result = compareNetlists(schematic, board);
    expect(result.unnamed).toEqual([{ part: 'SW1', base: ['1', '2'], here: ['1a', '1b', '2a', '2b'] }]);
    expect(result.complete).toBe(false);
    // same でピンを教えれば比べられる。2 本を 1 本に読ませるとネットも束ねる。
    const told = compareNetlists(schematic, board, { same: ['SW1.1=SW1.1a', 'SW1.1=SW1.1b', 'SW1.2=SW1.2a', 'SW1.2=SW1.2b'] });
    expect(told.ok).toBe(true);
    expect(told.matched).toBe(2);
  });
});

describe('入れ替わった 2 端子部品', () => {
  test('どちらの図も 1 2 と呼ぶ部品の 2 本が逆なら、合わない所ではなく入れ替わりとして返す', () => {
    const flippedResistor = [net('N1', 'R1.2', 'V1.+'), net('N2', 'R1.1', 'D1.1'), net('N3', 'D1.2', 'V1.-')];
    const result = compareNetlists(SCHEMATIC, flippedResistor);
    expect(result.mismatches).toEqual([]);
    expect(result.flipped).toEqual(['R1']);
    // 向きのある部品かもしれないので、合ったとは言わない。
    expect(result.ok).toBe(false);
  });

  test('隣り合う 2 つが両方とも逆でも、両方を入れ替わりとして返す', () => {
    const both = [net('N1', 'R1.2', 'V1.+'), net('N2', 'R1.1', 'D1.2'), net('N3', 'D1.1', 'V1.-')];
    const result = compareNetlists(SCHEMATIC, both);
    expect(result.flipped).toEqual(['D1', 'R1']);
    expect(result.mismatches).toEqual([]);
  });

  test('つなぎ忘れを、入れ替わりと取り違えない', () => {
    const cut = [net('N1', 'R1.1', 'V1.+'), net('N2', 'R1.2'), net('N4', 'D1.1'), net('N3', 'D1.2', 'V1.-')];
    expect(compareNetlists(SCHEMATIC, cut).flipped).toEqual([]);
  });
});

describe('切り替えスイッチを 2 端子のスイッチとして使った図', () => {
  const base = [net('VCC', 'V1.1', 'SW1.1'), net('N1', 'SW1.2', 'R1.1'), net('GND', 'R1.2', 'V1.2')];
  const wired = (feed: string, open: string): ComparedNet[] =>
    [net('+t', 'V1.+', feed), net('N1', 'SW1.C', 'R1.1'), net('N2', open), net('-t', 'R1.2', 'V1.-')];

  test('片側の接点だけが空いていれば、どちらの側を使っても同じ回路', () => {
    for (const [feed, open] of [['SW1.1', 'SW1.2'], ['SW1.2', 'SW1.1']] as const) {
      const result = compareNetlists(base, wired(feed, open));
      expect(result.ok).toBe(true);
      expect(result.complete).toBe(true);
      expect(result.spare).toEqual([open]);
    }
  });

  test('共通から給電しても、基準の側が切り替えスイッチでも同じ', () => {
    const here = [net('+t', 'V1.+', 'SW1.C'), net('N1', 'SW1.1', 'R1.1'), net('N2', 'SW1.2'), net('-t', 'R1.2', 'V1.-')];
    expect(compareNetlists(base, here).ok).toBe(true);
    expect(compareNetlists(here, base).ok).toBe(true);
  });

  test('両方の接点に何かがつながっていれば、読み替えない', () => {
    const here = [net('+t', 'V1.+', 'SW1.1'), net('N1', 'SW1.C', 'R1.1'), net('-t', 'R1.2', 'V1.-', 'SW1.2')];
    const result = compareNetlists(base, here);
    expect(result.ok).toBe(false);
    expect(result.spare).toEqual([]);
  });

  test('つなぎ忘れは、読み替えても合わない所として残る', () => {
    const here = [net('+t', 'V1.+', 'SW1.1'), net('N1', 'SW1.C'), net('N3', 'R1.1'), net('N2', 'SW1.2'), net('-t', 'R1.2', 'V1.-')];
    expect(compareNetlists(base, here).ok).toBe(false);
  });
});

describe('same', () => {
  test('部品の名前が違うときは same で教える', () => {
    const board = [net('N1', 'R1.1', 'PS.+'), net('N2', 'R1.2', 'D1.1'), net('N3', 'D1.2', 'PS.-')];
    expect(compareNetlists(SCHEMATIC, board).onlyHere).toEqual([{ part: 'PS', pins: ['+', '-'] }]);
    const told = compareNetlists(SCHEMATIC, board, { same: ['V1=PS'] });
    expect(told.onlyHere).toEqual([]);
    expect(told.matched).toBe(3);
  });

  test('ピンの名前が違うときは same でピンを教える', () => {
    const schematic = [net('VCC', 'U1.+Vs', 'C1.1'), net('OUT', 'U1.Vout', 'R1.1'), net('GND', 'U1.GND', 'C1.2')];
    const board = [net('N1', 'U1.1', 'C1.1'), net('N2', 'U1.2', 'R1.1'), net('N3', 'U1.3', 'C1.2')];
    expect(compareNetlists(schematic, board).unnamed).toHaveLength(1);
    const told = compareNetlists(schematic, board, { same: ['U1.+Vs=U1.1', 'U1.Vout=U1.2', 'U1.GND=U1.3'] });
    expect(told.ok).toBe(true);
    expect(told.complete).toBe(true);
  });

  test('部品の名前もピンの名前も違うときは、部品とピンの両方を教えてよい (部品の行を「使わなかった」と言わない)', () => {
    const board = [net('N1', 'R1.1', 'PS.+'), net('N2', 'R1.2', 'D1.1'), net('N3', 'D1.2', 'PS.-')];
    const told = compareNetlists(SCHEMATIC, board, { same: ['V1=PS', 'V1.1=PS.+', 'V1.2=PS.-'] });
    expect(told.unused).toEqual([]);
    expect(told.onlyHere).toEqual([]);
    expect(told.matched).toBe(3);
    // ピンだけ教えても、部品だけ教えても同じ。
    expect(compareNetlists(SCHEMATIC, board, { same: ['V1.1=PS.+', 'V1.2=PS.-'] }).unused).toEqual([]);
    expect(compareNetlists(SCHEMATIC, board, { same: ['V1=PS'] }).unused).toEqual([]);
  });

  test('ピンの右を基準の部品の名前で書いたら、この図での書き方を添える', () => {
    const board = [net('N1', 'R1.1', 'PS.+'), net('N2', 'R1.2', 'D1.1'), net('N3', 'D1.2', 'PS.-')];
    const { unused } = compareNetlists(SCHEMATIC, board, { same: ['V1=PS', 'V1.1=V1.+'] });
    expect(unused).toEqual(['V1.1=V1.+: この図に V1.+ というピンがありません (右はこの図での名前で書きます: V1.1=PS.+)']);
  });

  test('読めない行と、当たらなかった行は、理由を添えて返す', () => {
    const result = compareNetlists(SCHEMATIC, BOARD, { same: ['V1', 'U9=MCU', 'R1=D1.1', 'U1.OUT=U1.3', 'X1=R1'] });
    expect(result.unused).toHaveLength(5);
    const said = result.unused.join('\n');
    expect(said).toContain('V1: 「基準の名前=この図の名前」の形で書きます');
    expect(said).toContain('R1=D1.1: 部品どうし');
    expect(said).toContain('U9=MCU: この図に MCU という部品がありません');
    expect(said).toContain('U1.OUT=U1.3: この図に U1.3 というピンがありません');
    expect(said).toContain('X1=R1: 基準の図に X1 という部品がありません');
  });
});

describe('comparisonLines', () => {
  test('1 行目が結論。合わない所は基準とこの図の組を並べる', () => {
    const cut = [net('N1', 'R1.1', 'V1.+'), net('N2', 'R1.2'), net('N4', 'D1.1'), net('N3', 'D1.2', 'V1.-')];
    const lines = comparisonLines('回路図', '基板図', compareNetlists(SCHEMATIC, cut));
    expect(lines[0]).toBe('基板図 を 回路図 と突き合わせました: 合わない所が 1 つあります (合ったネット 2)');
    expect(lines).toContain('    基準  : { R1.2, D1.1 }');
    expect(lines).toContain('    この図: { R1.2 } と { D1.1 }');
  });

  test('記号とラベルしか外していなければ「同じ回路です」と言う', () => {
    const lines = comparisonLines('回路図', '基板図', compareNetlists(SCHEMATIC, BOARD));
    expect(lines[0]).toContain('同じ回路です');
    expect(lines).toContain('  基準にしか無いので比べなかった部品: G1');
    expect(lines.join('\n')).not.toContain('same');
  });

  test('比べ残しがあれば「同じ回路です」とは言わない', () => {
    const board = [net('N1', 'R1.1', 'PS.+'), net('N2', 'R1.2', 'D1.1'), net('N3', 'D1.2', 'PS.-')];
    const lines = comparisonLines('回路図', '基板図', compareNetlists(SCHEMATIC, board));
    expect(lines[0]).toContain('比べた所は合いました。比べなかった物があります');
    expect(lines).toContain('  基準にしか無いので比べなかった部品: G1, V1 (1 2)');
    expect(lines).toContain('  この図にしか無いので比べなかった部品: PS (+ -)');
    expect(lines.join('\n')).toContain('same で教えると比べられます');
  });

  test('比べられるネットが無ければ、そう言う', () => {
    const lines = comparisonLines('回路図', '基板図', compareNetlists(SCHEMATIC, [net('N1', 'X1.1', 'X2.1')]));
    expect(lines[0]).toContain('比べられるネットがありませんでした');
  });

  test('長い並びは頭の 12 個だけ出して、残りは数で言う (結果は切らない)', () => {
    const pins = Array.from({ length: 20 }, (_, index) => `GP${index}`);
    const board = [...BOARD, ...pins.map((pin, index) => ({ name: `X${index}`, refs: [`MCU.${pin}`] }))];
    const result = compareNetlists(SCHEMATIC, board);
    expect(result.onlyHere).toEqual([{ part: 'MCU', pins: expect.arrayContaining(pins) as string[] }]);
    const line = comparisonLines('基準', 'この図', result).find((one) => one.includes('この図にしか無い'));
    expect(line).toMatch(/MCU \(GP0 GP1 .* ほか 8 本\)$/);
  });
});
