/**
 * 画面の見た目。色と字は、宿主が渡す変数 (`--color-…` `--font-…`) があればそれを使い、無ければ自分の値を使う。
 * **図は必ず白い紙の上に置く** — 図は白地で読むように描いてある (暗い画面でも同じ)。
 */
export const STYLE = `
:root{color-scheme:light dark;--bg:var(--color-background-primary,#ffffff);--fg:var(--color-text-primary,#1f1f1f);--dim:var(--color-text-secondary,#5f5f5f);--line:var(--color-border-primary,#d9d9d9);--soft:var(--color-background-secondary,#f4f4f4);--bad:var(--color-text-danger,#b3261e);--good:var(--color-text-success,#1e7b34)}
:root[data-theme="dark"]{--bg:var(--color-background-primary,#1f1f1f);--fg:var(--color-text-primary,#ededed);--dim:var(--color-text-secondary,#a8a8a8);--line:var(--color-border-primary,#4a4a4a);--soft:var(--color-background-secondary,#2b2b2b);--bad:var(--color-text-danger,#ff8a80);--good:var(--color-text-success,#7bd88f)}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:transparent}
body{color:var(--fg);font:14px/1.5 var(--font-sans,system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif)}
main{padding:calc(12px + var(--safe-top,0px)) calc(12px + var(--safe-right,0px)) calc(12px + var(--safe-bottom,0px)) calc(12px + var(--safe-left,0px));background:var(--bg)}
.head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin:0 0 8px}
h2{font-size:15px;font-weight:600;margin:0;flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
h3{font-size:13px;font-weight:600;margin:0 0 2px}
.kind{font:12px var(--font-mono,ui-monospace,monospace);color:var(--dim);border:1px solid var(--line);border-radius:4px;padding:0 4px}
.status{font-size:12px;white-space:nowrap}
.status.good{color:var(--good)}
.status.bad,.list.bad h3,.said.bad{color:var(--bad)}
.stage{background:#ffffff;border:1px solid var(--line);border-radius:6px;overflow:auto;max-height:var(--cap,560px);text-align:center;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y}
.stage img{display:inline-block;vertical-align:top;max-width:100%;max-height:calc(var(--cap,560px) - 4px);height:auto}
.stage.zoomed img{max-width:none;max-height:none}
.stage.zoomed{cursor:grab;user-select:none;-webkit-user-select:none}
.stage.dragging{cursor:grabbing}
:root[data-display="fullscreen"] main{height:100vh;display:flex;flex-direction:column;overflow:auto}
:root[data-display="fullscreen"] main>*{flex-shrink:0}
:root[data-display="fullscreen"] .stage{flex:1 1 0;min-height:60vh;max-height:none;container-type:size}
:root[data-display="fullscreen"] .stage:not(.zoomed) img{width:min(100cqw,calc(100cqh * var(--ratio,1)));height:auto;max-width:100%;max-height:none}
.toolbar{display:flex;align-items:center;gap:6px;margin:8px 0 0;flex-wrap:wrap}
.layers{display:flex;align-items:center;gap:6px;margin:6px 0 0;flex-wrap:wrap}
.layers .quiet{margin:0;font-size:12px}
.layer[aria-pressed="true"]{border-color:var(--fg)}
.layer[aria-pressed="false"]{color:var(--dim);background:transparent;border-style:dashed;text-decoration:line-through}
.gap{flex:1 1 auto}
button{font:inherit;color:var(--fg);background:var(--soft);border:1px solid var(--line);border-radius:6px;padding:4px 10px;min-height:32px;cursor:pointer}
button:focus-visible{outline:2px solid var(--color-ring-primary,#4c8bf5);outline-offset:1px}
.tabs{display:flex;gap:4px;flex-wrap:wrap;margin:0 0 10px}
.tab.on{background:var(--bg);border-color:var(--fg);font-weight:600}
.tab.bad{color:var(--bad)}
.list{margin:10px 0 0}
.list ul{margin:0;padding:0 0 0 18px}
.list li{font:12px/1.5 var(--font-mono,ui-monospace,monospace);white-space:pre-wrap;overflow-wrap:anywhere}
.quiet{color:var(--dim);margin:8px 0 0}
.said{font:12px/1.5 var(--font-mono,ui-monospace,monospace);white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
.address{width:100%;font:12px var(--font-mono,ui-monospace,monospace);color:var(--fg);background:var(--soft);border:1px solid var(--line);border-radius:6px;margin:4px 0 0}
`;
