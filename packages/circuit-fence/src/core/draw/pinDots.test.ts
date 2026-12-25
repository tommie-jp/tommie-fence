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
