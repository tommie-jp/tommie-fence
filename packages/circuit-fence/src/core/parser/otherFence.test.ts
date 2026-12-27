import { describe, expect, test } from 'vitest';
import { parseCompactPart } from './compact.ts';

const messageOf = (text: string): string => {
  const read = parseCompactPart('Q1', text, 3);
  return read.ok ? '' : read.error.message;
};

describe('基板の図の書き方を回路図に書いたとき', () => {
  test('transistor には、種類の一覧ではなく npn などと書くことを言う', () => {
    const said = messageOf('transistor 1,1 2,1 3,1 2SC1815');
    expect(said).toContain('npn / pnp');
    expect(said).not.toContain('thermistor');
  });

  test('姿つきの種類には、姿の無い書き方を言う', () => {
    expect(messageOf('resistor/half 1,1 3,1 10k')).toContain('姿を書かずに resistor');
    expect(messageOf('capacitor/electrolytic 1,1 3,1 10u')).toContain('ecap');
  });

  test('@ には、要らないことと直した形を言う', () => {
    expect(messageOf('dip8 @ 5,3 NE555')).toContain('@ は要りません');
    expect(messageOf('dip8 @ 5,3 NE555')).toContain('dip8 5,3');
  });

  test('ふつうの綴り違いは、今までどおり近い種類を言う', () => {
    expect(messageOf('resistr 1,1 3,1 10k')).toContain('resistor のことですか');
  });
});
