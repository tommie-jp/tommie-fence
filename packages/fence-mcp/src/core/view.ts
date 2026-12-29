/**
 * 会話の中に図を出す画面 (MCP Apps)。道具 `fence_render` に「結果はこの画面で見せる」と書き添え、
 * 画面そのもの (1 つの HTML) をリソースとして出す。画面を知らない相手は、書き添えを読み飛ばす。
 */

/** 画面のリソースのアドレス。 */
export const VIEW_URI = 'ui://tommie-fence/figure.html';

/** MCP Apps が決めている、画面の MIME タイプ。 */
export const VIEW_MIME = 'text/html;profile=mcp-app';

/** 画面を付ける道具。 */
export const VIEW_TOOL = 'fence_render';

/**
 * 画面の「外」についての申告。**外へは何も読みに行かない** (CSP の申告を書かない = 全部止まる)。
 * 図は結果に入っている画像を `data:` で出す。枠線は宿主に引いてもらう。
 * 頼む権限は、コピーのボタンが使うクリップボードへの書き込みだけ (読むことは頼まない)。渡すかは宿主が決める。
 */
export const VIEW_META = { ui: { prefersBorder: true, permissions: { clipboardWrite: {} } } } as const;

/** 道具に書き添える印。古い宿主が読む書き方 (`ui/resourceUri`) も並べる (公式の `registerAppTool` と同じ)。 */
export const VIEW_TOOL_META = { ui: { resourceUri: VIEW_URI }, 'ui/resourceUri': VIEW_URI } as const;
