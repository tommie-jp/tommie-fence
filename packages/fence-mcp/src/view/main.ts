import { copyImage, copyText } from 'fence-kit/clipboard';
import { isFigureLayer, toggleLayer } from 'fence-kit/layers';
import { VERSION } from '../core/version.ts';
import { createLink, isBag } from './link.ts';
import type { Bag } from './link.ts';
import { markupOf } from './markup.ts';
import type { Copied, ViewLang, ViewState } from './markup.ts';
import { figureLayers, imageHiding, isVector, modelOf, vectorOf, withImage } from './model.ts';

/**
 * 会話の中に図を出す画面の入口。**ブラウザーの中 (宿主が作る枠の中) で動く。** 決まりは `link.ts`、
 * 中身は `model.ts` と `markup.ts` にあり、ここは DOM につなぐだけ。
 *
 * DOM の型は `tsconfig.view.json` が見る (本体の tsconfig はここを外している)。
 */

const ZOOM = { min: 1, max: 6, step: 1.5 } as const;

/** 横にしたスマホで、図の枠に使う高さ (画面の高さに対する割合)。残りは題とボタンとアプリの帯。 */
const LANDSCAPE_SHARE = 0.65;

/** ホイール 1 px あたりの拡大の強さ (指数)。`ctrl` 付きはトラックパッドのピンチで、届く値が小さい。1 回分は `limit` まで。 */
const WHEEL = { rate: 0.0016, pinchRate: 0.01, limit: 0.25, line: 16, page: 400 } as const;

const root = document.getElementById('app');
const html = document.documentElement;

let state: ViewState = {
  lang: navigator.language.toLowerCase().startsWith('ja') ? 'ja' : 'en',
  phase: 'waiting',
  model: null,
  selected: 0,
  unopened: null,
  fetching: false,
  canFullscreen: false,
  fullscreen: false,
  hidden: [],
  copied: null,
};
/** 道具の引数 (画像が届かなかったときに、同じ引数で描き直してもらう)。 */
let input: Bag | null = null;
let capabilities: Bag = {};
let ready = false;
/**
 * ホイールを回し始めたときに、カーソルの下にあった図の上の点。図が枠より狭い間は中央に寄って動くので、
 * 1 回ごとに測り直すと、点がカーソルから離れていく。カーソルを動かすか、ほかの操作で倍率・場所が変わったら測り直す。
 */
let wheelAt: { readonly x: number; readonly y: number; readonly u: number; readonly v: number } | null = null;
/** マウスで図を引いている間の、始めの場所。 */
let drag: { readonly x: number; readonly y: number; readonly left: number; readonly top: number } | null = null;
/** 1 = 枠に収まる大きさ。 */
let zoom = 1;
/** 枠に収めたときの図の幅 (px)。拡大はこの幅から数える。 */
let fitWidth = 0;
/**
 * ピンチで拡大しているときの枠の高さ (px)。枠が図と一緒に伸びると、つまんだ点が指の下から逃げる。
 * null なら図に合わせて伸びる (ボタンの拡大)。
 */
let frameHeight: number | null = null;
/** 枠の真ん中に見えている所 (図の幅・高さに対する割合)。回したあとでは元の枠の幅が分からないので、先に控えておく。 */
let centre = { u: 0.5, v: 0.5 };
/** 最後に見た画面の幅。 */
let seenWidth = window.innerWidth;
/** 届いた結果の世代。古い結果のために取った SVG を、新しい図に差し込まない。 */
let generation = 0;
/** この結果で、SVG を取りに行った図の番号 (取れなくても 2 度は行かない)。 */
const sharpened = new Set<number>();

/**
 * 2 本指のピンチ。始めの間合いと倍率、始めに指の真ん中にあった図の上の点 (図の幅・高さに対する割合) を覚える。
 * 前の出来事との差を積まないので、指が 1 本ずつ動いても倍率と場所が揺れない。
 */
let pinch: { readonly gap: number; readonly zoom: number; readonly u: number; readonly v: number } | null = null;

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
  // 全画面の大きさは宿主が決める。
  if (!ready || state.fullscreen) return;
  const { width, height } = html.getBoundingClientRect();
  link.sizeChanged(width, height);
}

function markCentre(): void {
  const stage = document.getElementById('stage');
  if (stage === null || window.innerWidth !== seenWidth) return;
  centre = {
    u: (stage.scrollLeft + stage.clientWidth / 2) / (stage.scrollWidth || 1),
    v: (stage.scrollTop + stage.clientHeight / 2) / (stage.scrollHeight || 1),
  };
}

/** 全画面で枠いっぱいに出すために、図の縦横比を見た目の側へ渡す。 */
function shapeImage(): void {
  const image = document.getElementById('figure');
  if (!(image instanceof HTMLImageElement)) return;
  const set = (): void => {
    if (image.naturalWidth > 0 && image.naturalHeight > 0) {
      image.style.setProperty('--ratio', String(image.naturalWidth / image.naturalHeight));
    }
  };
  image.addEventListener('load', set);
  set();
}

function applyZoom(): void {
  const stage = document.getElementById('stage');
  const image = document.getElementById('figure');
  if (stage === null || !(image instanceof HTMLImageElement)) return;
  if (zoom === 1) {
    stage.classList.remove('zoomed');
    stage.style.height = '';
    image.style.width = '';
    // 枠の大きさは変わりうる (窓の高さだけのときは知らせが来ない) ので、次に拡大するときに測り直す。
    fitWidth = 0;
    return;
  }
  if (fitWidth === 0) fitWidth = image.clientWidth;
  stage.classList.add('zoomed');
  stage.style.height = frameHeight === null ? '' : `${frameHeight}px`;
  image.style.width = `${Math.round(fitWidth * zoom)}px`;
  markCentre();
}

function paint(): void {
  if (root === null) return;
  // 描き直すと枠ごと作り直すので、拡大して見ていた場所を覚えて戻す。
  const before = document.getElementById('stage');
  const [left, top] = before === null ? [0, 0] : [before.scrollLeft, before.scrollTop];
  root.innerHTML = markupOf(state);
  wheelAt = null;
  shapeImage();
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

/**
 * 層を出し入れする。画面は組み直さず、図の画像と釦の印だけを替える — 組み直すと、新しい画像を読み終えるまで
 * 図の高さが無くなり、拡大して見ていた場所がずれる (押した釦の焦点も外れる)。
 */
function switchLayer(button: HTMLElement): void {
  const name = button.dataset['value'];
  const image = document.getElementById('figure');
  const figure = state.model?.figures[state.selected];
  if (!isFigureLayer(name) || figure === undefined || !(image instanceof HTMLImageElement)) return;
  state = { ...state, hidden: toggleLayer(state.hidden, name) };
  image.src = imageHiding(figure, state.hidden) ?? '';
  button.setAttribute('aria-pressed', state.hidden.includes(name) ? 'false' : 'true');
}

function show(result: Bag): void {
  zoom = 1;
  frameHeight = null;
  fitWidth = 0;
  generation += 1;
  sharpened.clear();
  update({ phase: 'ready', model: modelOf(result), selected: 0, unopened: null, fetching: false, copied: null });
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

/** 全画面と会話の中とで枠の大きさが変わるので、倍率は枠に収まる大きさへ戻す。 */
function showMode(mode: unknown): void {
  if (mode !== 'inline' && mode !== 'fullscreen') return;
  const fullscreen = mode === 'fullscreen';
  if (fullscreen === state.fullscreen) return;
  zoom = 1;
  frameHeight = null;
  fitWidth = 0;
  pinch = null;
  html.dataset['display'] = mode;
  update({ fullscreen });
}

async function toggleFullscreen(): Promise<void> {
  try {
    const answer = await link.requestDisplayMode(state.fullscreen ? 'inline' : 'fullscreen');
    showMode(answer['mode']);
  } catch {
    // 宿主が替えられなければ、そのまま。
  }
}

function applyContext(context: Bag): void {
  const { theme, locale, styles, safeAreaInsets, availableDisplayModes, displayMode } = context;
  // 変わった分だけ届くので、無い物は今のまま。宿主の側で全画面を閉じたときも、ここに届く。
  if (Array.isArray(availableDisplayModes)) update({ canFullscreen: availableDisplayModes.includes('fullscreen') });
  showMode(displayMode);
  if (isBag(safeAreaInsets)) {
    // 横にすると、カメラの切り欠きが左右に来る。
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const inset = safeAreaInsets[side];
      if (typeof inset === 'number') html.style.setProperty(`--safe-${side}`, `${inset}px`);
    }
  }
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
    if (answer['isError'] === true) update({ unopened: url, copied: null });
  } catch {
    update({ unopened: url, copied: null });
  }
}

/** コピーの結果を出す。待つ間にほかの図へ移っていたら、その図の結果に見えるので出さない。 */
async function copy(what: Copied['what'], work: Promise<boolean>): Promise<void> {
  const [asked, selected] = [generation, state.selected];
  const ok = await work;
  if (asked === generation && selected === state.selected) update({ copied: { what, ok }, unopened: null });
}

/**
 * 横にしたスマホでは、図の枠を画面の高さに収める。枠の中からは `vh` で画面の高さが分からない (枠の高さになる) ので、
 * 画面の短い辺より枠が広ければ横向きと見る。`screen` の幅と高さは iOS では回しても入れ替わらない。
 */
function fitScreen(): void {
  const short = Math.min(window.screen.width, window.screen.height);
  const landscape = short > 0 && window.innerWidth > short;
  if (landscape) html.style.setProperty('--cap', `${Math.min(560, Math.round(short * LANDSCAPE_SHARE))}px`);
  else html.style.removeProperty('--cap');
}

/** 枠の幅が変わったら (スマホを回した)、収まる幅を測り直す。倍率と、枠の真ん中に見えていた所は保つ。 */
function refit(): void {
  const stage = document.getElementById('stage');
  const image = document.getElementById('figure');
  if (stage === null || image === null || zoom === 1) {
    fitScreen();
    fitWidth = 0;
    return;
  }
  const { u, v } = centre;
  wheelAt = null;
  const kept = zoom;
  pinch = null;
  fitScreen();
  zoom = 1;
  applyZoom();
  fitWidth = image.clientWidth;
  if (frameHeight !== null) frameHeight = stage.offsetHeight;
  zoom = kept;
  applyZoom();
  stage.scrollLeft = u * stage.scrollWidth - stage.clientWidth / 2;
  stage.scrollTop = v * stage.scrollHeight - stage.clientHeight / 2;
}

/** 2 本の指の間合いと真ん中。2 本が図の枠の上に無ければ null。 */
function spanOf(event: TouchEvent): { readonly gap: number; readonly x: number; readonly y: number } | null {
  const [one, two] = [event.touches[0], event.touches[1]];
  if (one === undefined || two === undefined) return null;
  if (!(event.target instanceof Element) || event.target.closest('#stage') === null) return null;
  return {
    gap: Math.hypot(two.clientX - one.clientX, two.clientY - one.clientY),
    x: (one.clientX + two.clientX) / 2,
    y: (one.clientY + two.clientY) / 2,
  };
}

function startPinch(event: TouchEvent): void {
  const span = spanOf(event);
  const stage = document.getElementById('stage');
  const image = document.getElementById('figure');
  pinch = null;
  if (span === null || span.gap === 0 || stage === null || image === null) return;
  event.preventDefault();
  frameHeight = stage.offsetHeight;
  const box = image.getBoundingClientRect();
  pinch = {
    gap: span.gap,
    zoom,
    u: box.width === 0 ? 0 : (span.x - box.left) / box.width,
    v: box.height === 0 ? 0 : (span.y - box.top) / box.height,
  };
}

/** 倍率を変え、図の上の点 `at` (割合) が、画面の `to` の所に来るようにスクロールする。 */
function zoomTo(wanted: number, at: { readonly u: number; readonly v: number }, to: { readonly x: number; readonly y: number }): void {
  zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, wanted));
  if (zoom < 1.01) zoom = 1;
  applyZoom();
  const stage = document.getElementById('stage');
  const image = document.getElementById('figure');
  if (stage === null || image === null) return;
  const box = image.getBoundingClientRect();
  stage.scrollLeft += box.left + at.u * box.width - to.x;
  stage.scrollTop += box.top + at.v * box.height - to.y;
}

/** 間合いの比で拡大し、始めにつまんだ点が指の真ん中に来るようにスクロールする (2 本指で動かすのも兼ねる)。 */
function movePinch(event: TouchEvent): void {
  const span = spanOf(event);
  if (pinch === null || span === null) return;
  event.preventDefault();
  zoomTo(pinch.zoom * (span.gap / pinch.gap), pinch, span);
}

// 1 本指はブラウザーのスクロールに任せ、2 本指だけを受け取る。既定の動き (頁ごとの拡大) を止めるので passive にしない。
root?.addEventListener('touchstart', startPinch, { passive: false });
root?.addEventListener('touchmove', movePinch, { passive: false });
// 指が減ったら終わり。3 本から 2 本に減ったときは、残った 2 本で始め直す。
root?.addEventListener('touchend', startPinch, { passive: false });
root?.addEventListener('touchcancel', () => {
  pinch = null;
});
// iOS の Safari は、ピンチを独自の知らせでも送ってくる。断らないと頁ごと拡大される。
root?.addEventListener('gesturestart', (event) => {
  if (event.target instanceof Element && event.target.closest('#stage') !== null) event.preventDefault();
}, { passive: false });

/** 出来事が図の枠の上で起きたなら、その枠。 */
const stageUnder = (event: Event): HTMLElement | null => {
  const stage = event.target instanceof Element ? event.target.closest('#stage') : null;
  return stage instanceof HTMLElement ? stage : null;
};

root?.addEventListener('wheel', (event) => {
  const stage = stageUnder(event);
  const image = document.getElementById('figure');
  if (stage === null || image === null || event.deltaY === 0) return;
  // 等倍からさらに縮める向きは、会話のスクロールに任せる (`ctrl` 付きは頁ごと縮むので止める)。
  if (zoom === 1 && event.deltaY > 0 && !event.ctrlKey) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? WHEEL.line : event.deltaMode === 2 ? WHEEL.page : 1;
  const power = -event.deltaY * unit * (event.ctrlKey ? WHEEL.pinchRate : WHEEL.rate);
  const { clientX: x, clientY: y } = event;
  if (wheelAt === null || wheelAt.x !== x || wheelAt.y !== y) {
    const box = image.getBoundingClientRect();
    wheelAt = {
      x,
      y,
      u: box.width === 0 ? 0 : (x - box.left) / box.width,
      v: box.height === 0 ? 0 : (y - box.top) / box.height,
    };
  }
  frameHeight = stage.offsetHeight;
  zoomTo(zoom * Math.exp(Math.max(-WHEEL.limit, Math.min(WHEEL.limit, power))), wheelAt, { x, y });
}, { passive: false });

function endDrag(): void {
  drag = null;
  document.getElementById('stage')?.classList.remove('dragging');
}

// マウスで引いて図を動かす。指は、ブラウザーのスクロールに任せる。
root?.addEventListener('pointerdown', (event) => {
  const stage = stageUnder(event);
  if (stage === null || zoom === 1 || event.button !== 0 || event.pointerType === 'touch') return;
  const box = stage.getBoundingClientRect();
  // スクロールバーの上なら、バーを動かしている。
  if (event.clientX - box.left > stage.clientLeft + stage.clientWidth || event.clientY - box.top > stage.clientTop + stage.clientHeight) return;
  drag = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop };
  stage.classList.add('dragging');
  // 枠の外へ出ても引き続ける。
  if (event.pointerId !== undefined) stage.setPointerCapture(event.pointerId);
});
root?.addEventListener('pointermove', (event) => {
  if (wheelAt !== null && (wheelAt.x !== event.clientX || wheelAt.y !== event.clientY)) wheelAt = null;
  const stage = document.getElementById('stage');
  if (drag === null || stage === null) return;
  // 枠の外で放した知らせが来なかったとき。
  if ((event.buttons & 1) === 0) {
    endDrag();
    return;
  }
  stage.scrollLeft = drag.left - (event.clientX - drag.x);
  stage.scrollTop = drag.top - (event.clientY - drag.y);
});
// 画像そのものを持ち出す動き (ブラウザーの既定) が始まると、引けなくなる。
root?.addEventListener('dragstart', (event) => {
  if (stageUnder(event) !== null) event.preventDefault();
});
root?.addEventListener('pointerup', endDrag);
root?.addEventListener('pointercancel', endDrag);

root?.addEventListener('click', (event) => {
  const button = event.target instanceof Element ? event.target.closest('button[data-act]') : null;
  if (!(button instanceof HTMLElement)) return;
  const figure = state.model?.figures[state.selected];
  switch (button.dataset['act']) {
    case 'pick':
      zoom = 1;
      frameHeight = null;
      fitWidth = 0;
      update({ selected: Number(button.dataset['value'] ?? 0), unopened: null, copied: null });
      void sharpen();
      break;
    case 'zoom-in':
      // 枠に収めた幅は、最初に拡大するときに測る。
      zoom = Math.min(ZOOM.max, zoom * ZOOM.step);
      frameHeight = null;
      applyZoom();
      break;
    case 'zoom-out':
      zoom = Math.max(ZOOM.min, zoom / ZOOM.step);
      frameHeight = null;
      if (zoom < 1.01) zoom = 1;
      applyZoom();
      break;
    case 'fit':
      zoom = 1;
      applyZoom();
      break;
    case 'layer':
      switchLayer(button);
      break;
    case 'fullscreen':
      void toggleFullscreen();
      break;
    case 'open':
      if (figure?.link != null) void openLink(figure.link);
      break;
    case 'copy-image': {
      if (figure === undefined) break;
      // 層を隠しているときは、見えているとおりの図を写す (届いた PNG には全部の層が入っている)。
      const isHiding = figureLayers(figure).some((name) => state.hidden.includes(name));
      const source = isHiding ? imageHiding(figure, state.hidden) : figure.raster ?? figure.image;
      if (source !== null) void copy('image', copyImage(source));
      break;
    }
    case 'copy-link':
      if (figure?.link != null) void copy('link', copyText(figure.link));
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

// `scroll` は上へ伝わらないので、降りる途中で聞く。
root?.addEventListener('scroll', markCentre, { capture: true, passive: true });
window.addEventListener('resize', () => {
  // 高さは宿主が中身に合わせて変えるので、幅が変わったときだけ。
  if (window.innerWidth === seenWidth) return;
  seenWidth = window.innerWidth;
  refit();
});
fitScreen();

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
