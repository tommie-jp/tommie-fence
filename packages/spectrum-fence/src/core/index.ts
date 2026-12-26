import { invisibleNotes, outsideNotesSize, renderOutsideNotes, swallowedNotes, withoutExpected } from 'fence-kit';
import { applyExpectations, formatHertzShort, normalizeNewlines, resolveLang } from 'fence-kit';
import type { Lang } from 'fence-kit';
import { attachSourceText, fenceError, notice, safeToken, shiftErrors } from './errors.ts';
import { frequencyTicks, levelTicks } from './layout/scales.ts';
import type { Axes } from './layout/scales.ts';
import { DIVISIONS, SIZE, createLayout } from './layout/screen.ts';
import { readData } from './model/data.ts';
import type { DataSource } from './model/data.ts';
import { deviceOf } from './model/device.ts';
import { headroomNotice } from './model/headroom.ts';
import { markerPoint, peakPoint, readMarkers } from './model/markers.ts';
import type { MarkerSpec, Readings } from './model/markers.ts';
import { screenOf } from './model/screen.ts';
import type { Screen } from './model/screen.ts';
import type { Point } from './model/trace.ts';
import { parseFence } from './parser/parseFence.ts';
import { renderDocument } from './render/document.ts';
import { renderErrorBanner } from './render/errorHtml.ts';
import { renderFrequencyLabels, renderGrid, renderLevelLabels, renderStatus, statusLines } from './render/grid.ts';
import type { StatusItem } from './render/grid.ts';
import { keyText, readingLinesOf, readingsSize, renderKey, renderReadings } from './render/readings.ts';
import { renderHeld } from './render/held.ts';
import { renderMarkerLabels } from './render/markerLabels.ts';
import type { ShownMarker } from './render/markerLabels.ts';
import { renderTrace, renderMarker } from './render/trace.ts';
import { resolveStyle, traceColor } from './render/theme.ts';
import { renderTitle } from './render/title.ts';
import type { FenceDocument, FenceError } from './types.ts';

/** 行の無いものを先に、あとは行の順に。同じ行なら見つけた順を保つ。 */
const byLine = (errors: readonly FenceError[]): FenceError[] =>
  [...errors].sort((a, b) => (a.line ?? 0) - (b.line ?? 0));

/**
 * `data:` のファイルを読む口。**core はファイルを開かない** — 開くのは宿主
 * (CLI は `.md` の隣、拡張は開いている文書の隣)。名前は core が `DATA_NAME` で
 * 絞ったものだけが来る。見つからなければ null。
 */
export type { DataSource } from './model/data.ts';

export type RenderResult = {
  /** それ自体で完結した SVG。**格子は必ず描く** (読めなかった行があっても、読めた所まで)。 */
  readonly svg: string;
  /** マーカーの読み値。**エスケープしていない生のデータ**。 */
  readonly readings: Readings;
  /** 読み値を字の行にしたもの (CLI と playground が出す)。 */
  readonly readingLines: readonly string[];
  /** 読めなかったところ。行番号と、行の中身と、綴りを指す印を持つ。 */
  readonly errors: readonly FenceError[];
  /** 読めてはいるが、思ったとおりには出ないところ。 */
  readonly notices: readonly FenceError[];
  /** 図の下に貼る帯の HTML。言うことが無ければ空文字列。**SVG には何も書き込まない**。 */
  readonly errorHtml: string;
};

export type RenderOptions = {
  /** フェンスが始まる行 (Markdown の中での 1 始まり)。言うことの行番号を Markdown の行に直す。 */
  readonly offset?: number;
  /** `data:` のファイルを読む口。渡さなければ「この宿主では読めません」と言って理想だけ描く。 */
  readonly data?: DataSource;
  /** 図の中の固定の字の言語 (`ja` か `en`)。YAML の `lang:` より先。既定は `ja`。 */
  readonly lang?: Lang;
};

/** device: が無いときの画面 (0〜−100、10 dB/div、横の字無し)。**空でも格子と目盛は描く** (54)。 */
const EMPTY_AXES: Axes = { start: 0, stop: 1, ref: 0, scale: 10, unit: 'dBm' };

type Drawn = {
  readonly axes: Axes;
  readonly points: readonly Point[];
  /** MAX HOLD のトレース (`hold:`)。無ければ空。 */
  readonly held: readonly Point[];
  readonly holdSweeps: number;
  /** 測った点 (`data:`)。読めなければ空。 */
  readonly measured: readonly Point[];
  readonly dataName: string | null;
  readonly markers: readonly MarkerSpec[];
  readonly status: readonly [readonly string[], readonly string[]] | null;
  readonly readings: Readings;
  readonly said: readonly FenceError[];
};

/** マーカーのうち掃引の中の物。外の物は言って外す。 */
function markersInside(markers: readonly MarkerSpec[], screen: Screen, said: FenceError[]): readonly MarkerSpec[] {
  return markers.filter((marker) => {
    if (marker.kind === 'peak' || (marker.f >= screen.start && marker.f <= screen.stop)) return true;
    said.push(notice(`マーカー ${formatHertzShort(marker.f)} は掃引 (${formatHertzShort(screen.start)}〜${formatHertzShort(screen.stop)}) の外です (描いていません)`, marker.line));
    return false;
  });
}

function drawnOf(doc: FenceDocument, source: DataSource | undefined, lang: Lang): Drawn {
  if (doc.device === null) {
    return {
      axes: EMPTY_AXES, points: [], held: [], holdSweeps: 0, measured: [], dataName: null, markers: [], status: null, readings: { rows: [], basis: null }, said: [],
    };
  }
  const screen = screenOf(doc, deviceOf(doc.device), lang);
  const measured = readData(doc, screen, source, lang);
  // **山は実測があれば実測**、無ければ理想。信号が無い (フロアだけの) 画面では言わない。
  const traced = measured.points.length > 0 ? measured.points : screen.held.length > 0 ? screen.held : doc.signal.length > 0 ? screen.points : [];
  const headroom = headroomNotice({ peak: peakPoint(traced), ref: screen.ref, scale: screen.scale, unit: screen.unit, line: doc.ref?.line ?? null });
  const said = [...screen.errors, ...screen.said, ...measured.said, ...(headroom === null ? [] : [headroom])];
  const markers = markersInside(doc.markers, screen, said);
  const axes: Axes = { start: screen.start, stop: screen.stop, ref: screen.ref, scale: screen.scale, unit: screen.unit };
  // **読み値は実測があれば実測** (実機のマーカーは測った点を読む)、次に MAX HOLD (保持したトレースを読む)、無ければ理想。
  const readings = measured.points.length > 0
    ? readMarkers(markers, measured.points, screen.unit, 'data', lang)
    : screen.held.length > 0
      ? readMarkers(markers, screen.held, screen.unit, 'hold', lang)
      : readMarkers(markers, screen.points, screen.unit, screen.points.length === 0 ? null : 'model', lang);
  return {
    axes, points: screen.points, held: screen.held, holdSweeps: screen.holdSweeps, measured: measured.points, dataName: measured.points.length > 0 ? measured.name : null,
    markers, status: screen.status, readings, said,
  };
}

/**
 * フェンスの中身 1 つを図に変換する。DOM も Node も使わない同期の純関数なので、
 * VS Code のプレビュー・CLI・ブラウザのどこからでも同じように呼べる。
 */
export function renderSpectrum(input: string, options: RenderOptions = {}): RenderResult {
  const source = normalizeNewlines(input);
  const parsed = parseFence(source);
  const { doc } = parsed;
  const style = resolveStyle(doc.style);
  const { theme } = style;
  const chosen = resolveLang(options.lang, doc.lang);
  const lang = chosen.lang;
  const drawn = drawnOf(doc, options.data, lang);
  const isHeld = drawn.held.length > 0;
  // MAX HOLD があれば 1 本目の色は保持した線、今の掃引は 2 本目の色 (実機のトレース 1・2 の順)。
  const color = traceColor(theme, 0);
  const liveColor = traceColor(theme, isHeld ? 1 : 0);
  const hasModel = drawn.points.length > 0;

  const items = (texts: readonly string[] | undefined): readonly StatusItem[] =>
    (texts ?? []).map((text) => ({ text, fill: theme.palette.caption }));
  const first = items(drawn.status?.[0]);
  const status = drawn.status === null ? [] : statusLines([...first, ...items(drawn.status[1])], first.length, SIZE.divX * DIVISIONS.x, theme);
  const layout = createLayout({
    statusRows: Math.max(1, status.length),
    title: doc.title,
    key: keyText(hasModel, drawn.dataName, drawn.holdSweeps, lang),
    readings: readingsSize(drawn.readings, drawn.dataName, theme, lang),
    source: null,
    above: outsideNotesSize(doc.outside, 'above', theme.metrics.textSize),
    below: outsideNotesSize(doc.outside, 'below', theme.metrics.textSize),
    theme,
  });
  const read = drawn.measured.length > 0 ? drawn.measured : isHeld ? drawn.held : drawn.points;
  const shown: readonly ShownMarker[] = drawn.markers.flatMap((marker, index) => {
    const point = markerPoint(marker, read);
    return point === null ? [] : [{ point, number: index + 1, label: marker.label, line: marker.line }];
  });
  const markerSvg = shown.map((marker) => renderMarker(marker.point, `${marker.number}`, drawn.axes, layout.grid, color, theme)).join('');
  // 名札は書き手の注釈 (注釈の色)。避ける線は画面に描くトレースの全部。
  const markerLabels = renderMarkerLabels(shown, [drawn.held, drawn.points, drawn.measured], drawn.axes, layout.grid, theme);
  const crowded = markerLabels.clashed.map((marker) =>
    notice(`マーカー ${marker.number} の名札「${safeToken(marker.label ?? '')}」を置く空きが無く、重ねて描いています (名札を短くするか、マーカーを離します)`, marker.line));

  const body = renderTitle(doc.title, layout, theme)
    + renderKey(hasModel, drawn.dataName, layout, theme, drawn.holdSweeps, lang)
    + renderGrid(layout, theme)
    + renderLevelLabels(levelTicks(drawn.axes), layout, theme)
    + renderFrequencyLabels(drawn.status === null ? null : frequencyTicks(drawn.axes), layout, theme)
    + renderHeld(drawn.held, drawn.axes, layout.grid, color)
    + renderTrace(drawn.points, 'model', drawn.axes, layout.grid, liveColor, drawn.measured.length > 0)
    + renderTrace(drawn.measured, 'data', drawn.axes, layout.grid, color)
    + markerSvg
    + markerLabels.svg
    + renderStatus(status, layout, theme)
    + (layout.aboveBand === null ? '' : renderOutsideNotes(doc.outside, 'above', layout.aboveBand, { size: theme.metrics.textSize, fill: theme.palette.label }))
    + (layout.belowBand === null ? '' : renderOutsideNotes(doc.outside, 'below', layout.belowBand, { size: theme.metrics.textSize, fill: theme.palette.label }))
    + (layout.readingsBand === null ? '' : renderReadings(drawn.readings, drawn.dataName, layout.readingsBand, theme, lang));
  const svg = renderDocument(layout, body, { theme, width: style.width, stamp: style.stamp });

  const reported = attachSourceText(byLine([...parsed.errors, ...(chosen.error === null ? [] : [fenceError(chosen.error, null)]), ...drawn.said, ...crowded, ...[...invisibleNotes(source), ...swallowedNotes(source)].map((one) => notice(one.message, one.line))]), source);
  const at = (list: readonly FenceError[]): readonly FenceError[] => shiftErrors(list, options.offset ?? 0);
  // `expect:` で承知したお知らせに理由を付ける。当たらない承知もお知らせで言う (52 の docs/145)。
  const { errors, notices } = applyExpectations(source, {
    errors: at(reported.filter((error) => error.notice !== true)),
    notices: at(reported.filter((error) => error.notice === true)),
  }, { error: fenceError, notice }, options.offset ?? 0);
  return {
    svg,
    readings: drawn.readings,
    readingLines: readingLinesOf(drawn.readings, drawn.dataName, lang),
    errors,
    notices,
    errorHtml: renderErrorBanner(style.debug ? [...errors, ...withoutExpected(notices)] : errors),
  };
}

export { extractSpectrumFences } from './fences.ts';
export type { FenceBlock } from './fences.ts';
export type { FenceError } from './types.ts';
export type { Readings } from './model/markers.ts';
export { errorText } from './render/errorText.ts';
export { STAMP_TEXT, VERSION } from './version.ts';
export { problemsOf } from './problems.ts';
