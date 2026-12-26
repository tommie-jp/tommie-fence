/**
 * 会話の中の画面 (MCP Apps の View) が、宿主 (Claude の画面) と話す決まり。**DOM を知らない** —
 * 送る口 (`post`) と受け取った 1 通 (`receive`) だけでできていて、試験は公式の宿主側の実装と直につなぐ。
 *
 * 決まりは JSON-RPC 2.0。画面から先に `ui/initialize` を送り、返事を受けたら
 * `ui/notifications/initialized` を送る。そのあと宿主が、道具の引数 (`tool-input`) と結果 (`tool-result`) を知らせてくる。
 * 公式のライブラリ (`@modelcontextprotocol/ext-apps` の `App`) を束ねると画面が 300 KB を越えるので、
 * 使う分だけを書いた (試験は公式の `AppBridge` を相手に回す)。
 */

/** MCP Apps の決まりの版。 */
export const UI_PROTOCOL_VERSION = '2026-01-26';

/** 返事を待つ長さ。回路図は TeX を回すので、道具を呼ぶときは長めに待つ。 */
export const WAIT_MS = { handshake: 10_000, tool: 90_000, link: 10_000 } as const;

export type Bag = Readonly<Record<string, unknown>>;

export const isBag = (value: unknown): value is Bag => typeof value === 'object' && value !== null && !Array.isArray(value);

/** 握手の返事。使うのは、宿主にできること (`hostCapabilities`) と、まわりの様子 (`hostContext`) だけ。 */
export type Welcome = { readonly capabilities: Bag; readonly context: Bag };

export type LinkHandlers = {
  /** 道具の引数が届いた。 */
  readonly onInput?: (args: Bag) => void;
  /** 道具の結果が届いた (MCP の CallToolResult)。 */
  readonly onResult?: (result: Bag) => void;
  /** 道具が取り消された。 */
  readonly onCancelled?: () => void;
  /** まわりの様子 (色・言葉・大きさ) が変わった。変わった分だけ届く。 */
  readonly onContext?: (changed: Bag) => void;
};

/** 画面の出し方。会話の中か、全画面か。 */
export type DisplayMode = 'inline' | 'fullscreen';

export type Link = {
  /** 握手をする。 */
  readonly start: () => Promise<Welcome>;
  /** 宿主から届いた 1 通を渡す。決まりに合わない物は捨てる。 */
  readonly receive: (message: unknown) => void;
  /** 宿主を通して、同じサーバーの道具を呼ぶ。 */
  readonly callTool: (name: string, args: Bag) => Promise<Bag>;
  /** 宿主に、外のリンクを開いてもらう。 */
  readonly openLink: (url: string) => Promise<Bag>;
  /** 宿主に、画面の出し方を替えてもらう。返事の `mode` が、実際になった出し方。 */
  readonly requestDisplayMode: (mode: DisplayMode) => Promise<Bag>;
  /** 中身の大きさが変わったと知らせる。 */
  readonly sizeChanged: (width: number, height: number) => void;
};

export class LinkError extends Error {}

type Waiting = { readonly resolve: (result: Bag) => void; readonly reject: (error: Error) => void; readonly timer: ReturnType<typeof setTimeout> };

export function createLink(
  post: (message: Bag) => void,
  info: { readonly name: string; readonly version: string },
  handlers: LinkHandlers = {},
): Link {
  const waiting = new Map<number, Waiting>();
  let nextId = 1;

  const request = (method: string, params: Bag, waitMs: number): Promise<Bag> =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new LinkError(`${method}: no answer`));
      }, waitMs);
      waiting.set(id, { resolve, reject, timer });
      post({ jsonrpc: '2.0', id, method, params });
    });

  const notify = (method: string, params: Bag): void => {
    post({ jsonrpc: '2.0', method, params });
  };

  /** 宿主からの返事。待っている頼みごとに渡す。 */
  function answered(id: unknown, message: Bag): void {
    if (typeof id !== 'number') return;
    const held = waiting.get(id);
    if (held === undefined) return;
    waiting.delete(id);
    clearTimeout(held.timer);
    if (isBag(message['error'])) {
      const said = message['error']['message'];
      held.reject(new LinkError(typeof said === 'string' ? said : 'error'));
    } else {
      held.resolve(isBag(message['result']) ? message['result'] : {});
    }
  }

  /** 宿主からの頼みごと。答えられる物は 2 つだけ (終わる前の合図と、生きているかの確かめ)。 */
  function asked(id: string | number, method: string): void {
    if (method === 'ui/resource-teardown' || method === 'ping') {
      post({ jsonrpc: '2.0', id, result: {} });
    } else {
      post({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  }

  function told(method: string, params: Bag): void {
    switch (method) {
      case 'ui/notifications/tool-input':
        handlers.onInput?.(isBag(params['arguments']) ? params['arguments'] : {});
        break;
      case 'ui/notifications/tool-result':
        handlers.onResult?.(params);
        break;
      case 'ui/notifications/tool-cancelled':
        handlers.onCancelled?.();
        break;
      case 'ui/notifications/host-context-changed':
        handlers.onContext?.(params);
        break;
      default:
        // 知らない知らせは聞き流す (決まりが先に進んでも落ちない)。
        break;
    }
  }

  return {
    async start() {
      const result = await request('ui/initialize', {
        appInfo: info,
        // ここに書いた出し方だけを頼める。
        appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
        protocolVersion: UI_PROTOCOL_VERSION,
      }, WAIT_MS.handshake);
      notify('ui/notifications/initialized', {});
      return {
        capabilities: isBag(result['hostCapabilities']) ? result['hostCapabilities'] : {},
        context: isBag(result['hostContext']) ? result['hostContext'] : {},
      };
    },
    receive(message) {
      if (!isBag(message) || message['jsonrpc'] !== '2.0') return;
      const { id, method } = message;
      if (typeof method !== 'string') {
        answered(id, message);
      } else if (typeof id === 'string' || typeof id === 'number') {
        asked(id, method);
      } else {
        told(method, isBag(message['params']) ? message['params'] : {});
      }
    },
    requestDisplayMode: (mode) => request('ui/request-display-mode', { mode }, WAIT_MS.link),
    callTool: (name, args) => request('tools/call', { name, arguments: args }, WAIT_MS.tool),
    openLink: (url) => request('ui/open-link', { url }, WAIT_MS.link),
    sizeChanged(width, height) {
      notify('ui/notifications/size-changed', { width: Math.ceil(width), height: Math.ceil(height) });
    },
  };
}
