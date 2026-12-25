import { THEME_CSS } from './theme.ts';

/**
 * マップの中 (iframe) で動く側の **VS Code の外での入口**。束ねると
 * `dist/map.web.js` になる (`fence-kit/map.web.js`)。中身は拡張の webview と
 * 同じ `map.ts` — 掴む・置く・消すの決め事は 3 つのフェンスで同じもので、
 * 宿主が違っても 1 本を読む。
 *
 * ここが足すのは、VS Code が webview に与えているものの肩代わり 2 つだけ:
 * 送り口 (`acquireVsCodeApi`) と、色の変数 (`--vscode-*`)。3 つ目のシム
 * (`DocLike`) は宿主の頁の側 (殻の `SessionHost`) にある。
 * playground が最初の宿主で、QR ノートが 2 つ目になったので引き上げた
 * (52 の docs/59)。
 */

/**
 * 中はホストの出す `srcdoc` で、出所はホストの頁と同じ。**ホストが枠を砂場 (sandbox) に入れていると出所は `null` になる**ので、
 * そのときだけは出所で相手を絞れない。
 */
const HOST_ORIGIN = window.origin === 'null' ? null : window.origin;

/** 送り先は親の頁。出所が分かるときは、その出所の頁にだけ渡す。 */
const api = { postMessage: (message: unknown): void => window.parent.postMessage(message, HOST_ORIGIN ?? '*') };

/**
 * **親の頁から来た知らせだけを通す。** 知らせの中身 (図・一覧・帯) は中へそのまま流し込むので、
 * この窓を掴んだよその頁 (開いた側の頁や、頁を枠に入れた側の頁) にも書かせると、図を差し替えたり、中を別の頁へ移したりできる。
 * `map.ts` より先に、捕まえる段で聞いて、よそからの知らせはここで止める。VS Code の webview は外から窓を掴めないので、この入口だけが持つ。
 */
window.addEventListener('message', (event: MessageEvent<unknown>) => {
  const fromHost = event.source === window.parent && (HOST_ORIGIN === null || event.origin === HOST_ORIGIN);
  if (!fromHost) event.stopImmediatePropagation();
}, true);

(window as unknown as { acquireVsCodeApi: () => typeof api }).acquireVsCodeApi = () => api;

const style = document.createElement('style');
style.textContent = THEME_CSS;
document.head.append(style);

/**
 * **色と送り口を用意してから**中身を動かす。`map.ts` は読み込んだ瞬間に
 * `acquireVsCodeApi()` を呼ぶので、静的な import (先に評価される) では
 * 送り口が無くて止まる。束ねると 1 本の中に畳まれる (iife なので切り離さない)。
 */
export const started: Promise<void> = import('./map.ts').then(() => {
  // 開いた直後は全体を見せる。拡張のパネルは人が大きさを決められるが、
  // 頁の枠は決め打ちなので、初めから図が枠に収まっているほうがよい。
  document.querySelector<HTMLButtonElement>('.kc-fit')?.click();
});
