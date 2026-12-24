import type { IncomingMessage, ServerResponse } from 'node:http';
import { NodeStreamableHTTPServerTransport, toNodeHandler, toWebRequest } from '@modelcontextprotocol/node';
import { createMcpHandler, isLegacyRequest, SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/server';
import type { McpServer } from '@modelcontextprotocol/server';

/**
 * MCP の要求 1 つに、相手の話す版で答える。**状態を持たない** — 要求 1 つごとにサーバーを作り、返し終えたら捨てる。
 *
 * - 2026-07-28 版: 握手 (`initialize`) が無く、要求 1 つずつが自分の版を名乗る。始めに `server/discover` で尋ねてくる
 * - 2025-11-25 版まで: 今までどおり握手から始める。返事は JSON 1 つ (SDK に任せると SSE になるので、自分でつなぐ)
 */

/** 握手の無い版のうち、答えられる物。SDK は一覧を公開していないので、ここに書く (試験が SDK の答えと突き合わせる)。 */
export const MODERN_PROTOCOL_VERSIONS: readonly string[] = ['2026-07-28'];

/** ヘッダーが名乗る版に答えられるか。名乗らない相手 (古い版) には答えられる。 */
export function speaksVersionOf(req: IncomingMessage): boolean {
  const version = req.headers['mcp-protocol-version'];
  return typeof version !== 'string' || MODERN_PROTOCOL_VERSIONS.includes(version) || SUPPORTED_PROTOCOL_VERSIONS.includes(version);
}

export type Exchange = {
  readonly req: IncomingMessage;
  readonly res: ServerResponse;
  /** 読み終えた本文 (JSON として読めた物)。 */
  readonly body: unknown;
  readonly createServer: () => McpServer;
  /** SDK の中の知らせ (断った要求と、返事にならなかった例外の両方が来る)。 */
  readonly onError: (error: Error) => void;
};

export async function answerMcp(exchange: Exchange): Promise<void> {
  const { req, body } = exchange;
  const legacy = await isLegacyRequest(await toWebRequest(req, body), body);
  await (legacy ? answerLegacy(exchange) : answerModern(exchange));
}

async function answerModern({ req, res, body, createServer, onError }: Exchange): Promise<void> {
  // 道具もリソースも動いている間に変わらないので、変わったことの知らせ (`subscriptions/listen`) は受けない。
  // 受けると、相手がつないでいる間ずっと要求が 1 つ開いたままになり、同時に抱える数の枠を占める。
  const handler = createMcpHandler(createServer, { legacy: 'reject', maxSubscriptions: 0, onerror: onError });
  await toNodeHandler(handler, { onerror: onError })(req, res, body);
}

async function answerLegacy({ req, res, body, createServer }: Exchange): Promise<void> {
  const server = createServer();
  const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.once('close', () => {
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
