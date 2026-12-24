import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkDocument } from './check.ts';
import { pinRowsOf } from './pins.ts';
import { tipsOf, withPitch } from './tips.ts';

const LOOSE = [
  'parts:', '  B1: battery 1,1 1,4 9V', '  S1: switch 1,1 4,1', '  R1: resistor 4,1 7,1 1k', '  D1: led 7,1 7,4 red', '  G1: ground 1,4',
  'wires:', '  - 1,4 -- 7,4', 'style:', '  grid: on',
].join('\n');

const QUICKSTART = readFileSync(new URL('../../../circuit-fence/docs/00-quickstart.md', import.meta.url), 'utf8');

describe('見やすくする助言', () => {
  it('電池の電源・空きすぎ・升目の消し忘れを、書き替え方まで言う', () => {
    const tips = tipsOf(LOOSE).join('\n');
    expect(tips).toContain('VCC: vcc 1,1 9V');
    expect(tips).toContain('G: ground 1,4');
    expect(tips).toMatch(/pitch: 1\.[246] を書/);
    expect(tips).toContain('grid を消します');
  });

  it('勧めた pitch を書いて直すと、空きすぎとは言わなくなる', () => {
    const pitch = /pitch: (1\.\d) を書くと詰まります/.exec(tipsOf(LOOSE).join('\n'))?.[1];
    expect(pitch).toBeDefined();
    expect(tipsOf(withPitch(LOOSE, Number(pitch)) ?? '').join('\n')).not.toContain('空きすぎ');
  });

  it('ピンの多い IC は、胴の大きさの分を空きすぎと言わない', () => {
    const one = 'parts:\n  U1: ic 5,5 74HC4040\n  C1: port 2,5 in\n  O1: port 8,3.5 out\nstyle:\n  pitch: 1.2';
    expect(tipsOf(one)).toEqual([]);
  });

  it('読めない図には何も言わない', () => {
    expect(tipsOf('parts: [')).toEqual([]);
  });
});

describe('pitch の書き替え', () => {
  it('あれば替え、style: があれば足し、無ければ節ごと足す', () => {
    expect(withPitch('style:\n  pitch: 2', 1.2)).toBe('style:\n  pitch: 1.2');
    expect(withPitch('style:\n  grid: on', 1.2)).toBe('style:\n  pitch: 1.2\n  grid: on');
    expect(withPitch('parts: {}', 1.2)).toBe('parts: {}\nstyle:\n  pitch: 1.2\n');
    expect(withPitch('style: { grid: on }', 1.2)).toBeNull();
  });
});

describe('ピンの番地', () => {
  it('答えた番地から引いた線は、まっすぐピンに届く', () => {
    const parts = 'parts:\n  U1: ic 5,5 74HC4040\n  P1: port 2,5 in';
    const clk = pinRowsOf(parts).find(({ part }) => part === 'U1')?.pins.find(({ name }) => name === 'CLK');
    expect(clk).toMatchObject({ side: 'left', exact: true });
    expect(clk?.at.split(',')[1]).toBe('5');
  });
});

const said = (source: string): string[] =>
  checkDocument({ whole: false, name: 'x.md', markdown: ['```circuit', source, '```'].join('\n') }).report.figures.flatMap(({ doubts }) => doubts);

describe('動かないかもしれない所', () => {
  const chip = (wires: string[]): string => ['parts:', '  U1: ic 9,8 NE555', '  G1: ground 9,9.5', '  V1: vcc 9,4 5V', 'wires:', ...wires, 'style:', '  pitch: 1.2'].join('\n');

  it('GND の記号がピンに触れているだけの IC を、直す行つきで言う', () => {
    const doubts = said(chip(['  - 9,4 -- U1.VCC']));
    expect(doubts).toHaveLength(1);
    expect(doubts[0]).toContain('U1.GND がどこにもつながっていません');
    expect(doubts[0]).toContain('- U1.GND -- 9,10.5');
    expect(said(chip(['  - 9,4 -- U1.VCC', '  - U1.GND -- 9,10.5 -- 9,9.5']))).toEqual([]);
  });

  it('配線していない箱 (形を見せるだけの図) には言わない', () => {
    expect(said('parts:\n  U1: ic 9,8 NE555')).toEqual([]);
  });

  it('配線で短絡した部品を、どのネットかまで言い、まだ完成ではないと締める', () => {
    const source = 'parts:\n  V1: vcc 1,1 5V\n  R1: resistor 1,1 1,3 330\n  C1: capacitor 1,3 1,5 10u\n  G1: ground 1,5\nwires:\n  - 1,3 -- 3,3 -- 3,5 -- 1,5';
    expect(said(source)[0]).toMatch(/^C1 が配線で短絡しています \(両端がネット GND: .*R1\.2/);
    const { text } = checkDocument({ whole: false, name: 'x.md', markdown: ['```circuit', source, '```'].join('\n') });
    expect(text).toContain('まだ完成ではありません');
    expect(text).not.toContain('直す所はありません');
  });

  it('抵抗を共用する並列の LED を言い、1 本ずつあれば言わない', () => {
    const shared = ['parts:', '  V1: vcc 1,1 5V', '  R1: resistor 1,1 1,3 150', '  D1: led 1,3 1,5 red', '  D2: led 3,3 3,5 red', '  G1: ground 1,5', 'wires:', '  - 1,3 -- 3,3', '  - 1,5 -- 3,5'];
    expect(said(shared.join('\n'))[0]).toContain('D1 と D2 が並列');
    const each = ['parts:', '  V1: vcc 1,1 5V', '  R1: resistor 1,1 1,3 330', '  R2: resistor 3,1 3,3 330', '  D1: led 1,3 1,5 red', '  D2: led 3,3 3,5 red', '  G1: ground 1,5', 'wires:', '  - 1,1 -- 3,1', '  - 1,5 -- 3,5'];
    expect(said(each.join('\n'))).toEqual([]);
  });

  // ベンチマークのトランジスタの題で、AI がこの形を完成とした。LED からの線が Q1 の上を通って、エミッタの線に重なる。
  const lamp = (toCollector: string): string => ['parts:', '  V1: vcc 4,1 5V', '  R1: resistor 4,1 4,3 300', '  D1: led 4,3 4,5 red', '  Q1: npn 7,4 2SC1815',
    '  G1: ground 7,6', 'wires:', `  - ${toCollector}`, '  - Q1.E -- 7,6'].join('\n');

  it('ネットの違う 2 本が同じ道に重なる所を、どのネットかまで言い、完成とは言わない', () => {
    const source = lamp('4,5 -| 7,3.45 -- Q1.C');
    const doubts = said(source);
    expect(doubts).toHaveLength(1);
    expect(doubts[0]).toMatch(/^wire\(4,5-7,3\.45\).* と wire\(Q1\.emitter-7,6\).*が同じ道に重なっています/);
    expect(doubts[0]).toContain('GND');
    const { text } = checkDocument({ whole: false, name: 'x.md', markdown: ['```circuit', source, '```'].join('\n') });
    expect(text).toContain('まだ完成ではありません');
  });

  it('離して引いた線と、同じネットの線の重なりには言わない', () => {
    expect(said(lamp('4,5 -| 5.5,3 -| 7,3.2 -- Q1.C'))).toEqual([]);
    expect(said('parts:\n  R1: resistor 1,1 1,3 1k\n  R2: resistor 7,1 7,3 1k\nwires:\n  - 1,3 -- 5,3\n  - 3,3 -- 7,3')).toEqual([]);
  });
});

describe('はじめの 1 枚', () => {
  it('見本は 2 枚とも、直す所が 1 つも無い', () => {
    const { text } = checkDocument({ whole: false, name: '00-quickstart.md', markdown: QUICKSTART });
    expect(text).toContain('図 2 枚を確かめました');
    expect(text).toContain('直す所はありません。');
    expect(text).not.toContain('見やすくする助言');
  });
});
