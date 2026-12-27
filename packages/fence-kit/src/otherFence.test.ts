import { describe, expect, test } from 'vitest';
import { bentWireOnBoard, boardSpellingFor, schematicAddressOnBoard, schematicSpellingFor } from './otherFence.ts';

const isKind = (name: string): boolean => ['resistor', 'capacitor', 'led'].includes(name);

describe('ほかのフェンスの書き方を書いたときの直し方', () => {
  test('回路図の種類には、基板の図での書き方を返す', () => {
    expect(boardSpellingFor('npn')).toContain('transistor');
    expect(boardSpellingFor('opamp')).toContain('dip8');
    expect(boardSpellingFor('resistr')).toBeNull();
  });

  test('基板の図の種類には、回路図での書き方を返す', () => {
    expect(schematicSpellingFor('transistor', isKind)).toContain('npn');
    expect(schematicSpellingFor('transistor/to92', isKind)).toContain('npn');
    expect(schematicSpellingFor('capacitor/electrolytic', isKind)).toContain('ecap');
    expect(schematicSpellingFor('resistor/half', isKind)).toContain('resistor と書きます');
  });

  test('どちらの種類でもない綴りと、書きかけの姿には何も言わない', () => {
    expect(schematicSpellingFor('resistr', isKind)).toBeNull();
    expect(schematicSpellingFor('foo/bar', isKind)).toBeNull();
    expect(schematicSpellingFor('resistor/', isKind)).toBeNull();
  });

  test('Object の持ち物の名前を種類と読み違えない', () => {
    expect(boardSpellingFor('constructor')).toBeNull();
    expect(schematicSpellingFor('toString', isKind)).toBeNull();
  });

  test('穴を書く所の回路図の番地を見分ける', () => {
    expect(schematicAddressOnBoard('5,1', 'a5')).toContain('例: a5');
    expect(schematicAddressOnBoard('2.5,1', 'a5')).not.toBeNull();
    expect(schematicAddressOnBoard('a5', 'a5')).toBeNull();
    expect(schematicAddressOnBoard('10k', 'a5')).toBeNull();
  });

  test('折れ線の演算子は、語として立っているときだけ言う', () => {
    expect(bentWireOnBoard('U1.3 -| a20')).toContain('-- だけ');
    expect(bentWireOnBoard('a5 |- a20 red')).not.toBeNull();
    expect(bentWireOnBoard('a5 -- -t20')).toBeNull();
  });
});
