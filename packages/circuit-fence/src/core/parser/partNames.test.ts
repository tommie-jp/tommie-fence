import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

const messages = (wire: string): string[] =>
  compileCircuit(`wires:\n  - ${wire}\nparts:\n  R1: resistor 1,1 1,3 10k\n  G1: ground 3,5\n  Q1: npn 5,3`).errors.map(({ message }) => message);

describe('番地を書く所に部品の名前を書いたとき', () => {
  test('置いた番地を答える (旧い綴りの番地と見て、関係の無い番地へ直させない)', () => {
    expect(messages('1,3 -- G1')).toEqual(['G1 は部品の名前です。置いた番地で指します: 3,5']);
    expect(messages('R1 -- 3,3')).toEqual(['R1 は部品の名前です。端の番地で指します: 1,1 か 1,3']);
    expect(messages('1,3 -- Q1')[0]).toContain('Q1.ピンの名前');
  });

  test('2 端子の部品をピンの名前で指しても、端の番地を答える', () => {
    expect(messages('R1.2 -- 3,3')).toEqual(['部品 R1 (resistor) にピンの名前はありません。端の番地で指します: 1,1 か 1,3']);
  });

  test('部品の名前でない旧い綴りには、今までどおり直した綴りを返す', () => {
    expect(messages('1,3 -- b2')).toEqual(['b2 は旧い綴りです。2,2 と書きます']);
  });
});
