import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { SUBCKT_LIMITS, readGivenSubckt } from './givenSubckt.ts';

/** 渡された `.subckt`。**字がそのままネットリストに届かない**ことと、黙って別の回路にしないことを見る。 */

const read = (text: string, name = 'X1'): string => {
  const result = readGivenSubckt(name, text);
  return result.ok ? [...result.subckt.body, ...result.subckt.extra].join('\n') : `断る: ${result.message}`;
};
const inside = (...rows: readonly string[]): string => ['.subckt X1 a b c', ...rows, '.ends'].join('\n');

describe('断る', () => {
  test.each([
    ['.control', inside('R1 a b 1', '.control', 'shell id', '.endc'), /3 行目: \.control/],
    ['.include', inside('.include /etc/passwd', 'R1 a b 1'), /2 行目: \.include/],
    ['.lib', `.lib "a.lib" x\n${inside('R1 a b 1')}`, /1 行目: \.lib/],
    ['.global', inside('.global vcc', 'R1 a b 1'), /\.global/],
    ['.end', `${inside('R1 a b 1')}\n.end`, /\.end は/],
    ['外のプログラムを起こす種類', inside('A1 [a] [b] p', '.model p d_process (process_file=/bin/sh)'), /^断る: 3 行目: \.model p/],
    ['ファイルを読む種類', inside('R1 a b 1', '.model p filesource (file=/etc/passwd)'), /filesource/],
    ['コードモデルの素子', inside('A1 a b p'), /コードモデル/],
    ['式の素子', inside('B1 a b V=v(a)'), /式で書く素子/],
    ['VALUE=', inside('E1 a b VALUE={V(a,b)*2}'), /式と字の値/],
    ['VALUE= (括弧なし)', inside('E1 a b VALUE=1'), /式なので/],
    ['TABLE', inside('G1 a b TABLE 1 2'), /式なので/],
    ['値の式', inside('.param x=2', 'R1 a b {x*2}'), /式と字の値/],
    ['決めていない名前', inside('R1 a b {x}'), /式と字の値/],
    ['引用符', inside('R1 a b "1"'), /式と字の値/],
    ['.param の式', inside('.param x=2 y={x+1}', 'R1 a b {x}'), /名前=数/],
    ['知らない頭の字', inside('T1 a b c 0 z0=50 td=1n'), /知らない素子/],
    ['数でない値', inside('R1 a b RMOD'), /数ではありません/],
    ['知らない鍵', inside('R1 a b 1 foo=2'), /読めません/],
    ['中のモデルの知らない鍵', inside('D1 a b DX', '.model DX D(IS=1n FOO=1)'), /FOO/],
    ['モデルが無い', inside('D1 a b DX'), /モデルが見つかりません.*DX/],
    ['種類の違うモデル', inside('Q1 a b c DX', '.model DX D(IS=1n)'), /NPN \/ PNP のモデルが見つかりません/],
    ['時刻で動く電源', inside('V1 a b PULSE(0 1 0 1n 1n 1u 2u)'), /直流の数/],
    ['無い電圧源を見る', inside('F1 a b VX 1', 'R1 a b 1'), /VX/],
    ['コイルでない物の結合', inside('R1 a b 1', 'R2 b c 1', 'K1 R1 R2 0.9'), /コイル/],
    ['無い下請け', inside('X2 a b SUB'), /SUB/],
    ['下請けに値を渡す', inside('X2 a b SUB PARAMS: R=1'), /PARAMS/],
    ['下請けの足の数', `${inside('X2 a b S')}\n.subckt S p\nR1 p 0 1\n.ends`, /足は 1 本/],
    ['自分を呼ぶ', inside('X2 a b c X1'), /自分を呼んで/],
    ['回って呼ぶ', '.subckt X1 a b\nX2 a b S\n.ends\n.subckt S a b\nX2 a b X1\n.ends', /自分を呼んで/],
    ['終わりが無い', '.subckt X1 a b\nR1 a b 1', /\.ends がありません/],
    ['中の .subckt', inside('.subckt S a b', 'R1 a b 1', '.ends'), /\.subckt の中の/],
    ['外の素子', `${inside('R1 a b 1')}\nR9 a b 1`, /外に素子/],
    ['同じ素子が 2 つ', inside('R1 a b 1', 'r1 b c 1'), /2 つあります/],
    ['0 の足', '.subckt X1 a 0\nR1 a 0 1\n.ends', /足の名前にできません/],
    ['空', inside(), /空です/],
    ['暗号化', inside('$CDNENCSTART', 'abc', '$CDNENCFINISH'), /暗号化/],
    ['始まりの +', '+ R1\n.subckt X1 a b\n.ends', /続ける文がありません/],
    ['使わない定義の中も読む', `${inside('R1 a b 1')}\n.subckt S a b\nB1 a b V=1\n.ends`, /5 行目: b?B1|5 行目: 式/i],
    ['負の Vh', inside('S1 a b c 0 SM', '.model SM SW(Vt=1 Vh=-1)'), /負の Vh/],
    ['長すぎる', inside(`* ${'x'.repeat(SUBCKT_LIMITS.chars)}`, 'R1 a b 1'), /長すぎます/],
  ])('%s', (_, text, reason) => {
    const said = read(text);
    expect(said).toMatch(/^断る: /);
    expect(said).toMatch(reason);
  });

  test('入れ子で素子が増える字は、広げる前に断る (10 個ずつ 6 段で 100 万個)', () => {
    const calls = (name: string): string[] => Array.from({ length: 10 }, (_, index) => `X${index} a b ${name}`);
    const levels = Array.from({ length: 6 }, (_, index) => [`.subckt L${index} a b`, ...(index === 5 ? ['R1 a b 1'] : calls(`L${index + 1}`)), '.ends'].join('\n'));
    const start = Date.now();
    expect(read(levels.join('\n'), 'L0')).toMatch(/素子が多すぎます/);
    expect(Date.now() - start).toBeLessThan(500);
  });

  test('深すぎる入れ子', () => {
    const levels = Array.from({ length: 12 }, (_, index) => `.subckt L${index} a b\n${index === 11 ? 'R1 a b 1' : `X1 a b L${index + 1}`}\n.ends`);
    expect(read(levels.join('\n'), 'L0')).toMatch(/深すぎます/);
  });

  test('何本もあって、どれか決まらない', () => {
    expect(read('.subckt A a b\nR1 a b 1\n.ends\n.subckt B a b\nR1 a b 1\n.ends')).toMatch(/A \/ B/);
  });
});

describe('読んで組み直す', () => {
  test('節点・素子・モデルの名前を付け直し、数だけを残す。注釈・続きの行・.param・大文字と小文字も読む', () => {
    expect(read([
      '* 見出し', '.SUBCKT x1 IN out Gnd2 PARAMS: RX=2k', '.param k1=3', 'r_secret IN mid {RX} TC=1m,2u ; 注釈', 'Cc MID', '+ 0 10pF', 'D9 mid OUT dsecret 2 OFF',
      'V7 out Gnd2 DC 1.5', 'F1 IN 0 v7 {K1}', '.model DSECRET D(IS=1n mfg=ACME)', '.ends x1',
    ].join('\n'))).toBe([
      'R__1 p1 n5 2000 TC1=0.001 TC2=0.000002', 'C__2 n5 0 1e-11', 'D__3 n5 p2 GX_%_M1 2 OFF', 'V__4 p2 p3 DC 1.5', 'F__5 p1 0 V__4 3', '.model GX_%_M1 D (IS=1e-9)',
    ].join('\n'));
  });

  test('POLY は、係数の並びのとおりの多項式にする', () => {
    expect(read(inside('E1 a 0 POLY(1) (b,c) 1 2 3'))).toBe('BE__1 p1 0 V=(1)+(2)*v(p2,p3)+(3)*v(p2,p3)*v(p2,p3)');
    // 入力が 2 つのときの並びは 1・x1・x2・x1²・x1x2・x2²。
    expect(read(inside('G1 a 0 POLY(2) (b,0) (0,c) 0 0 0 0 5 6'))).toBe('BG__1 p1 0 I=(5)*v(p2)*(-v(p3))+(6)*(-v(p3))*(-v(p3))');
    // 入力も係数も 1 つなら、1 次の係数。
    expect(read(inside('V1 a b 0', 'H1 c 0 POLY(1) V1 7'))).toContain('BH__2 p3 0 V=(7)*i(V__1)');
  });

  test('下請けは名前を付け直して並べ、使わないモデルは書かない', () => {
    expect(read(`${inside('X2 a c S')}\n.subckt S p q\nR1 p q 1k\nD1 p q DU\n.ends\n.model DU D(IS=1n)\n.model DN D(IS=2n)`)).toBe([
      'X__1 p1 p3 GX_%_S1', '.model GX_%_M1 D (IS=1e-9)', '.subckt GX_%_S1 p1 p2', 'R__1 p1 p2 1000', 'D__2 p1 p2 GX_%_M1', '.ends',
    ].join('\n'));
  });

  test('VDMOS は 3 本足で書く。広げた後の素子の数と、直流でつながる足を覚える', () => {
    const text = '.subckt X1 d g s\nM1 d g1 s s MX\nRG g g1 3\nX2 d s S\n.model MX VDMOS(Vto=2 Kp=10)\n.ends\n.subckt S a b\nR1 a b 1meg\nR2 b 0 1\n.ends';
    expect(read(text)).toContain('M__1 p1 n5 p3 GX_%_M1');
    expect(readGivenSubckt('X1', text)).toMatchObject({ ok: true, subckt: { elements: 4, conducts: [[-1, 0], [-1, 2]] } });
  });
});

describe('図の部品につなぐ', () => {
  const pin = (number: string, name: string, x: number): string => `(pin passive line (at ${x} 0 0) (length 2.54) (name "${name}") (number "${number}"))`;
  const UJT = `(kicad_symbol_lib (symbol "Q_NUJT_BEB" (symbol "Q_NUJT_BEB_1_1" ${pin('1', 'B2', 0)} ${pin('2', 'E', 5.08)} ${pin('3', 'B1', 10.16)})))`;
  const cards: CardTable = { ...EMPTY_CARD_TABLE, kicad: { 'Device/Q_NUJT_BEB': { text: UJT } } };
  const body = (pins: string): string => { const [e, b1, b2] = pins.split(' '); return `.subckt 2N2646 ${pins}\nR1 ${e} ${b1} 1k\nR2 ${b2} ${b1} 2k\n.ends`; };
  const figure = (spice: string, wires = ['Q1.B1 -- 1,9']): string => [
    'parts:', '  V1: vsource 1,1 1,9 12', '  R1: resistor 3,1 3,4 1k', '  Q1: kicad 6,5 Device/Q_NUJT_BEB 2N2646', '  G1: ground 1,9',
    'wires:', '  - 1,1 -- 3,1 -- Q1.B2', '  - 3,4 -- Q1.E', ...wires.map((wire) => `  - ${wire}`), 'spice:', '  analysis: op', ...(spice === '' ? [] : [`  Q1: ${spice}`]), '',
  ].join('\n');
  const run = (source: string, text: string, subcircuits = true) => {
    const { errors, spice } = compileCircuit(source, { spice: true, subcircuits, cards, models: { '2N2646': text } });
    return { said: [...errors, ...spice?.refused ?? []].map(({ message }) => message).join('\n'), notes: (spice?.assumed ?? []).map(({ message }) => message).join('\n'), line: spice?.deck?.split('\n').find((row) => row.startsWith('X')) };
  };

  test('足の名前が図のピンと同じなら、並びが違っても名前で結ぶ', () => {
    const { said, notes, line } = run(figure(''), body('E B1 B2'));
    expect(said).toBe('');
    expect(line).toMatch(/^X_Q1 (\S+) 0 (\S+) G_S1_2N2646$/);
    expect(notes).toContain('E=E・B1=B1・B2=B2');
  });

  test('番号だけの足は、図の番号と合って見えても結ばない。nodes= の並びで結ぶ', () => {
    const refused = run(figure(''), body('1 2 3'));
    expect(refused.line).toBeUndefined();
    expect(refused.said).toMatch(/決まりません.*nodes=.*1 \/ 2 \/ 3.*図のピン: .*E/);
    const named = run(figure('nodes=E,B1,B2'), body('1 2 3'));
    expect(named.line).toBe(run(figure(''), body('E B1 B2')).line);
    expect(named.notes).toContain('1=E・2=B1・3=B2');
  });

  test.each([
    ['本数が違う', 'nodes=E,B1', /2 本ですが.*3 本/], ['無いピン', 'nodes=E,B1,B9', /B9/], ['同じピンが 2 度', 'nodes=E,B1,B1', /2 度/], ['書き方', 'nodes=E,,B1', /コンマで並べます/],
  ])('nodes= の誤り: %s', (_, spice, reason) => expect(run(figure(spice), body('1 2 3')).said).toMatch(reason));

  test('つながっていないピンは断る', () => expect(run(figure('', []), body('E B1 B2')).said).toMatch(/つながっていないピン.*B1/));

  test('頼まれなければ受けず、どこなら受けるかを言う', () => expect(run(figure(''), body('E B1 B2'), false).said).toMatch(/models の 2N2646: \.subckt は、ここでは受け取れません.*手元版/));

  test('書かれた字は、組んだネットリストのどこにも残らない', () => {
    const { spice } = compileCircuit(figure(''), { spice: true, subcircuits: true, cards, models: { '2N2646': '.subckt 2N2646 E B1 B2\nRevil E B1 1k\nRb B2 hidden_node 1k\nDx hidden_node B1 dsecret\n.model dsecret D(IS=1n)\n.ends' } });
    expect(spice?.deck).not.toMatch(/evil|hidden|secret/i);
  });

  test('組み込みの種類 (nmos) にも当てられる。2 本足には当てない', () => {
    const source = (part: string): string => `parts:\n  V1: vsource 1,1 1,9 5\n  ${part}\n  G1: ground 1,9\nwires:\n${part.includes('nmos') ? '  - 1,1 -- Q1.D\n  - 1,1 -- Q1.G\n  - Q1.S -- 1,9' : '  - 1,1 -- 5,1\n  - 5,9 -- 1,9'}\nspice:\n  analysis: op\n`;
    const models = { FET1: '.subckt FET1 D G S\nR1 D S 1k\nR2 G S 1meg\n.ends' };
    expect(compileCircuit(source('Q1: nmos 5,5 FET1'), { spice: true, subcircuits: true, models }).spice?.deck).toMatch(/^X_Q1 (\S+) \1 0 G_S1_FET1$/m);
    expect(compileCircuit(source('D1: diode 5,1 5,9 FET1'), { spice: true, subcircuits: true, models }).spice?.refused.map(({ message }) => message).join()).toMatch(/2 本足/);
  });
});
