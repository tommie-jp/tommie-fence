import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
// playground は出口を持たないページ専用のパッケージ。**読む側の実物**と突き合わせたいので、ソースを直に読む。
import { decodeShare } from '../../../playground/src/share.ts';
import { KINDS } from './kinds.ts';
import { LIMITS } from './limits.ts';
import { PLAYGROUND_URL, longLinkNote, shareLink } from './share.ts';

/** 詰めても縮まない字 (毎回同じ)。 */
const noise = (length: number): string =>
  Array.from({ length: Math.ceil(length / 64) }, (_, at) => createHash('sha256').update(String(at)).digest('hex')).join('').slice(0, length);

const NOISY = noise(12_000);

/** リンクが目安を越え、上限は越えない中身。 */
const LONG = NOISY.slice(0, 4_000);

describe('shareLink', () => {
  test.each(KINDS)('playground が同じ中身に読み戻す (%s)', async (kind) => {
    const source = `title: 図01 LED を点ける\nparts:\n${'  R1: resistor a1 a5 330\n'.repeat(10)}`;
    const { link } = shareLink(kind, source);

    expect(link?.startsWith(`${PLAYGROUND_URL}#${kind}/z.`)).toBe(true);
    expect(await decodeShare(new URL(link ?? '').hash)).toEqual({ ok: true, kind, source });
  });

  test('詰めると長くなる短い図は、詰めない形のまま', async () => {
    const { link } = shareLink('perfboard', 'board: 12x7\n');

    expect(link).toBe(`${PLAYGROUND_URL}#perfboard/${Buffer.from('board: 12x7\n').toString('base64url')}`);
    expect(await decodeShare(new URL(link ?? '').hash)).toEqual({ ok: true, kind: 'perfboard', source: 'board: 12x7\n' });
  });

  test('上限を越えるリンクは出さず、長さだけ返す', () => {
    const { link, chars } = shareLink('perfboard', NOISY);

    expect(link).toBeNull();
    expect(chars).toBeGreaterThan(LIMITS.linkChars);
  });
});

describe('longLinkNote', () => {
  test('目安 (2 KB) ちょうどまでは何も言わない', () => {
    expect(LIMITS.linkNoticeChars).toBe(2_048);
    expect(longLinkNote({ link: 'x', chars: LIMITS.linkNoticeChars })).toBeNull();
    expect(longLinkNote({ link: 'x', chars: LIMITS.linkNoticeChars + 1 })).toContain('2049 字');
  });

  test('出せないほど長いときは、付けていないと言う', () => {
    const note = longLinkNote(shareLink('perfboard', NOISY));

    expect(note).toContain('付けていません');
    expect(longLinkNote(shareLink('perfboard', LONG))).not.toContain('付けていません');
  });
});
