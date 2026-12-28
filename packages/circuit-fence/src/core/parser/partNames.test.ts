import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

const messages = (wire: string): string[] =>
  compileCircuit(`wires:\n  - ${wire}\nparts:\n  R1: resistor 1,1 1,3 10k\n  G1: ground 3,5\n  Q1: npn 5,3`).errors.map(({ message }) => message);

describe('番地を書く所に部品の名前を書いたとき', () => {
  test('置いた番地を答える (旧い綴りの番地と見て、関係の無い番地へ直させない)', () => {
    expect(messages('R1 -- 3,3')).toEqual(['R1 は部品の名前です。端は R1.1 か R1.2 で指します (番地なら 1,1 か 1,3)']);
    expect(messages('1,3 -- Q1')[0]).toContain('Q1.ピンの名前');
  });

  test('1 端子の記号は、名前だけで指せる', () => {
    expect(messages('1,3 -- G1')).toEqual([]);
    expect(messages('Q1.E |- G1')).toEqual([]);
  });

  test('同じ名前の記号が 2 つあれば、番地で指すことを言う', () => {
    const { errors } = compileCircuit('parts:\n  VCC: vcc 1,1 5V\n  VCC: vcc 5,1 5V\n  R1: resistor 3,1 3,3 1k\nwires:\n  - VCC -- R1.1\n');
    expect(errors.map(({ message }) => message)).toEqual(['VCC は部品の名前です。置いた番地で指します: 1,1']);
  });

  test('2 端子の部品の端は、1 と 2 で指せる', () => {
    expect(messages('R1.2 -- 3,3')).toEqual([]);
  });

  test('部品の名前でない旧い綴りには、今までどおり直した綴りを返す', () => {
    expect(messages('1,3 -- b2')).toEqual(['b2 は旧い綴りです。2,2 と書きます']);
  });
});
