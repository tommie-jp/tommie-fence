import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

/** 部品のピンの所の分岐にも、黒丸が付くか。 */
const dotsOf = (parts: string, wires: string): readonly string[] => {
  const { svg, errors } = compileCircuit(`parts:\n${parts}\nwires:\n${wires}\nstyle:\n  stamp: off`);
  expect(errors).toEqual([]);
  return [...(svg ?? '').matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="1\.366" fill="#000"/g)].map(([, x, y]) => `${x},${y}`);
};

describe('分岐の黒丸 (ピンの所)', () => {
  test('ピンから 2 方向に線が出ると、黒丸を 1 つ打つ', () => {
    expect(dotsOf('  U1: opamp 3,3', '  - U1.out -- 5,3\n  - U1.out |- 5,5')).toHaveLength(1);
  });

  test('ピンから出る線が 1 本なら打たない', () => {
    expect(dotsOf('  U1: opamp 3,3', '  - U1.out -- 5,3')).toEqual([]);
  });

  test('同じ向きに重なって出る線は、1 本に数える', () => {
    expect(dotsOf('  U1: opamp 3,3', '  - U1.out -- 5,3\n  - U1.out -- 6,3')).toEqual([]);
  });

  test('途中で通る書き方 (A -- U1.out -- B) でも打つ', () => {
    expect(dotsOf('  U1: opamp 3,3', '  - 5,3 -- U1.out |- 5,5')).toHaveLength(1);
  });

  test('ピンと番地が同じ場所でつながっているとき、番地の側の線も数える', () => {
    // Q1 のコレクターは 3,2.67。長さの無い線で番地につないである。
    expect(dotsOf('  Q1: npn 3,3', '  - Q1.C -- 3,2.67\n  - 3,2.67 -- 3,1\n  - 3,2.67 -- 5,2.67')).toHaveLength(1);
  });

  test('別の部品のピンが同じ場所に来ただけなら、つながっていないので打たない', () => {
    // R1 の下のピンと R2 の上のピンが、どちらも 3,3.375。長さの無い線で結べば打つ。
    const parts = '  R1: kicad 3,3 Device/R\n  R2: kicad 3,3.75 Device/R';
    const wires = '  - R1.2 -- 1,3.38\n  - R2.1 -- 5,3.38';
    expect(dotsOf(parts, wires)).toEqual([]);
    expect(dotsOf(parts, `${wires}\n  - R1.2 -- R2.1`)).toHaveLength(1);
  });

  test('KiCad の記号のピンでも打つ', () => {
    expect(dotsOf('  R1: kicad 3,3 Device/R', '  - R1.1 -- 3,1\n  - R1.1 -| 5,1')).toHaveLength(1);
  });
});

describe('分岐の黒丸 (線が重なって進む所)', () => {
  /** 黒丸のある番地 (`列,行`)。1 升 1 cm で描き、図の左上を 1,1 として読む (どの試験も 1 列め・1 行めを使う)。 */
  const PT_PER_CM = 72.27 / 2.54;
  const cellsWithDot = (parts: string, wires: string): readonly string[] => {
    const { svg, errors } = compileCircuit(`parts:\n${parts}\nwires:\n${wires}\nstyle:\n  stamp: off\n  pitch: 1`);
    expect(errors).toEqual([]);
    const dots = [...(svg ?? '').matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="1\.366" fill="#000"/g)].map(([, x, y]) => [Number(x), Number(y)] as const);
    return dots.map(([x, y]) => `${Number((x / PT_PER_CM + 1).toFixed(2))},${Number((y / PT_PER_CM + 1).toFixed(2))}`).sort();
  };

  test('曲がった先で別の線に重なって進むと、重なりが始まる T 字に打つ', () => {
    // 2 本めは 3,4 で縦の線に乗り、上へ重なって 3,1 で終わる。見た目の分かれ目は 3,4。
    const parts = '  R1: resistor 3,1 5,1 1k\n  R2: resistor 3,6 5,6 1k\n  R3: resistor 1,4 1,6 1k';
    expect(cellsWithDot(parts, '  - 3,1 -- 3,6\n  - 1,4 -| 3,1')).toEqual(['3,4']);
  });

  test('部品のリードに重なって進むときも、分かれ目に打つ', () => {
    // R1 は 3,1 から 3,5。線はリードの途中の 3,1.5 に当たって、リードの上を 3,1 まで進む。
    const parts = '  R1: resistor 3,1 3,5 1k\n  R2: resistor 3,1 5,1 1k\n  R3: resistor 1,1.5 1,4 1k';
    expect(cellsWithDot(parts, '  - 1,1.5 -| 3,1')).toEqual(['3,1.5']);
  });

  test('つながっていない線と交わるだけの所には打たない', () => {
    const parts = '  R1: resistor 1,1 1,3 1k\n  R2: resistor 5,1 5,3 1k\n  R3: resistor 1,5 3,5 1k\n  R4: resistor 2,6 6,6 1k';
    // 1,1 -- 5,1 と 1,3 -- 5,3 を、別のネットの 3,5 からの縦の線が横切る。
    expect(cellsWithDot(parts, '  - 1,3 -- 5,3\n  - 3,5 -- 3,2')).toEqual([]);
  });

  test('まっすぐ重なるだけ・曲がるだけの所には打たない', () => {
    const parts = '  R1: resistor 1,1 1,3 1k\n  R2: resistor 6,1 6,3 1k';
    expect(cellsWithDot(parts, '  - 1,1 -- 6,1\n  - 1,1 -- 3,1\n  - 3,1 -- 6,1')).toEqual([]);
    expect(cellsWithDot(parts, '  - 1,1 -- 3,1 -- 3,2 -- 6,2 -- 6,1')).toEqual([]);
  });

  test('線の途中に置いた端子とグラウンドには、これまでどおり打つ', () => {
    const parts = '  R1: resistor 1,1 1,3 1k\n  R2: resistor 6,1 6,3 1k\n  SDA: port 3,1\n  G1: ground 3,3';
    expect(cellsWithDot(parts, '  - 1,1 -- 6,1\n  - 1,3 -- 3,3 -- 6,3')).toEqual(['3,1', '3,3']);
  });

  test('ピンの根元を通って胴の中まで重なる線には打たない', () => {
    // SMA の中心の導体はピンの先から記号の真ん中へ伸びている。番地 (真ん中) へ引いた線は、その上に重なるだけ。
    const parts = '  R1: resistor 1,1 1,3 1k\n  J1: sma 5,1 OUT\n  G1: ground 5,2';
    expect(cellsWithDot(parts, '  - 1,1 -- 5,1 -- J1.1\n  - J1.2 -- 5,2')).toEqual([]);
  });

  test('番地の丸めで少しだけ行き過ぎて戻る線は、曲がり角に数える', () => {
    const parts = '  R1: resistor 1,1 1,3 1k\n  R2: resistor 5,2.97 5,5 1k';
    expect(cellsWithDot(parts, '  - 1,1 -| 3,3 |- 5,2.97')).toEqual([]);
  });

  test('狭い角度で分かれる斜めの線にも打つ', () => {
    const parts = '  R1: resistor 1,1 3,1 1k\n  R2: resistor 3,1 3,5 1k\n  R3: resistor 4,1 6,1 1k\n  G1: ground 3,5';
    expect(cellsWithDot(parts, '  - 4,1 -- 3,5')).toEqual(['3,5']);
  });

  test('1 升が記号と同じ長さの部品 (リードがほとんど無い) も数える', () => {
    const parts = '  R1: resistor 1,1 2,1 680\n  R2: resistor 2,1 2,2 680\n  C1: capacitor 2,1 3,1 1n\n  G1: ground 2,2';
    expect(cellsWithDot(parts, '  - 1,1 -- 1,2')).toEqual(['2,1']);
  });

  test('ピンの短い線の途中で分かれる線にも打つ', () => {
    // 555 の VCC (上のピン) の先は 5,4.1、胴の縁は 5,4.3 (1 升 2 cm)。線は 5,4.2 までピンの線の上を下り、そこで横へ分かれる。
    const { svg, errors } = compileCircuit('parts:\n  U1: ic 5,5 NE555\n  VCC: vcc 1,1 5V\nwires:\n  - 1,1 -- 5,1 -- 5,4.2 -- 8,4.2\n  - U1.VCC -- 5,4.2\nstyle:\n  stamp: off');
    expect(errors).toEqual([]);
    expect(svg).toContain('<circle cx="227.622" cy="182.098" r="1.366" fill="#000"');
  });

  test('記号の胴の中 (ピンの短い線の内側の端) には打たない', () => {
    // ベースへの線が、右からわずかに斜めにトランジスタの上を通って入る。分かれ目はどこにも無い。
    const parts = '  Q1: npn 3,3\n  R1: resistor 8,2.5 10,2.5 1k';
    expect(cellsWithDot(parts, '  - 8,2.5 -- Q1.B')).toEqual([]);
  });
});
