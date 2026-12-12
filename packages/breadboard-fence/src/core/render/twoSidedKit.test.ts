import { describe, expect, test } from 'vitest';
import { renderBreadboard } from '../index.ts';

/**
 * 両側にヘッダの出るキット (秋月 109374、`hand` のある外形)。基板はピンの順の右手へ張り出すので、
 * ピンの名前も同じ側に書く。溝の側に書くと名前が外形の外へ出て、部品表の絵が隣の行に重なった。
 */
const anchorOf = (svg: string, name: string): string | undefined =>
  new RegExp(`<text[^>]*text-anchor="(\\w+)"[^>]*>${name}</text>`).exec(svg)?.[1];

describe('two-sided DIP kit (109374)', () => {
  test('on row j the pin names go to the board side, not to the ravine like a plain SIP', () => {
    const { svg, errors } = renderBreadboard([
      'board: full',
      'parts:',
      '  U1: sip6 @ j2 AE-PULSE-DIP-CN1',
      '  U2: sip6 @ j20 AE-PULSE-DIP-CN2',
    ].join('\n'));
    expect(errors).toEqual([]);
    expect(anchorOf(svg, 'YELLOW-A')).toBe('start');
    expect(anchorOf(svg, 'GREEN-A')).toBe('end');
  });

  test('on row a the board lies on the breadboard and the names stay on the same side as before', () => {
    const { svg, errors } = renderBreadboard('board: full\nparts:\n  U1: sip6 @ a2 AE-PULSE-DIP-CN1');
    expect(errors).toEqual([]);
    expect(anchorOf(svg, 'GREEN-A')).toBe('end');
  });
});
