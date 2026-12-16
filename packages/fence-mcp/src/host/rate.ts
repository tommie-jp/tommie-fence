import { isIPv6 } from 'node:net';

/**
 * 回数の上限。**同じ相手からの要求を、1 分あたりの数で切る。** 公開版 (HTTP) が使う。
 *
 * 相手ごとに「この 1 分の始まり」と「数えた回数」だけを覚える。覚えるのはメモリの中だけで、
 * どこにも書き出さない。相手の数にも上限を置く (上限の無い表はいつか無限になる)。
 */

export type RateVerdict = { readonly ok: true } | { readonly ok: false; readonly retryAfterSeconds: number };

export type RateLimiter = (key: string, cost?: number) => RateVerdict;

export type RateOptions = {
  /** 相手 1 人が 1 分に使える回数。 */
  readonly perMinute: number;
  readonly now?: () => number;
  /** 覚えておく相手の数。越えたら、1 分を過ぎた相手、次に古い相手の順に忘れる。 */
  readonly maxKeys?: number;
};

/**
 * 数える鍵にする住所。IPv6 は先頭の 64 ビットに丸める (1 人に /64 が丸ごと配られるので、
 * 住所のままだと、替えるだけで上限を抜けられる)。IPv4 を包んだ形は IPv4 に戻す。
 */
export function clientKey(address: string): string {
  const bare = address.split('%')[0] ?? address;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(bare);
  if (mapped?.[1] !== undefined) return mapped[1];
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(bare);
  if (hex?.[1] !== undefined && hex[2] !== undefined) {
    const [high, low] = [Number.parseInt(hex[1], 16), Number.parseInt(hex[2], 16)];
    return [high >> 8, high & 255, low >> 8, low & 255].join('.');
  }
  if (!isIPv6(bare)) return address;
  const [head = '', tail] = bare.toLowerCase().split('::');
  const groups = (part: string): string[] => part.split(':').filter((group) => group !== '');
  const left = groups(head);
  const right = tail === undefined ? [] : groups(tail);
  // 末尾が IPv4 の形なら 2 つ分の幅がある。
  const width = left.length + right.length + (bare.includes('.') ? 1 : 0);
  const full = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - width)).fill('0'), ...right];
  return `${full.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

const WINDOW_MS = 60_000;
const DEFAULT_MAX_KEYS = 10_000;

export function createRateLimiter({ perMinute, now = Date.now, maxKeys = DEFAULT_MAX_KEYS }: RateOptions): RateLimiter {
  const seen = new Map<string, { start: number; count: number }>();

  const forget = (time: number): void => {
    for (const [key, { start }] of seen) {
      if (time - start >= WINDOW_MS) seen.delete(key);
    }
    while (seen.size > maxKeys) {
      const oldest = seen.keys().next();
      if (oldest.done === true) break;
      seen.delete(oldest.value);
    }
  };

  return (key, cost = 1) => {
    const time = now();
    const entry = seen.get(key);
    if (entry === undefined || time - entry.start >= WINDOW_MS) {
      // 置き直して新しい側へ回す (Map は入れた順に並ぶ)。
      seen.delete(key);
      seen.set(key, { start: time, count: cost });
      if (seen.size > maxKeys) forget(time);
      return cost <= perMinute ? { ok: true } : { ok: false, retryAfterSeconds: WINDOW_MS / 1000 };
    }
    entry.count += cost;
    if (entry.count <= perMinute) return { ok: true };
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((entry.start + WINDOW_MS - time) / 1000)) };
  };
}
