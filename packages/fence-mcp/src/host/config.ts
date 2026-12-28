/**
 * 公開版 (HTTP) の設定。**環境変数だけ**から読む (設定ファイルは持たない — コンテナに渡しやすい)。
 *
 * 既定は「同じ機械の中からだけ届く」(`127.0.0.1`)。外へ出すのは、手前に置く HTTPS の中継
 * (Caddy や nginx) の仕事にする。コンテナの中では `0.0.0.0` にする (Dockerfile が決める)。
 */

import type { EngineChoice } from 'fence-sim/node';
import { ConfigError, flag, kicadDirOf, serverLangOf, simOf, viewWanted } from './env.ts';
import type { ServerLang } from '../words/index.ts';

export { ConfigError } from './env.ts';

export type HttpConfig = {
  readonly host: string;
  readonly port: number;
  /** 受け付ける `Host` ヘッダーの名前 (ポートは見ない)。空なら何でも受ける。 */
  readonly allowedHosts: readonly string[];
  /** 手前に中継がいて、相手の住所を `X-Forwarded-For` で教えてくれる。 */
  readonly trustProxy: boolean;
  /**
   * 手前の中継が「誰のキーで来たか」を書いてくれるヘッダーの名前 (小文字。無ければ null)。`trustProxy` のときだけ読む。
   * 回数と順番待ちを、住所ではなくこの名前で数える — AI の会社の同じ出口を分け合う別々の人を、1 人と数えないため。
   * **中継がこのヘッダーを必ず上書きすること** (相手が自分で書いた値を通すと、名前を替えるだけで上限を抜けられる)。
   */
  readonly clientHeader: string | null;
  /** 相手 1 人が 1 分に使える回数。 */
  readonly ratePerMinute: number;
  /** AI が読む言葉の既定 (アドレスの `?lang=en` が先)。 */
  readonly lang: ServerLang;
  /** 会話の中に図を出す画面を出すか。 */
  readonly view: boolean;
  /** 回路図を回すエンジン。null なら `fence_simulate` を出さない。 */
  readonly sim: EngineChoice | null;
  /** KiCad の公式の記号を置いたフォルダ (`FENCE_MCP_KICAD`)。null なら内蔵の記号だけを描く。 */
  readonly kicad: string | null;
};

/**
 * 公開版の上限。**道具の引数の上限 (`core/limits.ts`) の手前で、要求そのものを切る。**
 * どれも「知らない相手から、いくらでも来る」前提の数。
 */
export const HTTP_LIMITS = {
  /** 要求 1 つの本文の大きさ (4 MiB)。 */
  bodyBytes: 4 * 1024 * 1024,
  /** 同時に抱える要求の数 (本文を受け取り終えてから数える)。越えたら 503 で断る。 */
  inFlight: 16,
  /** 本文を受け取っている途中の要求の数。全部の数と、相手 1 人の数。越えたら 503 で断る。 */
  receiving: 64,
  receivingPerClient: 16,
  /** 道具のスレッドで待てる呼び出しの数 (まとめて送る要求は、中の 1 つずつを数える)。 */
  toolWaiting: 32,
  /**
   * ngspice が使えるメモリ (KB)。コンテナの上限 (768 MB) より先に、ngspice だけが落ちる大きさ。
   * 上限いっぱいの重い `.subckt` でも、測ると 30 MB ほど。
   */
  simulateMemoryKb: 400_000,
  /** 相手 1 人が同時に頼める計算 (`fence_simulate`) の数。計算の順番待ちは全員で 4 つなので、1 人で埋めさせない。 */
  simulatePerClient: 2,
  /** 相手 1 人が同時に頼める道具の数 (計算も数える)。道具は 1 本のスレッドで順に動くので、1 人で列を埋めさせない。 */
  toolsPerClient: 4,
  /** 道具のスレッドの便りがこれだけ途絶えたら、スレッドごと止める。 */
  toolStallMs: 20_000,
  /** 要求を受け取りきるまでの時間と、ヘッダーを受け取りきるまでの時間 (ゆっくり送り続ける相手を切る)。 */
  requestTimeoutMs: 30_000,
  headersTimeoutMs: 10_000,
} as const;

export const DEFAULT_PORT = 8787;
export const DEFAULT_RATE_PER_MINUTE = 120;

function wholeNumber(name: string, raw: string, min: number, max: number): number {
  const value = Number(raw);
  if (!/^\d+$/.test(raw.trim()) || !Number.isInteger(value) || value < min || value > max) {
    throw new ConfigError(`${name}: ${min} から ${max} の整数を書きます (書かれていたのは「${raw}」)`);
  }
  return value;
}

/** ヘッダーの名前 (小文字に直す)。空なら null。 */
function headerName(name: string, raw: string): string | null {
  const value = raw.trim().toLowerCase();
  if (value === '') return null;
  if (!/^[a-z0-9-]{1,40}$/.test(value)) throw new ConfigError(`${name}: ヘッダーの名前を書きます (英数字と - だけ。書かれていたのは「${raw}」)`);
  return value;
}

export function configOf(env: Readonly<Record<string, string | undefined>>): HttpConfig {
  // コンテナの置き場がよく使う PORT も読む (FENCE_MCP_PORT が先)。
  const port = env['FENCE_MCP_PORT'] ?? env['PORT'];
  const rate = env['FENCE_MCP_RATE_PER_MINUTE'];
  return {
    host: env['FENCE_MCP_HOST']?.trim() || '127.0.0.1',
    port: port === undefined || port.trim() === '' ? DEFAULT_PORT : wholeNumber('FENCE_MCP_PORT', port, 0, 65_535),
    allowedHosts: (env['FENCE_MCP_ALLOWED_HOSTS'] ?? '').split(',').map((name) => name.trim().toLowerCase()).filter((name) => name !== ''),
    trustProxy: flag('FENCE_MCP_TRUST_PROXY', env['FENCE_MCP_TRUST_PROXY'] ?? ''),
    clientHeader: headerName('FENCE_MCP_CLIENT_HEADER', env['FENCE_MCP_CLIENT_HEADER'] ?? ''),
    ratePerMinute: rate === undefined || rate.trim() === '' ? DEFAULT_RATE_PER_MINUTE : wholeNumber('FENCE_MCP_RATE_PER_MINUTE', rate, 1, 100_000),
    lang: serverLangOf(env),
    view: viewWanted(env),
    sim: simOf(env),
    kicad: kicadDirOf(env),
  };
}
