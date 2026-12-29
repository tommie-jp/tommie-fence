/**
 * 呼び出した AI の**アプリ**の名前。図の刻印に使う。
 *
 * MCP で届くのはアプリの名乗りだけで、モデルの名前 (Opus や GPT など) は届かない。
 * 名乗りは相手が自由に書ける字なので、使える字と長さを決め、合わない物は捨てる。
 */

/** 実物の名乗りを見て確かめた物。ほかは名乗りのまま出す。 */
const LABELS: ReadonlyMap<string, string> = new Map([
  ['claude-code', 'Claude Code'],
  ['claude-ai', 'Claude'],
  ['claude-user', 'Claude'],
  ['codex-mcp-client', 'Codex'],
  ['copilot-cli', 'GitHub Copilot CLI'],
]);

const NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,31}$/;

/** User-Agent の頭の製品名 (版とかっこの中は読まない)。 */
const PRODUCT = /^[A-Za-z0-9._-]+/;

/** 通信の部品とブラウザーの名前。アプリが自分の名前を付けていないときに出てくる。 */
const NOT_AN_APP = /^(?:node|node-fetch|undici|axios|curl|wget|mozilla|python.*|go-http-client|okhttp)$/i;

/** `clientName` は MCP の `clientInfo` の名前、`userAgent` は HTTP のヘッダー。どちらからも分からなければ null。 */
export function callerOf(clientName: string | undefined, userAgent: string | undefined): string | null {
  const name = clientName === undefined || clientName === '' ? PRODUCT.exec(userAgent ?? '')?.[0] : clientName;
  if (name === undefined || !NAME.test(name) || NOT_AN_APP.test(name)) return null;
  return LABELS.get(name.toLowerCase()) ?? name;
}
