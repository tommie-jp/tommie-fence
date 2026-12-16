import { describe, expect, test } from 'vitest';
import { clientKey, createRateLimiter } from './rate.ts';

const clock = (): { now: number } => ({ now: 1_000_000 });

describe('createRateLimiter', () => {
  test('1 分の数までは通し、越えたら断って、あと何秒かを言う', () => {
    const time = clock();
    const limit = createRateLimiter({ perMinute: 2, now: () => time.now });

    expect(limit('a')).toEqual({ ok: true });
    expect(limit('a')).toEqual({ ok: true });
    time.now += 20_000;
    expect(limit('a')).toEqual({ ok: false, retryAfterSeconds: 40 });
  });

  test('1 分たてば数え直す', () => {
    const time = clock();
    const limit = createRateLimiter({ perMinute: 1, now: () => time.now });

    expect(limit('a').ok).toBe(true);
    expect(limit('a').ok).toBe(false);
    time.now += 60_000;
    expect(limit('a').ok).toBe(true);
  });

  test('相手ごとに数える', () => {
    const limit = createRateLimiter({ perMinute: 1, now: () => 0 });

    expect(limit('a').ok).toBe(true);
    expect(limit('b').ok).toBe(true);
    expect(limit('a').ok).toBe(false);
  });

  test('まとめて数えられる (1 つの要求に何個も入っているとき)', () => {
    const limit = createRateLimiter({ perMinute: 5, now: () => 0 });

    expect(limit('a', 3).ok).toBe(true);
    expect(limit('a', 3).ok).toBe(false);
    expect(limit('b', 6).ok).toBe(false);
  });

  test('覚える相手の数に上限がある (古い相手から忘れる)', () => {
    const time = clock();
    const limit = createRateLimiter({ perMinute: 1, now: () => time.now, maxKeys: 2 });

    limit('a');
    limit('b');
    limit('c');
    // a は忘れられたので、また 1 から数える。b と c は覚えている。
    expect(limit('b').ok).toBe(false);
    expect(limit('c').ok).toBe(false);
    expect(limit('a').ok).toBe(true);
  });

  test('1 分を過ぎた相手は、表があふれたときにまとめて忘れる', () => {
    const time = clock();
    const limit = createRateLimiter({ perMinute: 1, now: () => time.now, maxKeys: 2 });

    limit('a');
    limit('b');
    time.now += 60_000;
    limit('c');
    limit('d');
    expect(limit('c').ok).toBe(false);
    expect(limit('d').ok).toBe(false);
  });
});

describe('数える鍵にする住所', () => {
  test('IPv6 は /64 に丸める。IPv4 はそのまま、IPv4 を包んだ形は IPv4 に戻す', () => {
    expect(clientKey('2001:db8:1:2:aaaa::1')).toBe(clientKey('2001:0db8:0001:0002:bbbb:cccc:dddd:eeee'));
    expect(clientKey('2001:db8:1:2::1')).not.toBe(clientKey('2001:db8:1:3::1'));
    expect(clientKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(clientKey('::1')).toBe('0:0:0:0::/64');
    expect(clientKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
    expect(clientKey('192.0.2.7')).toBe('192.0.2.7');
    expect(clientKey('::ffff:192.0.2.7')).toBe('192.0.2.7');
    expect(clientKey('::ffff:c000:207')).toBe('192.0.2.7');
    expect(clientKey('unknown')).toBe('unknown');
  });
});
