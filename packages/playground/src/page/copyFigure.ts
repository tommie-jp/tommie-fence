import { copyImage, svgAddress } from 'fence-kit/clipboard';
import { els } from './els.ts';
import { visibleFigure } from './layers.ts';
import { say, warn } from './log.ts';
import { outputOf } from './paint.ts';
import { ws } from './workspace.ts';

/**
 * いまのフェンスの**公開する図**を、PNG の画像としてクリップボードへ写す釦。
 * 帯と Markdown の窓の 2 か所にある (帯は、開いている窓の後ろに隠れる)。
 * 窓が閉じている間は図を描いていないので、押したときに描く。
 */

const BUTTONS = [els.copyFigure, els.copyFigureMd] as const;
const LABEL = '図をコピー';

/** 結果を釦の字で見せる時間。窓の中と畳んだ姿では、帯の一言が見えない。 */
const SHOWN_MS = 2_000;

export function syncCopyFigure(): void {
  const hidden = ws.current() === null;
  for (const button of BUTTONS) button.hidden = hidden;
}

async function copy(button: HTMLButtonElement): Promise<void> {
  const fence = ws.current();
  if (fence === null) return;
  const svg = visibleFigure(outputOf(fence).svg);
  // 読めない所だけのフェンスでは、図が無い。
  const drawn = svg.trimStart().startsWith('<svg');
  // 押した直後に書き始めないと断るブラウザーがあるので、`copyImage` の前では何も待たない。
  const ok = drawn && await copyImage(svgAddress(svg));
  if (ok) say('図をコピーしました (PNG)');
  else warn(drawn ? '図をコピーできませんでした。このブラウザーは、画像のコピーを許していません' : '図が描けていないので、コピーできません');
  button.textContent = ok ? 'コピーしました' : 'コピーできません';
  window.setTimeout(() => { button.textContent = LABEL; }, SHOWN_MS);
}

export function listenCopyFigure(): void {
  for (const button of BUTTONS) button.addEventListener('click', () => void copy(button));
}
