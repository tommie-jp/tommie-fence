import { VERSION } from '../core/version.ts';
import { createLink, isBag } from './link.ts';
import type { Bag } from './link.ts';
import { markupOf } from './markup.ts';
import type { ViewLang, ViewState } from './markup.ts';
import { isVector, modelOf, vectorOf, withImage } from './model.ts';

/**
 * 会話の中に図を出す画面の入口。**ブラウザーの中 (宿主が作る枠の中) で動く。** 決まりは `link.ts`、
 * 中身は `model.ts` と `markup.ts` にあり、ここは DOM につなぐだけ。
 *
 * DOM の型は `tsconfig.view.json` が見る (本体の tsconfig はここを外している)。
 */

const ZOOM = { min: 1, max: 6, step: 1.5 } as const;

const root = document.getElementById('app');
const html = document.documentElement;

let state: ViewState = {
  lang: navigator.language.toLowerCase().startsWith('ja') ? 'ja' : 'en',
  phase: 'waiting',
  model: null,
  selected: 0,
  unopened: null,
  fetching: false,
};
/** 道具の引数 (画像が届かなかったときに、同じ引数で描き直してもらう)。 */
let input: Bag | null = null;
let capabilities: Bag = {};
let ready = false;
/** 1 = 枠に収まる大きさ。 */
let zoom = 1;
/** 枠に収めたときの図の幅 (px)。拡大はこの幅から数える。 */
let fitWidth = 0;
/** 届いた結果の世代。古い結果のために取った SVG を、新しい図に差し込まない。 */
let generation = 0;
/** この結果で、SVG を取りに行った図の番号 (取れなくても 2 度は行かない)。 */
const sharpened = new Set<number>();

const link = createLink((message) => {
  window.parent.postMessage(message, '*');
}, { name: 'tommie-fence-figure', version: VERSION }, {
  onInput(args) {
    input = args;
  },
  onResult(result) {
    show(result);
    void refine();
  },
  onCancelled() {
    update({ phase: 'cancelled' });
  },
  onContext: applyContext,
});

function reportSize(): void {
  if (!ready) return;
  const { width, height } = html.getBoundingClientRect();
  link.sizeChanged(width, height);
}

function applyZoom(): void {
  const stage = document.getElementById('stage');
  const image = document.getElementById('figure');
  if (stage === null || !(image instanceof HTMLImageElement)) return;
  if (zoom === 1) {
    stage.classList.remove('zoomed');
    image.style.width = '';
    return;
  }
  if (fitWidth === 0) fitWidth = image.clientWidth;
  stage.classList.add('zoomed');
  image.style.width = `${Math.round(fitWidth * zoom)}px`;
}

function paint(): void {
  if (root === null) return;
  // 描き直すと枠ごと作り直すので、拡大して見ていた場所を覚えて戻す。
  const before = document.getElementById('stage');
  const [left, top] = before === null ? [0, 0] : [before.scrollLeft, before.scrollTop];
  root.innerHTML = markupOf(state);
  applyZoom();
  const after = document.getElementById('stage');
  if (after !== null) {
    after.scrollLeft = left;
    after.scrollTop = top;
  }
  reportSize();
}

function update(changed: Partial<ViewState>): void {
  state = { ...state, ...changed };
  paint();
}

function show(result: Bag): void {
  zoom = 1;
  fitWidth = 0;
  generation += 1;
  sharpened.clear();
  update({ phase: 'ready', model: modelOf(result), selected: 0, unopened: null, fetching: false });
}

/**
 * 描けた図があるのに画像が届いていなければ (宿主が結果から画像を落とした)、同じ引数でもう 1 度描いてもらう。
 * 宿主が道具を取り次げないときは何もしない。
 */
async function fetchImages(): Promise<void> {
  if (state.model === null || !state.model.missingImages || input === null || !isBag(capabilities['serverTools'])) return;
  update({ fetching: true });
  try {
    const result = await link.callTool('fence_render', { ...input, format: 'png' });
    if (!modelOf(result).missingImages) {
      show(result);
      return;
    }
  } catch {
    // 取れなければ「画像が届いていません」と出す。
  }
  update({ fetching: false });
}

/**
 * 見ている図を SVG に差し替える (拡大してもぼけない)。モデルに見せる図は PNG のままで、SVG は画面だけが取る。
 * 宿主が道具を取り次げない・SVG が長すぎる・描けなかったときは、PNG のまま。
 */
async function sharpen(): Promise<void> {
  const figure = state.model?.figures[state.selected];
  if (figure === undefined || figure.image === null || isVector(figure) || sharpened.has(figure.index)) return;
  if (input === null || !isBag(capabilities['serverTools'])) return;
  sharpened.add(figure.index);
  const asked = generation;
  try {
    const result = await link.callTool('fence_render', { ...input, figure: figure.index, format: 'svg', standalone: true });
    const image = vectorOf(result, figure.index);
    if (image === null || asked !== generation || state.model === null) return;
    update({ model: withImage(state.model, figure.index, image) });
  } catch {
    // 取れなければ PNG のまま。
  }
}

/** 画像が届いていなければ取り直し、そのあと見ている図を SVG にする。 */
async function refine(): Promise<void> {
  await fetchImages();
  await sharpen();
}

function applyContext(context: Bag): void {
  const { theme, locale, styles } = context;
  if (theme === 'light' || theme === 'dark') html.dataset['theme'] = theme;
  if (isBag(styles) && isBag(styles['variables'])) {
    for (const [name, value] of Object.entries(styles['variables'])) {
      if (name.startsWith('--') && typeof value === 'string') html.style.setProperty(name, value);
    }
  }
  if (typeof locale === 'string') {
    const lang: ViewLang = locale.toLowerCase().startsWith('ja') ? 'ja' : 'en';
    if (lang !== state.lang) update({ lang });
  }
}

async function openLink(url: string): Promise<void> {
  try {
    const answer = await link.openLink(url);
    if (answer['isError'] === true) update({ unopened: url });
  } catch {
    update({ unopened: url });
  }
}

root?.addEventListener('click', (event) => {
  const button = event.target instanceof Element ? event.target.closest('button[data-act]') : null;
  if (!(button instanceof HTMLElement)) return;
  const figure = state.model?.figures[state.selected];
  switch (button.dataset['act']) {
    case 'pick':
      zoom = 1;
      fitWidth = 0;
      update({ selected: Number(button.dataset['value'] ?? 0), unopened: null });
      void sharpen();
      break;
    case 'zoom-in':
      // 枠に収めた幅は、最初に拡大するときに測る。
      zoom = Math.min(ZOOM.max, zoom * ZOOM.step);
      applyZoom();
      break;
    case 'zoom-out':
      zoom = Math.max(ZOOM.min, zoom / ZOOM.step);
      if (zoom < 1.01) zoom = 1;
      applyZoom();
      break;
    case 'fit':
      zoom = 1;
      applyZoom();
      break;
    case 'open':
      if (figure?.link != null) void openLink(figure.link);
      break;
    default:
      break;
  }
});

window.addEventListener('message', (event) => {
  // 宿主 (この枠の親) からの字だけを聞く。
  if (event.source === window.parent) link.receive(event.data);
});

new ResizeObserver(reportSize).observe(html);

paint();
link.start().then((welcome) => {
  capabilities = welcome.capabilities;
  ready = true;
  applyContext(welcome.context);
  reportSize();
  void refine();
}).catch(() => {
  // 宿主が答えなければ、待っている表示のまま (MCP Apps を知らない所で開かれた)。
});
