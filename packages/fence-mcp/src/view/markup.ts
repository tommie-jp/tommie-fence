import { LAYER_LABELS } from 'fence-kit/layers';
import type { FigureLayer } from 'fence-kit/layers';
import { figureLayers, imageHiding, isVector } from './model.ts';
import type { FigureView, ViewModel } from './model.ts';

/**
 * 画面の中身を HTML の文字にする。**DOM を知らない** (試験は文字を見る)。
 * 図の題や読めなかった行は人が書いた字なので、必ず `escapeHtml` を通す。
 */

export type ViewLang = 'ja' | 'en';

export type ViewState = {
  readonly lang: ViewLang;
  /** waiting: 結果を待っている。ready: 結果が届いた。cancelled: 道具が取り消された。 */
  readonly phase: 'waiting' | 'ready' | 'cancelled';
  readonly model: ViewModel | null;
  /** 見ている図 (`model.figures` の何番目か)。 */
  readonly selected: number;
  /** 宿主がリンクを開けなかったときの、そのアドレス。 */
  readonly unopened: string | null;
  /** 画像を取りに行っている。 */
  readonly fetching: boolean;
  /** 宿主が全画面にできる。 */
  readonly canFullscreen: boolean;
  /** いま全画面で出ている。 */
  readonly fullscreen: boolean;
  /** 隠している層。図を切り替えても続ける。 */
  readonly hidden: readonly FigureLayer[];
};

type Wording = {
  readonly waiting: string;
  readonly cancelled: string;
  readonly figure: (index: number) => string;
  readonly ok: string;
  readonly unreadable: string;
  readonly notDrawn: string;
  readonly noImage: string;
  readonly fetching: string;
  readonly errors: string;
  readonly notices: string;
  readonly erc: string;
  readonly problems: string;
  readonly notes: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly fit: string;
  readonly fullscreen: string;
  readonly exitFullscreen: string;
  readonly open: string;
  readonly unopened: string;
  readonly more: (total: number, shown: number) => string;
  readonly figures: string;
  readonly layers: string;
};

const WORDING: Readonly<Record<ViewLang, Wording>> = {
  ja: {
    waiting: '図を描いています…',
    cancelled: '図を描くのは取り消されました',
    figure: (index) => `図 ${index}`,
    ok: '問題なし',
    unreadable: '読めなかった所があります',
    notDrawn: '図を描けませんでした',
    noImage: '画像が届いていません',
    fetching: '画像を取りに行っています…',
    errors: '読めなかった所',
    notices: 'お知らせ',
    erc: '検査 (ERC)',
    problems: '描けなかった理由',
    notes: '文書について',
    zoomIn: '拡大',
    zoomOut: '縮小',
    fit: '全体',
    fullscreen: '全画面',
    exitFullscreen: '元に戻す',
    open: 'プレイグラウンドで開く',
    unopened: 'リンクを開けませんでした。このアドレスを写して開いてください',
    more: (total, shown) => `この文書の図は ${total} 枚です (ここに出ているのは ${shown} 枚)`,
    figures: '図の一覧',
    layers: 'レイヤー',
  },
  en: {
    waiting: 'Drawing the figure…',
    cancelled: 'Drawing was cancelled',
    figure: (index) => `Figure ${index}`,
    ok: 'No problems',
    unreadable: 'Some lines could not be read',
    notDrawn: 'The figure could not be drawn',
    noImage: 'The image did not arrive',
    fetching: 'Fetching the image…',
    errors: 'Unreadable lines',
    notices: 'Notices',
    erc: 'Electrical rule check (ERC)',
    problems: 'Why it could not be drawn',
    notes: 'About the document',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fit: 'Fit',
    fullscreen: 'Full screen',
    exitFullscreen: 'Exit full screen',
    open: 'Open in the playground',
    unopened: 'The link could not be opened. Copy this address and open it yourself',
    more: (total, shown) => `This document has ${total} figures (${shown} shown here)`,
    figures: 'Figures',
    layers: 'Layers',
  },
};

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);

const list = (title: string, lines: readonly string[], tone: 'bad' | 'plain'): string =>
  lines.length === 0
    ? ''
    : `<section class="list ${tone}"><h3>${escapeHtml(title)}</h3><ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></section>`;

function statusOf(figure: FigureView, words: Wording): { readonly tone: 'good' | 'bad'; readonly said: string } {
  if (!figure.rendered) return { tone: 'bad', said: words.notDrawn };
  if (!figure.ok) return { tone: 'bad', said: words.unreadable };
  return { tone: 'good', said: words.ok };
}

function stageOf(figure: FigureView, state: ViewState, words: Wording): string {
  if (figure.image !== null) {
    const alt = `${words.figure(figure.index)} ${figure.label}`.trim();
    // SVG は元の大きさが PNG の半分ほどなので、PNG と同じ幅で出す (差し替えても図が縮まない)。
    const width = isVector(figure) && figure.width !== null ? ` width="${Math.round(figure.width)}"` : '';
    return `<div class="stage" id="stage"><img id="figure" src="${escapeHtml(imageHiding(figure, state.hidden) ?? figure.image)}"${width} alt="${escapeHtml(alt)}"></div>`;
  }
  if (!figure.rendered) return '';
  return `<p class="quiet">${escapeHtml(state.fetching ? words.fetching : words.noImage)}</p>`;
}

function toolbarOf(figure: FigureView, state: ViewState, words: Wording): string {
  const zoom = figure.image === null
    ? ''
    : [
      `<button type="button" data-act="zoom-out" aria-label="${escapeHtml(words.zoomOut)}" title="${escapeHtml(words.zoomOut)}">−</button>`,
      `<button type="button" data-act="fit" title="${escapeHtml(words.fit)}">${escapeHtml(words.fit)}</button>`,
      `<button type="button" data-act="zoom-in" aria-label="${escapeHtml(words.zoomIn)}" title="${escapeHtml(words.zoomIn)}">+</button>`,
    ].join('');
  const open = figure.link === null ? '' : `<button type="button" class="open" data-act="open">${escapeHtml(words.open)}</button>`;
  // 全画面の間は、画像の無い図に切り替えても戻れるように出し続ける。
  const full = state.fullscreen || (state.canFullscreen && figure.image !== null)
    ? `<button type="button" data-act="fullscreen" aria-pressed="${state.fullscreen ? 'true' : 'false'}">${escapeHtml(state.fullscreen ? words.exitFullscreen : words.fullscreen)}</button>`
    : '';
  return zoom === '' && open === '' && full === '' ? '' : `<div class="toolbar">${zoom}${full}<span class="gap"></span>${open}</div>`;
}

/** 層の出し入れの釦。押してある釦の層が、図に出ている。層が 1 つしか無い図には出さない。 */
function layersBar(figure: FigureView, state: ViewState, words: Wording): string {
  const layers = figureLayers(figure);
  if (layers.length < 2) return '';
  const buttons = layers.map((name) => (
    `<button type="button" class="layer" data-act="layer" data-value="${name}" aria-pressed="${state.hidden.includes(name) ? 'false' : 'true'}">${escapeHtml(LAYER_LABELS[state.lang][name])}</button>`
  ));
  return `<div class="layers" role="group" aria-label="${escapeHtml(words.layers)}"><span class="quiet">${escapeHtml(words.layers)}</span>${buttons.join('')}</div>`;
}

function figureOf(figure: FigureView, state: ViewState, words: Wording): string {
  const { tone, said } = statusOf(figure, words);
  const unopened = state.unopened === null
    ? ''
    : `<p class="quiet">${escapeHtml(words.unopened)}</p><textarea class="address" readonly rows="3">${escapeHtml(state.unopened)}</textarea>`;
  return [
    '<header class="head">',
    `<h2><span class="kind">${escapeHtml(figure.kind)}</span> ${escapeHtml(figure.label === '' ? words.figure(figure.index) : figure.label)}</h2>`,
    `<span class="status ${tone}">${escapeHtml(said)}</span>`,
    '</header>',
    stageOf(figure, state, words),
    toolbarOf(figure, state, words),
    layersBar(figure, state, words),
    unopened,
    list(words.problems, figure.problems, 'bad'),
    list(words.errors, figure.errors, 'bad'),
    list(words.erc, figure.erc, 'plain'),
    list(words.notices, figure.notices, 'plain'),
  ].join('');
}

function tabsOf(model: ViewModel, selected: number, words: Wording): string {
  if (model.figures.length < 2) return '';
  const tabs = model.figures.map((figure, position) => {
    const on = position === selected;
    return `<button type="button" role="tab" aria-selected="${on ? 'true' : 'false'}" class="tab${on ? ' on' : ''}${figure.ok && figure.rendered ? '' : ' bad'}" data-act="pick" data-value="${position}">${escapeHtml(words.figure(figure.index))}</button>`;
  });
  return `<nav class="tabs" role="tablist" aria-label="${escapeHtml(words.figures)}">${tabs.join('')}</nav>`;
}

/** 画面 (`<main>` の中身)。 */
export function markupOf(state: ViewState): string {
  const words = WORDING[state.lang];
  if (state.phase === 'cancelled') return `<p class="quiet">${escapeHtml(words.cancelled)}</p>`;
  const { model } = state;
  if (model === null) return `<p class="quiet">${escapeHtml(words.waiting)}</p>`;
  const figure = model.figures[state.selected] ?? model.figures[0];
  // 図の形で読めなかった (引数の誤り・フェンスが 1 つも無い) ときは、道具が言った文面をそのまま見せる。
  if (figure === undefined) return `<pre class="said${model.failed ? ' bad' : ''}">${escapeHtml(model.text)}</pre>`;
  const more = model.total > model.figures.length ? `<p class="quiet">${escapeHtml(words.more(model.total, model.figures.length))}</p>` : '';
  return [
    tabsOf(model, state.selected, words),
    figureOf(figure, state, words),
    list(words.notes, model.notes, 'plain'),
    more,
  ].join('');
}
