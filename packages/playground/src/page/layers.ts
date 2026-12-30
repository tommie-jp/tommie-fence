import { LAYER_LABELS, hideLayers, layersOf, toggleLayer } from 'fence-kit';
import type { FigureLayer } from 'fence-kit';
import { els } from './els.ts';

/**
 * Markdown の窓の図と、その層 (基板・配線・部品・はんだ・文字など) を出し入れする釦。
 * どれを隠したかは、字を直しても・別のフェンスへ移っても続ける (保存はしない)。
 */

let svg = '';
let hidden: readonly FigureLayer[] = [];

/** 隠している層を除いた図。窓に出す図と、コピーする図で同じ物を使う。 */
export const visibleFigure = (whole: string): string => hideLayers(whole, hidden);

const paint = (): void => { els.figure.innerHTML = visibleFigure(svg); };

function buttonOf(name: FigureLayer): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset['layer'] = name;
  button.textContent = LAYER_LABELS.ja[name];
  button.setAttribute('aria-pressed', hidden.includes(name) ? 'false' : 'true');
  button.addEventListener('click', () => {
    hidden = toggleLayer(hidden, name);
    button.setAttribute('aria-pressed', hidden.includes(name) ? 'false' : 'true');
    paint();
  });
  return button;
}

/** 図を出す (空なら消す)。釦は、その図にある層の分だけ並べる。 */
export function showFigure(next: string): void {
  svg = next;
  paint();
  const layers = layersOf(svg);
  els.layers.hidden = layers.length < 2;
  els.layers.replaceChildren(...(layers.length < 2 ? [] : ['レイヤー', ...layers.map(buttonOf)]));
}
