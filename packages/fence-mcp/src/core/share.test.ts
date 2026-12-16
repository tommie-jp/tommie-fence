import { describe, expect, test } from 'vitest';
// playground は出口を持たないページ専用のパッケージ。**読む側の実物**と突き合わせたいので、ソースを直に読む。
import { decodeShare } from '../../../playground/src/share.ts';
import { KINDS } from './kinds.ts';
import { LIMITS } from './limits.ts';
import { PLAYGROUND_URL, shareLink } from './share.ts';

describe('shareLink', () => {
  test.each(KINDS)('playground が同じ中身に読み戻す (%s)', (kind) => {
    const source = 'title: 図01 LED を点ける\nparts:\n  R1: resistor a1 a5 330\n';
    const link = shareLink(kind, source);

    expect(link?.startsWith(`${PLAYGROUND_URL}#`)).toBe(true);
    expect(decodeShare(new URL(link ?? '').hash)).toEqual({ ok: true, kind, source });
  });

  test('貼れない長さのリンクは出さない', () => {
    expect(shareLink('perfboard', 'x'.repeat(LIMITS.linkChars))).toBeNull();
  });
});
