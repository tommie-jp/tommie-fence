import { describe, expect, test } from 'vitest';
import { renderBreadboard } from './index.ts';
import { issuesOf, problemsOf } from './edit/issues.ts';

/**
 * `expect:` で承知したお知らせは図の下の帯とマップの帯に出さない。数えるために
 * `notices` には残し、Problems には (拡張が Hint で) 渡す (52 の docs/145)。
 */
const BOARD_LED = 'parts:\n  U1: tang-nano-20k @ b10\nwires:\n  - j15 -- j20 yellow\n';
const EXPECTED = `${BOARD_LED}expect:\n  - match: ボードに載った LED\n    why: 見本\n`;

describe('expected notices', () => {
  test('stay out of the banner under the figure but stay in notices', () => {
    // Act
    const result = renderBreadboard(EXPECTED);

    // Assert
    expect(result.notices.some((notice) => notice.expected === '見本')).toBe(true);
    expect(result.errorHtml).not.toContain('想定どおり');
    expect(result.errorHtml).not.toContain('ボードに載った LED');
  });

  test('a notice not covered by expect: still shows in the banner', () => {
    expect(renderBreadboard(BOARD_LED).errorHtml).toContain('ボードに載った LED');
  });

  test('stay out of the map band but stay in the Problems rows', () => {
    expect(issuesOf(EXPECTED).some((row) => row.text.includes('ボードに載った LED'))).toBe(false);
    expect(problemsOf(EXPECTED, 0).some((row) => row.text.startsWith('[想定どおり: 見本]'))).toBe(true);
  });
});
