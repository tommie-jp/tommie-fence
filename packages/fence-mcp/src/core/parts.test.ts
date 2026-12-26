import { describe, expect, it } from 'vitest';
import { parts } from './parts.ts';

const ask = (query: string) => parts({ query }).report;
const first = (query: string): string | undefined => ask(query).parts[0]?.models[0];

describe('fence_parts の型番の引き方', () => {
  it.each(['NE555', 'ne 555', 'NE-555', 'ＮＥ５５５', 'NE555 IC'])('「%s」で NE555 が先頭に出る', (query) => {
    expect(first(query)).toBe('NE555');
  });

  it('表に無い末尾の字を外して引いたら、そう言う', () => {
    const report = ask('LM358DR');
    expect(report.parts[0]?.models[0]).toBe('LM358');
    expect(report.notes.join('\n')).toContain('LM358DR');
  });

  it('74 シリーズは、族が違っても番号で引ける', () => {
    expect(first('74LS14')).toBe('74HC14');
    expect(first('SN74HCT595N')).toBe('74HC595');
  });

  it('その族のカードがあれば、近い物ではなくそのものを答える', () => {
    expect(first('74LS04')).toBe('74LS04');
    expect(first('SN74LS02N')).toBe('74LS02');
  });

  it('末尾の L は胴の違う別の品なので、同じ物として答えない', () => {
    expect(ask('LM317L').total).toBe(0);
  });

  it('途中まで合う型番は、そのものではないと言う', () => {
    expect(ask('2SC181').notes.join('\n')).toContain('表に無く');
  });

  it.each(['XYZ123', 'LM9999', '74HC99999', 'LM3580'])('無い型番「%s」は無いと言う', (query) => {
    expect(ask(query)).toMatchObject({ total: 0, kinds: [] });
  });
});

describe('fence_parts の言葉の引き方', () => {
  it('英語でも引ける', () => {
    expect(ask('op-amp').parts.every(({ role }) => role.includes('オペアンプ'))).toBe(true);
    expect(ask('NOR gate').parts.every(({ role }) => role.includes('NOR'))).toBe(true);
    expect(ask('transistor').parts.every(({ kind }) => kind === 'transistor')).toBe(true);
  });

  it('表に無い言葉は外して探し、外したと言う', () => {
    const report = ask('low-cost dual op amp');
    expect(report.parts[0]?.models[0]).toBe('LM358');
    expect(report.notes.join('\n')).toContain('low-cost');
  });

  it('型番の表に載らない部品は、種類の名前の写せる 1 行を返す', () => {
    expect(ask('LED red').kinds).toEqual([expect.objectContaining({ type: 'led', circuit: 'D1: led 3,1 3,3 red', breadboard: 'D1: led e5 e9 red' })]);
    expect(ask('1N4007').kinds[0]?.circuit).toBe('D1: diode 3,1 3,3 1N4007');
    expect(ask('電解コンデンサー').kinds[0]?.type).toBe('ecap');
    expect(parts({ query: 'resistor' }).text).toContain('R1: resistor 3,1 3,3 10k');
  });

  it('種類の名前と型番を一緒に書いたら、型番の付いた行だけを返す。違う型番は別の行', () => {
    expect(ask('diode 1N4007').kinds.map(({ circuit }) => circuit)).toEqual(['D1: diode 3,1 3,3 1N4007']);
    expect(ask('1N4007 1N4148').kinds.map(({ circuit }) => circuit)).toEqual(['D1: diode 3,1 3,3 1N4007', 'D1: diode 3,1 3,3 1N4148']);
  });

  it.each(['5V regulator', '3.3V レギュレーター'])('「%s」は、値を外して表の部品を返す', (query) => {
    const { report, text } = parts({ query });
    expect(report.parts.length).toBeGreaterThan(0);
    expect(report.parts.every(({ role }) => /レギュレータ/.test(role))).toBe(true);
    expect(text).not.toContain('表には載らない');
  });

  it('表に行がある種類なら、型番が無くても「表には載らない部品」とは言わない', () => {
    const { report, text } = parts({ query: 'XYZ123 regulator' });
    expect(report.total).toBe(0);
    expect(text).toContain('当たる型番は表にありません');
    expect(text).not.toContain('表には載らない');
  });
});

describe('似た種類の選び方 (note)', () => {
  it('種類の行に note を添え、言葉の設定に合わせる', () => {
    const ja = parts({ query: 'イヤホン' });
    expect(ja.text).toContain('  note: コイル型で低インピーダンス');
    expect(ja.report.kinds[0]?.note).toContain('earphone-crystal');
    expect(parts({ query: 'earphone' }, undefined, 'en').text).toContain('  note: Moving-coil, low impedance');
  });

  it('迷わない種類には付けない', () => {
    const { text, report } = parts({ query: 'resistor' });
    expect(text).not.toContain('note:');
    expect(report.kinds[0]?.note).toBeNull();
  });
});
