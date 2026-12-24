import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { GIVEN_LIMITS, readGivenModel, readSpiceNumber } from './givenModel.ts';

/** 渡された `.model`。**字がそのままネットリストに届かない**ことと、黙って別のモデルにしないことを見る。 */

const read = (text: string): string => {
  const result = readGivenModel('X', text);
  return result.ok ? `${result.model.kind} ${result.model.params}` : `断る: ${result.message}`;
};

describe('SPICE の数', () => {
  test.each([
    ['1M', 1e-3], ['1Meg', 1e6], ['1MEGohm', 1e6], ['4.7pF', 4.7e-12], ['10', 10], ['.5', 0.5], ['-2.1', -2.1], ['1e-14', 1e-14],
    ['2.52n', 2.52e-9], ['3K', 3e3], ['1mil', 25.4e-6], ['5V', 5], ['1E3k', 1e6], ['2u', 2e-6], ['1T', 1e12], ['1f', 1e-15],
  ])('%s は %d', (text, value) => expect(readSpiceNumber(text)).toBeCloseTo(value, 20));

  test.each(['', 'abc', '1..2', '{x}', '"a"', '1e999', '--1', '1/2', '0x10p', 'inf', 'nan'])('%s は数ではない', (text) => expect(readSpiceNumber(text)).toBeNull());
});

describe('読んで組み直す', () => {
  test('数を直し、鍵を大文字にそろえる。続きの行と注釈も読む', () => {
    expect(read('* BAS16\n.model BAS16 D(IS=2.52n RS=.568, N = 1.752 ; 注釈\n+ BV=100 $ これも\n+ CJO=4p TT=20n)')).toBe('D IS=2.52e-9 RS=0.568 N=1.752 BV=100 CJO=4e-12 TT=2e-8');
    expect(read('.MODEL q npn IS=1e-14 BF=200')).toBe('NPN IS=1e-14 BF=200');
  });

  test('メーカーの名前と定格は落として、落とした物を覚える', () => {
    const result = readGivenModel('X', '.model X D(IS=1n Iave=200m Vpk=75 mfg=OnSemi type=silicon)');
    expect(result).toMatchObject({ ok: true, model: { params: 'IS=1e-9', dropped: ['Iave', 'Vpk', 'mfg', 'type'] } });
  });

  test('VDMOS は向きを読む。書いていなければ N', () => {
    expect(readGivenModel('X', '.model X VDMOS(Rg=3 Vto=2 Kp=10)')).toMatchObject({ model: { fits: 'NMOS', params: 'NCHAN RG=3 VTO=2 KP=10' } });
    expect(readGivenModel('X', '.model X VDMOS(pchan Vto=-2 Kp=10)')).toMatchObject({ model: { fits: 'PMOS', params: 'PCHAN VTO=-2 KP=10' } });
  });
});

describe('断る', () => {
  test.each([
    ['ファイルを読む種類', '.model X filesource (file="/etc/passwd")'],
    ['外のプログラムを起こす種類', '.model X d_process (process_file="/bin/sh")'],
    ['共有ライブラリ', '.model X d_cosim (simulation="a.so")'],
    ['字の値', '.model X D(IS=1n file="/etc/passwd")'],
    ['鍵の値に式', '.model X D(IS={1n*2})'],
    ['2 つめの文', '.model X D(IS=1n)\n.include /etc/passwd'],
    ['.control', '.model X D(IS=1n)\n.control\nshell id\n.endc'],
    ['.model でない', '.include /etc/passwd'],
    ['.subckt', '.subckt X a b\nR1 a b 1\n.ends'],
    ['括弧の後ろ', '.model X D(IS=1n) .include a'],
    ['続きの行に紛れた文', '.model X D(IS=1n\n+ ) .control'],
    ['知らない鍵', '.model X D(IS=1n FOO=3)'],
    ['LTspice の理想ダイオード', '.model X D(Ron=0.1 Roff=1Meg Vfwd=0.4)'],
    ['知らない LEVEL', '.model X NMOS(LEVEL=14 VTO=2)'],
    ['整数でない LEVEL', '.model X NMOS(LEVEL=1.5 VTO=2)'],
    ['同じ鍵が 2 つ', '.model X D(IS=1n is=2n)'],
    ['空', '.model X D()'],
    ['写し', '.model X AKO:Y D(IS=1n)'],
    ['長すぎる', `.model X D(IS=1n)${' '.repeat(GIVEN_LIMITS.chars)}`],
  ])('%s', (_, text) => expect(read(text)).toMatch(/^断る: /));

  test('長い空白・長い数・同じ語の繰り返しでも、すぐ答え、文も膨らまない', () => {
    const long = (piece: string): string => `.model X D(IS=1n ${piece.repeat(Math.floor(3900 / piece.length))} `;
    const started = performance.now();
    for (let i = 0; i < 50; i += 1) for (const piece of [' ', '1', 'a', '= ', '$ ', '(', 'mfg=a ', 'N=1.', '\n+ ']) expect(read(`${long(piece)})`).length).toBeLessThan(400);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(read(`.model X D(${Array.from({ length: 300 }, (_, i) => `z${i}=1`).join(' ')})`)).toMatch(/Z7 など は/);
  });

  test('空の続きの行を並べても、すぐ答える', () => {
    const text = `.model X D(IS=1n\n${'+\n'.repeat(1900)}+ N=1)`;
    const started = performance.now();
    for (let i = 0; i < 200; i += 1) expect(read(text)).toBe('D IS=1e-9 N=1');
    expect(performance.now() - started).toBeLessThan(500);
  });

  test('落とした鍵は、綴りの大文字と小文字が違っても 1 度だけ言う', () => {
    expect(readGivenModel('X', '.model X NPN(IS=1f mfg=a MFG=b Mfg=c)')).toMatchObject({ model: { dropped: ['mfg'] } });
  });

  test('LEVEL=1 は既定なので受けて書かず、ほかの LEVEL は書く', () => {
    expect(read('.model X VDMOS(LEVEL=1 VTO=3)')).toBe('VDMOS NCHAN VTO=3');
    expect(read('.model X NMOS(LEVEL=3 VTO=3)')).toBe('NMOS LEVEL=3 VTO=3');
    expect(read('.model X VDMOS(LEVEL=2 VTO=3)')).toMatch(/^断る: LEVEL=2/);
  });

  test('知らない鍵は名前を挙げる', () => expect(read('.model X D(IS=1n Vfwd=0.4)')).toContain('VFWD'));
});

describe('図につなぐ', () => {
  const diode = (value: string): string => `parts:\n  V1: vsource 1,1 1,5 5\n  R1: resistor 1,1 5,1 1k\n  D1: diode 5,1 5,5 ${value}\n  G1: ground 1,5\nwires:\n  - 1,5 -- 5,5\nspice:\n  analysis: op\n`;
  const fet = (type: string): string => `parts:\n  V1: vsource 1,1 1,5 5\n  M1: ${type} 5,3 IRF540\n  G1: ground 1,5\nwires:\n  - 1,1 -- 5,1 -- M1.D\n  - 1,1 -- 3,1 -- M1.G\n  - M1.S -- 5,5 -- 1,5\nspice:\n  analysis: op\n`;
  const deckOf = (source: string, models?: Record<string, string>) => {
    const { spice, errors } = compileCircuit(source, { spice: true, ...(models === undefined ? {} : { models }) });
    return { deck: spice?.deck ?? null, errors: errors.map(({ message }) => message), said: [...(spice?.assumed ?? []), ...(spice?.refused ?? [])].map(({ message }) => message).join('\n') };
  };

  test('図の値と同じ名前のモデルを、標準のモデルの代わりに使う (大文字と小文字は問わない)', () => {
    const { deck, said, errors } = deckOf(diode('BAS16'), { bas16: '.model whatever D(IS=2.52n N=1.752 Iave=200m)' });
    expect(errors).toEqual([]);
    expect(deck).toContain('.model G_1_bas16 D (IS=2.52e-9 N=1.752)');
    expect(deck).toMatch(/^D_?1? .*G_1_bas16$/m);
    expect(said).toContain('渡された bas16 のモデルで回します');
    expect(said).toContain('落としました: Iave');
    expect(said).not.toContain('標準の');
  });

  test('表にある型番でも、渡されたほうを使う', () => {
    expect(deckOf(diode('1N4148'), { '1N4148': '.model a D(IS=1n)' }).deck).toContain('G_1_1N4148');
  });

  test('VDMOS はピン 3 本で書き、MOS は基板をソースにつなぐ', () => {
    expect(deckOf(fet('nmos'), { IRF540: '.model a VDMOS(Vto=3 Kp=20)' }).deck).toMatch(/^M1 \S+ \S+ 0 G_1_IRF540$/m);
    expect(deckOf(fet('nmos'), { IRF540: '.model a NMOS(Vto=3 Kp=20)' }).deck).toMatch(/^M1 \S+ \S+ 0 0 G_1_IRF540$/m);
  });

  test('記号と合わないモデルは断り、使わなかったモデルは言う', () => {
    expect(deckOf(fet('nmos'), { IRF540: '.model a VDMOS(pchan Vto=-3 Kp=20)' })).toMatchObject({ deck: null });
    expect(deckOf(diode('BAS16'), { BAT54: '.model a D(IS=1n)' }).said).toContain('models の BAT54 は、どの部品も使っていません');
  });

  test('読めないモデルが 1 つでもあれば、名前を挙げてエラーにする', () => {
    expect(deckOf(diode('BAS16'), { BAS16: '.include a' }).errors.join()).toContain('models の BAS16');
    expect(deckOf(diode('BAS16'), Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`A${i}`, '.model a D(IS=1n)']))).errors.join()).toContain('16 個まで');
  });
});
