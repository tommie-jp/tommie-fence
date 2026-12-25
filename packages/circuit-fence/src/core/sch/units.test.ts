import { describe, expect, test } from 'vitest';
import { turnPoint } from '../kicadTurn.ts';
import { kicadTurnOf, sheetOffset, turnOf, turnWords } from './units.ts';

const ALL = [0, 90, 180, 270].flatMap((angle) => ([null, 'x', 'y'] as const).map((mirror) => [angle, mirror] as const));

describe('KiCad の向きとフェンスの向き', () => {
  test.each(ALL)('%s 度・反転 %s は、フェンスの向きに直しても同じ場所にピンが来る', (angle, mirror) => {
    const [x, y] = turnPoint([3, 1], turnOf(angle, mirror));
    expect([x, 0 - y]).toEqual(sheetOffset([3, 1], angle, mirror));
  });

  test.each(ALL)('%s 度・反転 %s は、KiCad へ戻しても同じ置き方', (angle, mirror) => {
    const back = kicadTurnOf(turnOf(angle, mirror));
    expect(sheetOffset([3, 1], back.angle, back.mirror)).toEqual(sheetOffset([3, 1], angle, mirror));
  });

  test('KiCad は反時計回り、フェンスは時計回り', () => {
    expect(turnWords(turnOf(90, null))).toBe('r270');
    expect(turnWords(turnOf(0, 'y'))).toBe('mirror');
    expect(turnWords(turnOf(0, null))).toBe('');
  });
});
