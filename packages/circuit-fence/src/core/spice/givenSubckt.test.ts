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
    ['.lib', `.lib a.lib x\n${inside('R1 a b 1')}`, /1 行目: \.lib/],
    ['.global', inside('.global vcc', 'R1 a b 1'), /\.global/],
    ['.ic', inside('.ic v(a)=1', 'R1 a b 1'), /\.ic は/],
    ['外のプログラムを起こす種類', inside('A1 a b p', '.model p d_process (process_file=/bin/sh)'), /コードモデル/],
    ['ファイルを読む種類を使う', inside('D1 a b p', '.model p filesource (file=/etc/passwd)'), /filesource/],
    ['引用符', inside('R1 a b "1"'), /字の値/],
    ['デジタルの素子', inside('U1 inv a b'), /デジタル/],
    ['LAPLACE', inside('E1 a b LAPLACE {V(a)} = {1/(1+s)}'), /LAPLACE/],
    ['微分', inside('B1 a b V=ddt(V(a))'), /微分/],
    ['乱数', inside('.param x={rand(1)}', 'R1 a b {x}'), /乱数/],
    ['知らない関数', inside('B1 a b V=system(1)'), /知らない関数です: system/],
    ['決めていない名前', inside('R1 a b {x}'), /x という名前の数/],
    ['自分を使う .param', inside('.param x={y} y={x}', 'R1 a b {x}'), /自分の値を使って/],
    ['自分を呼ぶ .func', inside('.func f(x) {f(x)}', 'B1 a b V=f(1)'), /自分を呼んで/],
    ['0 で割る', inside('.param z=0', 'R1 a b {1/z}'), /数になりません/],
    ['方言で変わる ^', inside('B1 a b V=V(a)^V(b)'), /\^ は、方言/],
    ['つながっていない節点を式で見る', inside('B1 a b V=V(typo)', 'R1 a b 1'), /2 行目: 式の中の節点 typo/],
    ['節点の名前に式', inside('R1 {x} b 1'), /節点の名前に式/],
    ['知らない頭の字', inside('Y1 a b c 0 1'), /知らない素子/],
    ['数でない値', inside('R1 a b RMOD'), /要ります|数ではありません/],
    ['知らない鍵', inside('R1 a b 1 foo=2'), /読めません/],
    ['中のモデルの知らない鍵', inside('D1 a b DX', '.model DX D(IS=1n FOO=1)'), /FOO/],
    ['モデルが無い', inside('D1 a b DX'), /モデルが見つかりません.*DX/],
    ['種類の違うモデル', inside('Q1 a b c DX', '.model DX D(IS=1n)'), /NPN \/ PNP のモデルが見つかりません/],
    ['AC の電源', inside('V1 a b AC 1'), /AC の大きさ/],
    ['無い電圧源を見る', inside('F1 a b VX 1', 'R1 a b 1'), /VX/],
    ['トランジスタの電流を見る', inside('Q1 a b c QX', 'B1 a 0 I=I(Q1)', '.model QX NPN'), /I\(Q1\)/],
    ['コイルでない物の結合', inside('R1 a b 1', 'R2 b c 1', 'K1 R1 R2 0.9'), /コイル/],
    ['無い下請け', inside('X2 a b SUB'), /SUB/],
    ['中の .param と重なる値を渡す', `${inside('X2 a b S R=1')}\n.subckt S a b\n.param R=2\nR1 a b {R}\n.ends`, /\.param で決まって/],
    ['下請けの足の数', `${inside('X2 a b S')}\n.subckt S p\nR1 p 0 1\n.ends`, /足は 1 本/],
    ['自分を呼ぶ', inside('X2 a b c X1'), /自分を呼んで/],
    ['回って呼ぶ', '.subckt X1 a b\nX2 a b S\n.ends\n.subckt S a b\nX2 a b X1\n.ends', /自分を呼んで/],
    ['終わりが無い', '.subckt X1 a b\nR1 a b 1', /\.ends がありません/],
    ['外の素子', `${inside('R1 a b 1')}\nR9 a b 1`, /外に素子/],
    ['同じ素子が 2 つ', inside('R1 a b 1', 'r1 b c 1'), /2 つあります/],
    ['0 の足', '.subckt X1 a 0\nR1 a 0 1\n.ends', /足の名前にできません/],
    ['空', inside(), /空です/],
    ['暗号化', inside('$CDNENCSTART', 'abc', '$CDNENCFINISH'), /暗号化/],
    ['始まりの +', '+ R1\n.subckt X1 a b\n.ends', /続ける文がありません/],
    ['閉じない括弧', inside('R1 a b {1'), /閉じていません/],
    ['制御文字', inside('R1 a b \u00010\u0002'), /制御文字/],
    ['負の Vh', inside('S1 a b c 0 SM', '.model SM SW(Vt=1 Vh=-1)'), /負の Vh/],
    ['長すぎる', inside(`* ${'x'.repeat(SUBCKT_LIMITS.chars)}`, 'R1 a b 1'), /長すぎます/],
    ['長すぎる文', inside(`R1 a b ${'1'.repeat(SUBCKT_LIMITS.statement)}`), /1 つの文が長すぎます/],
  ] as const)('%s', (_, text, reason) => {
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

  test.each([
    ['.func が倍々に開く', `${Array.from({ length: 31 }, (_, i) => (i === 0 ? '.func f0(x) {x}' : `.func f${i}(x) {f${i - 1}(x)*f${i - 1}(x)}`)).join('\n')}\n${inside('B1 a b V=f30(V(a))')}`],
    ['引数を 2 度書く関数の入れ子', inside(`B1 a b V=${'sgn('.repeat(16)}V(a)${')'.repeat(16)}`)],
    ['括弧の並び', inside(`B1 a b V=${'('.repeat(7900)}`)],
    ['長い名前の並び', inside(`.param ${'a'.repeat(7900)}`)],
    ['空の行の並び', `${'\n'.repeat(60_000)}.subckt X1 a b`],
    ['違う値で呼ぶ入れ子', Array.from({ length: 7 }, (_, i) => `.subckt ${i === 0 ? 'X1' : `L${i}`} a b p=1\n${i === 6 ? 'R1 a b {p}' : Array.from({ length: 40 }, (__, j) => `X${j} a b L${i + 1} p={p*41+${j}}`).join('\n')}\n.ends`).join('\n')],
  ])('重い字も、すぐに断る: %s', (_, text) => {
    const start = Date.now();
    expect(read(text)).toMatch(/^断る: /);
    expect(Date.now() - start).toBeLessThan(2000);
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
      'R__1 p1 n5 2000 TC1=0.001 TC2=0.000002', 'C__2 n5 0 1e-11', 'D__3 n5 p2 GX_%_M1 AREA=2 OFF', 'V__4 p2 p3 DC 1.5', 'F__5 p1 0 V__4 3', '.model GX_%_M1 D (IS=1e-9)',
    ].join('\n'));
  });

  test('POLY は、係数の並びのとおりの多項式にする', () => {
    expect(read(inside('E1 a 0 POLY(1) (b,c) 1 2 3'))).toBe('BE__1 p1 0 V=(1)+(2)*v(p2,p3)+(3)*v(p2,p3)*v(p2,p3)');
    // 入力が 2 つのときの並びは 1・x1・x2・x1²・x1x2・x2²。
    expect(read(inside('G1 a 0 POLY(2) (b,0) (0,c) 0 0 0 0 5 6'))).toBe('BG__1 p1 0 I=(5)*v(p2)*(-v(p3))+(6)*(-v(p3))*(-v(p3))');
    // 入力も係数も 1 つなら、1 次の係数。
    expect(read(inside('V1 a b 0', 'H1 c 0 POLY(1) V1 7'))).toContain('BH__2 p3 0 V=(7)*i(V__1)');
  });

  test('式は木に読み直し、こちらの字で書く。数になる所は数にする', () => {
    expect(read(inside('.param k=2', '.func sq(x) {x*x}', 'B1 a b V={sq(V(b,c))*(k+1)}'))).toBe('B__1 p1 p2 V=((v(p2,p3)*v(p2,p3))*3)');
    expect(read(inside('E1 a 0 VALUE = { IF(V(b)>1, 5, 0) }'))).toBe('BE__1 p1 0 V=((((v(p2))>(1) ? 1 : 0))!=0 ? 5 : 0)');
    expect(read(inside('G1 a 0 TABLE {V(b)} = (0,0) (1,2m)'))).toBe('BG__1 p1 0 I=pwl(min(max(v(p2),0),1),0,0,1,0.002)');
    expect(read(inside('R1 a b R={1k*(1+V(c))}'))).toBe('BR__1 p1 p2 I=v(p1,p2)/((1000*(1+v(p3))))');
  });

  test('下請けに渡した値ごとに、別の下請けになる。行に書いた既定値も使う', () => {
    const text = `${inside('X1 a b S PARAMS: R={2*k}', 'X2 b c S R=2k', 'X3 a c S', '.param k=1k')}\n.subckt S p q PARAMS: R=5\nR1 p q {R}\n.ends`;
    expect(read(text)).toBe([
      'X__1 p1 p2 GX_%_S1', 'X__2 p2 p3 GX_%_S1', 'X__3 p1 p3 GX_%_S2',
      '.subckt GX_%_S1 p1 p2', 'R__1 p1 p2 2000', '.ends', '.subckt GX_%_S2 p1 p2', 'R__1 p1 p2 5', '.ends',
    ].join('\n'));
  });

  test('中に書いた .subckt は、外の値と名前を使える', () => {
    expect(read(inside('.param r=7', '.subckt S p q', 'R1 p q {r}', '.ends S', 'X1 a b S'))).toContain('R__1 p1 p2 7');
  });

  test('PSpice と LTspice の書き方を開く', () => {
    // 抵抗のモデルの倍率と温度係数。
    expect(read(inside('R1 a b RM 10', '.model RM RES(R=2 TC1=1m)'))).toBe('R__1 p1 p2 20 TC1=0.001');
    // 寄生の成分。
    expect(read(inside('L1 a b 1u Rser=2 Cpar=3p'))).toBe('L__1 n5 p2 0.000001\nRsL__1 p1 n5 2\nCpL__1 p1 p2 3e-12');
    // モデルに書いた MOSFET の大きさ。
    expect(read(inside('M1 a b c c MX', '.model MX NMOS(VTO=1 KP=1m L=2u W=10u)'))).toBe('M__1 p1 p2 p3 p3 GX_%_M1 L=0.000002 W=0.00001\n.model GX_%_M1 NMOS (VTO=1 KP=0.001)');
    // 電圧源でない素子の電流は、0 V の電圧源を入れて見る。
    expect(read(inside('D1 a b DX', 'B1 c 0 V=I(D1)', '.model DX D'))).toBe('D__1 n5 p2 GX_%_M1\nB__2 p3 0 V=i(V__w1)\nV__w1 p1 n5 DC 0\n.model GX_%_M1 D ()');
  });

  test('使わない定義は読まずに数え、^ の読み方と落とした鍵は言う', () => {
    const result = readGivenSubckt('X1', `${inside('B1 a b V=V(a)^2', 'D1 a b DX OFF IC=0.6', '.model DX D(IS=1n mfg=ACME)')}\n.subckt OTHER a b\nA1 a b p\n.ends`);
    expect(result).toMatchObject({ ok: true, subckt: { unused: 1, dropped: expect.arrayContaining(['IC', 'mfg']), said: ['^ は累乗として読みました'] } });
  });

  test('値の中の TEMP は、回す温度に決める', () => {
    const text = inside('R1 a b {TEMP*2}');
    expect(readGivenSubckt('X1', text, 85)).toMatchObject({ subckt: { body: ['R__1 p1 p2 170'], heated: true } });
    expect(readGivenSubckt('X1', inside('R1 a b 1'))).toMatchObject({ subckt: { heated: false } });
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
  const run = (source: string, text: string) => {
    const { errors, spice } = compileCircuit(source, { spice: true, cards, models: { '2N2646': text } });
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
    ['本数が違う', 'nodes=E,B1', /2 本ですが.*3 本/], ['無いピン', 'nodes=E,B1,B9', /B9/], ['同じピンが 2 度', 'nodes=E,B1,B1', /2 度/], ['書き方', 'nodes=E,,B1,', /コンマで並べます/],
  ])('nodes= の誤り: %s', (_, spice, reason) => expect(run(figure(spice), body('1 2 3')).said).toMatch(reason));

  test('つながっていないピンは断る', () => expect(run(figure('', []), body('E B1 B2')).said).toMatch(/つながっていないピン.*B1/));

  test('書かれた字は、組んだネットリストのどこにも残らない', () => {
    const { spice } = compileCircuit(figure(''), { spice: true, cards, models: { '2N2646': '.subckt 2N2646 E B1 B2\nRevil E B1 1k\nRb B2 hidden_node 1k\nDx hidden_node B1 dsecret\n.model dsecret D(IS=1n)\n.ends' } });
    expect(spice?.deck).not.toMatch(/evil|hidden|secret/i);
  });

  const deckOf = (source: string, models: Record<string, string>, table: CardTable = cards) => {
    const { errors, spice } = compileCircuit(source, { spice: true, cards: table, models });
    return { said: [...errors, ...spice?.refused ?? []].map(({ message }) => message).join('\n'), rows: spice?.deck?.split('\n').filter((row) => row.startsWith('X')) ?? [] };
  };
  const between = (part: string, wires: readonly string[], spice = ''): string =>
    ['parts:', '  V1: vsource 1,1 1,9 5', `  ${part}`, '  G1: ground 1,9', 'wires:', ...wires.map((wire) => `  - ${wire}`), 'spice:', '  analysis: op', ...(spice === '' ? [] : [`  ${spice}`]), ''].join('\n');

  test('組み込みの種類 (nmos) にも、2 本足の部品にも当てられる', () => {
    const fet = { FET1: '.subckt FET1 D G S\nR1 D S 1k\nR2 G S 1meg\n.ends' };
    expect(deckOf(between('Q1: nmos 5,5 FET1', ['1,1 -- Q1.D', '1,1 -- Q1.G', 'Q1.S -- 1,9']), fet).rows).toEqual([expect.stringMatching(/^X_Q1 (\S+) \1 0 G_S1_FET1$/)]);
    const wires = ['1,1 -- 5,1', '5,9 -- 1,9'];
    expect(deckOf(between('D1: diode 5,1 5,9 DX1', wires), { DX1: '.subckt DX1 K A\nR1 K A 1k\n.ends' }).rows).toEqual([expect.stringMatching(/^X_D1 0 (\S+) G_S1_DX1$/)]);
    const numbered = { DX1: '.subckt DX1 1 2\nR1 1 2 1k\n.ends' };
    expect(deckOf(between('D1: diode 5,1 5,9 DX1', wires), numbered).said).toMatch(/決まりません/);
    expect(deckOf(between('D1: diode 5,1 5,9 DX1', wires, 'D1: nodes=A,K'), numbered).rows).toEqual([expect.stringMatching(/^X_D1 (?!0 )\S+ 0 G_S1_DX1$/)]);
  });

  describe('何回路も入っている IC', () => {
    const single = { DUAL1: '.subckt DUAL1 1 2 3 4 5\nR1 1 2 1meg\nR2 3 4 1k\nR3 5 4 1k\n.ends' };
    const row = (kind: string, number: string, name: string, x: number): string => `(pin ${kind} line (at ${x} 0 0) (length 2.54) (name "${name}") (number "${number}"))`;
    const unit = (n: number, pins: string): string => `(symbol "DUAL1_${n}_1" ${pins})`;
    const DUAL = `(kicad_symbol_lib (symbol "DUAL1" ${unit(1, [row('output', '1', '', 0), row('input', '2', '-', 5.08), row('input', '3', '+', 10.16)].join(' '))} ${unit(2, [row('input', '5', '+', 0), row('input', '6', '-', 5.08), row('output', '7', '', 10.16)].join(' '))} ${unit(3, [row('power_in', '4', 'V-', 0), row('power_in', '8', 'V+', 5.08)].join(' '))}))`;
    const table: CardTable = { ...EMPTY_CARD_TABLE, kicad: { 'Lib/DUAL1': { text: DUAL } } };
    const figureOf = (spice: readonly string[]): string => [
      'parts:', '  V1: vsource 1,1 1,19 5', '  U1A: kicad 6,3 Lib/DUAL1', '  U1B: kicad 6,9 Lib/DUAL1', '  U1C: kicad 6,15 Lib/DUAL1', '  G1: ground 1,19', '  R1: resistor 20,1 20,3 1k', '  R2: resistor 22,1 22,3 1k',
      'wires:', '  - 1,1 -- U1A.3', '  - U1A.2 -- 20,1', '  - U1A.1 -- 20,3', '  - 1,1 -- U1B.5', '  - U1B.6 -- 22,1', '  - U1B.7 -- 22,3', '  - 1,1 -- U1C.8', '  - U1C.4 -- 1,19', 'spice:', '  analysis: op', ...spice.map((one) => `  ${one}`), '',
    ].join('\n');

    test('1 回路ぶんのモデルを、ユニットごとに当てる。電源は、ほかのユニットのピンを名前で指せる', () => {
      const { said, rows } = deckOf(figureOf(['U1A: nodes=+,-,V+,V-,1', 'U1B: nodes=+,-,V+,V-,7']), single, table);
      expect(said).toBe('');
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatch(/^X_U1A (\S+) \S+ \1 0 \S+ G_S1_DUAL1$/);
    });

    test('1 つのユニットに、組を ; で並べてもよい。番号でも指せる', () => {
      expect(deckOf(figureOf(['U1A: nodes=3,2,8,4,1;5,6,8,4,7']), single, table).rows).toEqual(deckOf(figureOf(['U1A: nodes=+,-,V+,V-,1', 'U1B: nodes=+,-,V+,V-,7']), single, table).rows.map((line) => line.replace('X_U1B', 'X_U1A_2')));
    });

    test('当て忘れた回路に線があれば断る', () => {
      expect(deckOf(figureOf(['U1A: nodes=+,-,V+,V-,1']), single, table).said).toMatch(/U1B .*無いピンに線.*; で並べます/);
    });

    test('いくつものユニットにある名前は、番号で書かせる', () => {
      expect(deckOf(figureOf(['U1C: nodes=+,-,V+,V-,1']), single, table).said).toMatch(/\+ という名前のピンが、いくつものユニットに/);
    });

    test('箱ぜんぶのモデルなら、1 度だけ当てる', () => {
      const whole = { DUAL1: '.subckt DUAL1 1 2 3 4 5 6 7 8\nR1 1 2 1k\nR2 3 4 1k\nR3 5 6 1k\nR4 7 8 1k\n.ends' };
      expect(deckOf(figureOf(['U1A: nodes=1,2,3,4,5,6,7,8']), whole, table).rows).toHaveLength(1);
    });
  });
});
