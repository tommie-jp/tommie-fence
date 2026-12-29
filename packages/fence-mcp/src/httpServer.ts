import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { VERSION } from './core/version.ts';
import { HTTP_LIMITS } from './host/config.ts';
import type { HttpConfig } from './host/config.ts';
import { createFairRunner } from './host/fairRunner.ts';
import { clientKey, createRateLimiter } from './host/rate.ts';
import type { ToolRunner } from './host/toolThread.ts';
import { whereOf } from './host/where.ts';
import { answerMcp, speaksVersionOf } from './mcpHttp.ts';
import { createServer } from './server.ts';
import { engineIn, toolsOf } from './tools.ts';
import type { Host } from './tools.ts';
import { isServerLang } from './words/index.ts';
import type { ServerLang } from './words/index.ts';

/**
 * 公開版の受け口 (Streamable HTTP)。`node:http` の受け手を 1 つ返す — 入口 (`http.ts`) がこれを待ち受けに差す。
 *
 * - **状態を持たない。** 要求 1 つごとに MCP のサーバーを作って捨てる。セッションは無く、図面はどこにも残さない
 * - **認証を持たない。** 道具は読むだけで、サーバーの上のファイルも開かない (`path` は現れない)。守るのは上限のほう。
 *   人を限るときは手前の中継で確かめる (トップの 1 行は、どちらの置き方でも正しいことだけを言う)
 * - **ログに図の中身を書かない。** 残すのは、決まった語 (道 / JSON-RPC のメソッド / 道具の名前) と数だけ。
 *   相手の住所も、要求の中の字も、失敗の文面も書かない (どれも相手が自由に決められる字で、中身が混ざりうる)
 *
 * 道は 3 つ: `/mcp` (POST だけ)、`/healthz` (生きているか)、`/` (何のサーバーかを 1 行で)。
 */

/**
 * サーバーの上のファイルを読む口 (`local`) は、型の上でも渡せない。
 * KiCad を引く口 (`kicad`) は、置き場を名指しした物 (`serverKicad`) だけを渡す — 機械の控えの索引を引く `localKicad` は渡さない。
 */
export type PublicHost = Omit<Host, 'local'>;

/** 400 で断った理由。`version` は知らない版のプロトコル、`json` は読めない本文、`other` はそのほか。 */
export type Refused = 'version' | 'json' | 'other';

export type AccessEntry = {
  readonly time: string;
  readonly method: string;
  readonly path: string;
  readonly status: number;
  readonly ms: number;
  readonly bytesIn: number;
  /** JSON-RPC のメソッド (知っている名前だけ。ほかは `other`、まとめて送られたら `batch`)。 */
  readonly rpc?: string;
  /** `tools/call` が呼んだ道具 (このサーバーの道具の名前だけ)。 */
  readonly tool?: string;
  /** 400 で断った理由。`server/discover` の `version` は、新しい版を話せる相手の探りで、害は無い。 */
  readonly refused?: Refused;
  /** 思わぬ失敗の、例外の種類と場所。**文面は書かない。** */
  readonly error?: string;
};

export type HttpOptions = {
  readonly host: PublicHost;
  readonly config: Pick<HttpConfig, 'allowedHosts' | 'trustProxy' | 'ratePerMinute'> & Partial<Pick<HttpConfig, 'lang' | 'clientHeader'>>;
  readonly log?: (entry: AccessEntry) => void;
  readonly now?: () => number;
  /** 道具を動かす口 (別のスレッド)。省けば受け口と同じスレッドで動かす。 */
  readonly run?: ToolRunner;
  /** 本文の大きさと、同時に受け取る・抱える要求の数 (省けば `HTTP_LIMITS`)。 */
  readonly limits?: {
    readonly bodyBytes: number;
    readonly inFlight: number;
    readonly receiving?: number;
    readonly receivingPerClient?: number;
    readonly simulatePerClient?: number;
    readonly toolsPerClient?: number;
  };
};

const HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const PATHS = new Set(['/mcp', '/healthz', '/']);
const RPC_METHODS = new Set([
  'initialize', 'server/discover', 'ping', 'tools/list', 'tools/call', 'resources/list', 'resources/read', 'resources/templates/list',
  'prompts/list', 'subscriptions/listen', 'notifications/initialized', 'notifications/cancelled',
]);

const JSON_TYPE = 'application/json; charset=utf-8';
const TEXT_TYPE = 'text/plain; charset=utf-8';

/** ブラウザーの中で動く MCP のクライアントからも呼べるようにする。認証もクッキーも無いので、誰に開けても渡る物は同じ。 */
const CORS_PREFLIGHT = {
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id, last-event-id',
  'access-control-max-age': '86400',
} as const;

type Headers = Readonly<Record<string, string>>;

function rpcError(res: ServerResponse, status: number, message: string, headers: Headers = {}, code = -32000): void {
  res.writeHead(status, { 'content-type': JSON_TYPE, ...headers });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }));
}

function plain(res: ServerResponse, status: number, text: string, headers: Headers = {}): void {
  res.writeHead(status, { 'content-type': TEXT_TYPE, ...headers });
  res.end(text);
}

/** 中継が書いた名前の長さ。越える値は読まない (鍵の表を太らせない)。 */
const CLIENT_NAME_CHARS = 80;

/**
 * 相手を見分ける鍵。回数と順番待ちを数えるのにだけ使い、ログには書かない。
 * 中継が「誰のキーで来たか」を教えてくれるならその名前、無ければ住所。
 */
function clientOf(req: IncomingMessage, { trustProxy, clientHeader = null }: Pick<HttpOptions['config'], 'trustProxy' | 'clientHeader'>): string {
  if (trustProxy) {
    if (clientHeader !== null) {
      // 同じ名前のヘッダーが重なると、Node は `, ` でつないだ 1 つの字にして渡す。中継が最後に足した 1 つだけを読む。
      const written = req.headers[clientHeader];
      const name = (Array.isArray(written) ? written[written.length - 1] : written)?.split(',').pop()?.trim() ?? '';
      // 住所の鍵とぶつからないよう、頭に印を付ける。
      if (name !== '' && name.length <= CLIENT_NAME_CHARS) return `name:${name}`;
    }
    // 手前の中継が最後に足した 1 つだけを信じる (その左は相手が自由に書ける)。
    const forwarded = req.headers['x-forwarded-for'];
    const last = (Array.isArray(forwarded) ? forwarded[forwarded.length - 1] : forwarded)?.split(',').pop()?.trim();
    if (last !== undefined && last !== '') return clientKey(last);
  }
  return clientKey(req.socket.remoteAddress ?? 'unknown');
}

type Body = { readonly ok: true; readonly text: string; readonly bytes: number } | { readonly ok: false };

/** 本文を上限まで読む。越えると分かった所で読むのをやめる。 */
function readBody(req: IncomingMessage, maxBytes: number): Promise<Body> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > maxBytes) return Promise.resolve({ ok: false });
  return new Promise<Body>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const done = (): void => {
      req.off('data', onData).off('end', onEnd).off('error', onError).off('close', onClose);
    };
    const onData = (chunk: Buffer): void => {
      size += chunk.length;
      if (size <= maxBytes) {
        chunks.push(chunk);
        return;
      }
      done();
      // 残りは読み捨てる (受け取りきるまでの時間は、待ち受けの側が切る)。
      req.resume();
      resolve({ ok: false });
    };
    const onEnd = (): void => {
      done();
      resolve({ ok: true, text: Buffer.concat(chunks).toString('utf8'), bytes: size });
    };
    const onError = (error: Error): void => {
      done();
      reject(error);
    };
    const onClose = (): void => {
      done();
      reject(new Error('aborted'));
    };
    req.on('data', onData).on('end', onEnd).on('error', onError).on('close', onClose);
  });
}

type Rpc = { readonly rpc: string; readonly tool?: string; readonly count: number };

/** ログに書く語を、決まった名前の中から選ぶ (要求の中の字をそのまま書かない)。 */
function describeRpc(parsed: unknown, toolNames: ReadonlySet<string>): Rpc {
  if (Array.isArray(parsed)) return { rpc: 'batch', count: parsed.length };
  const message = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as { readonly method?: unknown; readonly params?: unknown };
  const rpc = typeof message.method === 'string' && RPC_METHODS.has(message.method) ? message.method : 'other';
  const params = (typeof message.params === 'object' && message.params !== null ? message.params : {}) as { readonly name?: unknown };
  const tool = rpc === 'tools/call' && typeof params.name === 'string' && toolNames.has(params.name) ? params.name : undefined;
  return { rpc, count: 1, ...(tool === undefined ? {} : { tool }) };
}

const hostnameOf = (header: string | undefined): string => (header ?? '').trim().toLowerCase().replace(/:\d+$/, '');

type Entry = { bytesIn: number; rpc?: string; tool?: string; refused?: Refused; error?: string };

/** SDK が知らせた例外の場所。 */
type Trouble = { where?: string };

/** SDK が 400 で断った理由。**相手が書いた版の字は書かず**、知らない版だったことだけを残す。 */
function refusedBySdk(req: IncomingMessage): Refused {
  return speaksVersionOf(req) ? 'other' : 'version';
}

export function createListener({ host, config, log = () => undefined, now = Date.now, run, limits = HTTP_LIMITS }: HttpOptions): RequestListener {
  const limiter = createRateLimiter({ perMinute: config.ratePerMinute, now });
  const runFor = run === undefined ? undefined : createFairRunner(run, {
    tools: limits.toolsPerClient ?? HTTP_LIMITS.toolsPerClient,
    simulate: limits.simulatePerClient ?? HTTP_LIMITS.simulatePerClient,
  });
  const toolNames = new Set(toolsOf(host).map(({ name }) => name));
  const about = async (): Promise<string> => {
    const engine = await engineIn(host.simulator);
    return `tommie-fence の MCP サーバー (fence-mcp ${VERSION}${engine === null ? '' : `、ngspice ${engine.version}`})。MCP の入口は /mcp です (Streamable HTTP)。\n`;
  };
  const maxReceiving = limits.receiving ?? HTTP_LIMITS.receiving;
  const maxPerClient = limits.receivingPerClient ?? HTTP_LIMITS.receivingPerClient;
  let inFlight = 0;
  /** 本文を受け取っている途中の要求の数 (相手ごと)。 */
  const receiving = new Map<string, number>();
  let receivingAll = 0;

  const busy = (res: ServerResponse): void => {
    rpcError(res, 503, '混んでいます。少し置いてからもう一度呼んでください', { 'retry-after': '1', connection: 'close' });
  };

  /**
   * 本文を受け取る。**受け取っているあいだは、道具を動かす枠 (`inFlight`) を使わない** — 使うと、ゆっくり送る
   * 相手 1 人が枠を埋めて、ほかの人が全員断られる。受け取り中の数には、相手ごとの上限を別に置く。
   */
  async function receive(req: IncomingMessage, who: string): Promise<Body | null> {
    const mine = receiving.get(who) ?? 0;
    if (mine >= maxPerClient || receivingAll >= maxReceiving) return null;
    receiving.set(who, mine + 1);
    receivingAll += 1;
    try {
      return await readBody(req, limits.bodyBytes);
    } finally {
      receivingAll -= 1;
      const left = (receiving.get(who) ?? 1) - 1;
      if (left === 0) receiving.delete(who);
      else receiving.set(who, left);
    }
  }

  const tooMany = (res: ServerResponse, seconds: number): void => {
    rpcError(res, 429, `呼び出しが多すぎます。${seconds} 秒ほど置いてからもう一度呼んでください`, { 'retry-after': String(seconds) });
  };

  async function mcp(req: IncomingMessage, res: ServerResponse, entry: Entry, lang: ServerLang, trouble: Trouble): Promise<void> {
    const who = clientOf(req, config);
    const first = limiter(who);
    if (!first.ok) {
      tooMany(res, first.retryAfterSeconds);
      return;
    }
    const body = await receive(req, who);
    if (body === null) {
      busy(res);
      return;
    }
    if (!body.ok) {
      rpcError(res, 413, `要求が大きすぎます (${limits.bodyBytes} バイトまで)`, { connection: 'close' });
      return;
    }
    entry.bytesIn = body.bytes;
    if (inFlight >= limits.inFlight) {
      busy(res);
      return;
    }
    // 受け取り終えた相手がもう切れていれば、枠を取らない (`close` はもう来ない)。
    if (res.destroyed) return;
    inFlight += 1;
    res.once('close', () => {
      inFlight -= 1;
    });
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.text);
    } catch {
      entry.refused = 'json';
      rpcError(res, 400, 'JSON として読めませんでした', {}, -32700);
      return;
    }
    const { rpc, tool, count } = describeRpc(parsed, toolNames);
    entry.rpc = rpc;
    if (tool !== undefined) entry.tool = tool;
    // まとめて送られた要求は、入っている数だけ数える (1 つの要求に詰めて回数の上限を抜けさせない)。
    if (count > 1) {
      const rest = limiter(who, count - 1);
      if (!rest.ok) {
        tooMany(res, rest.retryAfterSeconds);
        return;
      }
    }

    await answerMcp({
      req,
      res,
      body: parsed,
      createServer: () => createServer(host, lang, runFor?.(who), req.headers['user-agent']),
      onError: (error) => {
        // 断っただけの要求でも呼ばれる。失敗として残すのは、500 で返したときだけ。
        trouble.where = whereOf(error);
      },
    });
  }

  async function serve(req: IncomingMessage, res: ServerResponse, path: string, entry: Entry, lang: ServerLang, trouble: Trouble): Promise<void> {
    res.setHeader('access-control-allow-origin', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_PREFLIGHT);
      res.end();
      return;
    }
    if (path === '/healthz') {
      plain(res, 200, 'ok\n');
      return;
    }
    // DNS の付け替えで、別の名前からこのサーバーへ向けさせる手を断つ (名前を決めてあるときだけ見る)。
    if (config.allowedHosts.length > 0 && !config.allowedHosts.includes(hostnameOf(req.headers.host))) {
      rpcError(res, 403, 'この名前では受け付けていません');
      return;
    }
    if (path === '/') {
      plain(res, 200, await about());
      return;
    }
    if (path !== '/mcp') {
      plain(res, 404, '見つかりません。MCP の入口は /mcp です。\n');
      return;
    }
    if (req.method !== 'POST') {
      // 状態を持たないので、サーバーから送り続ける口 (GET) も、セッションを閉じる口 (DELETE) も無い。
      rpcError(res, 405, 'POST だけを受け付けます', { allow: 'POST, OPTIONS' });
      return;
    }
    await mcp(req, res, entry, lang, trouble);
  }

  return (req, res) => {
    const started = now();
    let path = 'other';
    // AI が読む言葉は、アドレスの `?lang=en` が先。無ければ設定 (`FENCE_MCP_LANG`)、それも無ければ日本語。
    let lang: ServerLang = config.lang ?? 'ja';
    try {
      const { pathname, searchParams } = new URL(req.url ?? '/', 'http://localhost');
      if (PATHS.has(pathname)) path = pathname;
      const asked = searchParams.get('lang');
      if (isServerLang(asked)) lang = asked;
    } catch {
      // 読めない道は other のまま 404 にする。
    }
    const entry: Entry = { bytesIn: 0 };
    const trouble: Trouble = {};
    res.once('close', () => {
      if (res.statusCode === 400) entry.refused ??= refusedBySdk(req);
      if (res.statusCode >= 500 && trouble.where !== undefined) entry.error ??= trouble.where;
      log({
        time: new Date(started).toISOString(),
        method: HTTP_METHODS.has(req.method ?? '') ? (req.method ?? 'other') : 'other',
        path,
        status: res.statusCode,
        ms: now() - started,
        ...entry,
      });
    });
    serve(req, res, path, entry, lang, trouble).catch((error: unknown) => {
      entry.error = whereOf(error);
      if (res.headersSent || res.destroyed) {
        res.destroy();
        return;
      }
      rpcError(res, 500, 'サーバーの中で失敗しました', {}, -32603);
    });
  };
}
