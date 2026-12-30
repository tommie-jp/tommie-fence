import { layerMarker } from 'fence-kit';
import type { Lang, LayerOption } from 'fence-kit';
import type { Layout } from '../model/layout.ts';
import type { Board, PartsListMode, PlacedPart, Point, Rect } from '../types.ts';
import { captionBandOf, captionDrops, captionTextBandOf } from './captions.ts';
import { renderBoard, renderHiddenColumnNumbers } from './board.ts';
import type { DevicePlacement } from './devices.ts';
import { renderDevice } from './devices.ts';
import { noteBands, notesBottom, outsideNotesHeight, renderNotes, renderOutsideNotes } from './notes.ts';
import type { ResolvedNote } from './notes.ts';
import { renderHits } from './hits.ts';
import { renderPart } from './parts.ts';
import { CAPTION_CLASS, uprightBodyRectOf } from './partCommon.ts';
import { ledLegendHeight, ledLegendWidth, renderLedLegend } from './ledLegend.ts';
import { partsListHeight, partsListLine, renderPartsList } from './partsList.ts';
import type { RenderTheme } from './theme.ts';
import { sheetCaptionText } from './sheetPartsList.ts';
import type { SheetCaption, SheetPartsList } from './sheetPartsList.ts';
import { element, num, roundedPath, svgText } from './svg.ts';
import type { RenderStyle } from './theme.ts';
import { renderTitle, titleHeight } from './title.ts';
import { STAMP_TEXT, VERSION } from '../version.ts';
import { threeLeadBodyRect } from './threeLead.ts';
import { renderWire } from './wires.ts';
import { renderBoardPadNames } from './boardPart.ts';
import { crossingPoints } from './crossings.ts';

export type RenderedWire = {
  readonly points: readonly Point[];
  /**
   * 部品より上に描く線 (マイコンボードのパッドへ入る線)。**板の上に載る**ので、
   * 下に描くと板に隠れる。書かなければ今までどおり部品の下。
   */
  readonly over?: boolean;
  readonly color: string;
  /** 書かれた行 (1 始まり)。**掴むための印**に使う (1 行 = 1 本の経路)。 */
  readonly line: number;
};

/**
 * 掴むための層に要るもの。**渡されたときだけ**印と当たり判定を足す
 * (貼る図は 1 バイトも変えない)。
 */
export type EditLayer = {
  /** 何かが書かれている穴 (節点を立てる先)。 */
  readonly used: ReadonlySet<string>;
  /** `points:` が付けた名前 (番地 → 名前)。 */
  readonly names: ReadonlyMap<string, string>;
};

/** 画布を伸ばしたときに、いちばん下の字と縁の間に残す余白。 */
const OUTER_PAD = 14;

export type DocumentInput = LayerOption & {
  readonly title: string | null;
  readonly board: Board;
  readonly layout: Layout;
  readonly style: RenderStyle;
  readonly parts: readonly PlacedPart[];
  readonly devices: ReadonlyMap<string, DevicePlacement>;
  /** USB ケーブル (描いた SVG)。部品の上・パッドへの線の下に重ねる。 */
  readonly cables?: string;
  /** 部品表に並べる物 (部品と USB ケーブル)。書かなければ `parts`。 */
  readonly listed?: readonly PlacedPart[];
  readonly wires: readonly RenderedWire[];
  /** 線の端の穴。基板の名札が避ける (`captionDrops`)。配線よけと同じ物を渡す。書かなければ避けない。 */
  readonly wireHoles?: readonly Point[];
  readonly notes: readonly ResolvedNote[];
  /** `- source` が図に書き出すフェンスの中身 (囲みつき)。 */
  readonly sourceLines: readonly string[];
  readonly partsList: PartsListMode;
  /** `sheets:` の図の部品表 (枚をまたいで 1 つにまとめる)。**書かなければ 1 枚の図の描き方。** */
  readonly sheetList?: SheetPartsList;
  /** 図の中の固定の字の言語。書かなければ ja。 */
  readonly lang?: Lang;
  /** 掴むための層。**null なら今までどおりの図**。 */
  readonly edit?: EditLayer | null;
  /** 描く範囲 (`view:`。図の座標)。null か無ければ全体を描く。 */
  readonly view?: Rect | null;
};

/** 切り抜いた図 (`view:`) の倍率・切り口の破線・下の帯との間・図の幅の下限 (題と凡例が切れない幅)。 */
const VIEW = { zoom: 2, dash: '6 4', gap: 12, top: 6, minWidth: 420 } as const;

/** 部品表の 1 枚ぶん。`caption` は `sheets:` の図でだけ付く。 */
type ListPlate = {
  readonly caption: SheetCaption | null;
  readonly parts: readonly PlacedPart[];
  readonly board: Board;
  readonly mode: PartsListMode;
  readonly layout: Layout;
  readonly height: number;
  /** 行の送りの下限 (`sheets:` の表をそろえる)。 */
  readonly line: number;
};

/** 見出しの帯の高さ (字の大きさに対する比)。 */
const PLATE_CAPTION_RATIO = 1.8;

/** 図の下に並べる表。1 枚の図はその図の表、`sheets:` の図は最後の枚に全部の枚の表を分けて並べる。 */
function listPlates(input: DocumentInput, layout: Layout): readonly ListPlate[] {
  const { theme } = input.style;
  const sheet = input.sheetList;
  if (sheet?.hold === true) return [];
  const listings = [
    ...(sheet?.earlier ?? []),
    { caption: sheet?.caption ?? null, parts: input.partsList === 'none' ? [] : input.listed ?? input.parts, board: input.board, layout, mode: input.partsList },
  ];
  const shown = listings.filter((one) => one.parts.length > 0 && one.mode === 'symbols');
  const line = sheet === undefined ? 0 : Math.max(0, ...shown.map((one) => partsListLine(one.parts, theme, one.mode, one.layout)));
  return listings.flatMap((one) => {
    const body = partsListHeight(one.parts, theme, one.board, one.mode, one.layout, line);
    if (body === 0) return [];
    return [{ ...one, line, height: body + (one.caption === null ? 0 : theme.metrics.textSize * PLATE_CAPTION_RATIO) }];
  });
}

function renderPlates(plates: readonly ListPlate[], x: number, top: number, width: number, theme: RenderTheme, lang: Lang): string {
  const size = theme.metrics.textSize;
  let y = top;
  return plates.map((plate) => {
    const band = plate.caption === null ? 0 : size * PLATE_CAPTION_RATIO;
    const caption = plate.caption === null ? '' : svgText(x, y + size * 1.2, sheetCaptionText(plate.caption, lang), { 'font-size': num(size), 'font-weight': 700, fill: theme.palette.partText, anchor: 'start' });
    const drawn = caption + renderPartsList(plate.parts, x, y + band, width, theme, plate.board, lang, plate.mode, plate.layout, plate.line);
    y += plate.height;
    return drawn;
  }).join('');
}

/**
 * 完結した 1 枚の SVG にまとめる。外部リソースもスクリプトも参照しないので、
 * VS Code のプレビュー・CLI・他アプリのどこに貼っても同じ絵になる。
 */
export function renderDocument(input: DocumentInput): string {
  const { layout, style } = input;
  const { theme } = style;
  const lang = input.lang ?? 'ja';
  const plates = listPlates(input, layout);
  // LED の状態の凡例は部品表のすぐ上。**部品表を出さない図でも残す** (絵の読み方で、揃える物の表ではない)。
  const legend = ledLegendHeight(input.parts, theme, lang);
  const list = legend + plates.reduce((sum, plate) => sum + plate.height, 0);
  const head = titleHeight(input.title, theme);
  // 注釈の字は基板の下へはみ出すことがある (`- source` はフェンス全体を書き出す)。
  // 切らずに画布のほうを伸ばす。横は基板の幅で `…` に切る (render/notes.ts)。
  const view = input.edit ? null : input.view ?? null;
  // 切り抜いた図は、図の座標とは別の画布に置く (左右の余白・切り抜いた絵・下の帯)。帯の幅は絵の幅と下限の大きいほう。
  const crop = view === null ? null : { width: view.width * VIEW.zoom, height: view.height * VIEW.zoom };
  const bandWidth = crop === null ? layout.board.width : Math.max(crop.width, VIEW.minWidth, ledLegendWidth(input.parts, theme, lang));
  const bandX = crop === null ? layout.board.x : OUTER_PAD;
  const canvasWidth = crop === null ? layout.width : bandWidth + 2 * OUTER_PAD;
  const figure = crop !== null
    ? VIEW.top + crop.height + VIEW.gap
    : Math.max(layout.height, notesBottom(input.notes, theme, input.sourceLines) + OUTER_PAD);
  // 基板の外に置いた字は、画布を伸ばすのではなく自分の帯を持つ (部品リストと同じ)。
  const outside = outsideNotesHeight(input.notes, theme, input.sourceLines);
  // 刻みは自分の 1 行を持つ。図の下の縁 (基板・部品表・注釈の帯) に重ねない。
  const stampBand = style.stamp ? theme.metrics.textSize * STAMP_LINE : 0;
  const height = head + figure + list + outside + stampBand;

  // 座標系 (viewBox) は動かさず、外側の大きさだけを指定の横幅に合わせる。
  // ピッチを変えるとレイアウトも配線の経路も総取り替えになるので、拡大縮小はここだけで済ませる。
  const scale = style.width === null ? 1 : style.width / canvasWidth;

  const canvas = theme.palette.canvas === null
    ? ''
    : element('rect', { x: 0, y: 0, width: num(canvasWidth), height: num(height), fill: theme.palette.canvas });

  // 縁取りは全部先に敷いてから線を重ねる。1 本ずつ「縁取り→線」で描くと、
  // 交差したところで後の配線の縁取りが先の配線を塗り潰してしまう。
  const edit = input.edit ?? null;
  // 交差した所は**あとに書いた線が跨ぐ** (`crossings.ts`)。
  const hops = crossingPoints(input.wires.map((wire) => wire.points));
  const wires = input.wires.map((wire, index) => renderWire(wire.points, wire.color, theme, hops[index]));

  /** 掴む印を付ける包み。編集でなければ**そのまま返す** (図を変えない)。 */
  const marked = (svg: string, attributes: Record<string, string>): string =>
    (edit === null || svg === '' ? svg : element('g', attributes, svg));

  // 題の下に図と部品リストが続く。中は座標をずらさず、題のぶんだけ全体を
  // 1 つの g で下げる (図の中の座標計算に題が混ざらない)。
  // **名札がぶつかったら 1 行下げる。** 図の中で 1 回だけ決めて、
  // 描く側と配線よけで同じ答えを使う (`captions.ts`)。
  const drops = captionDrops(
    input.parts, layout, theme,
    noteBands(input.notes, theme, input.sourceLines ?? []),
    input.wireHoles ?? [],
  );
  // 基板の印字 (列番号) を伏せる帯。名札と、縦に立てた 2 ピンの胴が乗る所
  // (縦に立てた胴は番号の行を横切り、胴の下から番号の欠片が覗く)。3 ピンの胴も、
  // 端の行 (a・j) に挿すと番号の上半分を隠す。
  const covered = input.parts
    .flatMap((part) => [
      captionBandOf(part, layout, theme, drops.get(part.id) ?? 0),
      uprightBodyRectOf(part, layout),
      threeLeadCoverOf(part, layout),
    ])
    .filter((band): band is Rect => band !== null);
  // 穴を伏せる帯。名札の字の下だけ (`captionTextBandOf`)。
  const lettered = input.parts
    .map((part) => captionTextBandOf(part, layout, theme, drops.get(part.id) ?? 0))
    .filter((band): band is Rect => band !== null);
  const onBoard = input.parts
    .filter((part) => part.kind !== 'device')
    .map((part) => marked(renderPart(part, layout, theme, drops, lang), { class: 'cf-chip', 'data-part': part.id }));
  // 掴むための図では名札を部品の包みから出さない (名札を掴んで部品を動かせるように)。
  const lifted = edit === null ? liftCaptions(onBoard) : { bodies: onBoard, captions: [] };
  // 配線は細くて掴めないので、見える線に**太い透明な線**を重ねる (circuit と同じ手)。
  const wireLayer = (over: boolean): string[] => {
    const own = wires.flatMap((wire, index) => ((input.wires[index]?.over === true) === over ? [{ wire, index }] : []));
    return [
      ...own.map(({ wire }) => wire.halo),
      ...own.map(({ wire, index }) => marked(
        wire.line + (edit === null ? '' : hitLineOf(input.wires[index]?.points ?? [], input.wires[index]?.line ?? 0, theme)),
        { class: 'cf-wire', 'data-line': String(input.wires[index]?.line ?? 0) },
      )),
    ];
  };
  const mark = layerMarker(input.layers);
  const drawing = [
    mark('board', renderBoard(input.board, layout, theme, covered, lettered)),
    ...wireLayer(false).map((svg) => mark('wire', svg)),
    mark('board', renderHiddenColumnNumbers(input.board, layout, theme, covered, input.wires.map((wire) => wire.points))),
    ...lifted.bodies.map((svg) => mark('part', svg)),
    mark('wire', input.cables ?? ''),
    // パッド (Pico の SWD) へ入る線は板の上に載るので、部品の上・名札の下に描く。
    ...wireLayer(true).map((svg) => mark('wire', svg)),
    // パッドの名前はその線より上 (線は名前の下を通り、縁取りが線を消して字を読ませる)。
    ...input.parts.filter((part) => part.kind === 'board').map((part) => mark('text', renderBoardPadNames(part, layout, theme))),
    // 名札は**すべての部品の胴の上**に描く (`liftCaptions`)。
    ...lifted.captions.map((svg) => mark('text', svg)),
    // 基板の外の機器も**掴めるように包む** (実機で「基板外の部品も対象にする」)。
    ...input.parts
      .filter((part) => part.kind === 'device')
      .map((part) => {
        const placement = input.devices.get(part.id);
        return placement
          ? mark('part', marked(renderDevice(part, placement, theme), { class: 'cf-chip', 'data-part': part.id }))
          : '';
      }),
    // 注釈は基板・部品・配線の上に重ねる。回路の一員ではないので最後に置く。
    mark('text', renderNotes(input.notes, layout, theme, input.sourceLines, edit !== null)),
  ].filter(Boolean);
  const body = [
    ...(view === null || crop === null ? drawing : [renderCrop(drawing, view, crop, bandX + (bandWidth - crop.width) / 2, theme)]),
    mark('list', renderLedLegend(input.parts, bandX, figure, bandWidth, theme, lang)),
    mark('list', renderPlates(plates, bandX, figure + legend, bandWidth, theme, lang)),
    renderOutsideNotes(input.notes, bandX, figure + list, bandWidth, theme, input.sourceLines),
    // 掴む層は**いちばん上**。下に敷くと、部品や配線が押しを先に取ってしまう。
    edit === null ? '' : renderHits(input.board, layout, edit.used, edit.names),
  ].filter(Boolean);

  const shifted = head === 0
    ? body
    : [element('g', { transform: `translate(0 ${num(head)})` }, body.join('\n'))];

  // 刻まない図にも版を属性で残す。あとから「どの版が描いた図か」を
  // 図そのものに聞けるようにしておく (見た目は変えない)。
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${num(canvasWidth * scale)}"`
    + ` height="${num(height * scale)}" viewBox="0 0 ${num(canvasWidth)} ${num(height)}"`
    + ` data-breadboard-fence="${VERSION}" role="img">`;

  return [
    open,
    ...[canvas].filter(Boolean),
    renderTitle(input.title, bandX, bandWidth, theme),
    ...shifted,
    style.stamp ? renderStamp(bandX + bandWidth, height, theme) : '',
    '</svg>',
  ].filter(Boolean).join('\n');
}

/** 3 ピンの胴が番号を伏せる範囲。**縁が触れるだけの番号は伏せない** (上下を少し狭める)。 */
const TOUCH = 3;
function threeLeadCoverOf(part: PlacedPart, layout: Layout): Rect | null {
  const rect = part.kind === 'three-lead' ? threeLeadBodyRect(part, layout) : null;
  return rect === null ? null : { ...rect, y: rect.y + TOUCH, height: Math.max(0, rect.height - 2 * TOUCH) };
}

/**
 * 配線を掴むための、太い透明な線。**見える線と同じ道**を通る。
 *
 * **行番号は掴み手そのものに持たせる。** webview はカーソルの下にある要素から
 * `data-line` を読むので、外の `g` にだけ付けると掴んでも行が分からない
 * (配線を選べない・消せない、が起きる)。
 */
function hitLineOf(points: readonly Point[], line: number, theme: RenderStyle['theme']): string {
  const path = roundedPath(points, 0);
  if (path === '') return '';
  const whole = element('path', {
    class: 'cf-wire-hit',
    'data-line': String(line),
    d: path,
    fill: 'none',
    stroke: 'transparent',
    'stroke-width': num(theme.metrics.wireWidth * 3),
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  return whole + wireEndHits(points, line, theme);
}

/**
 * 配線の**端だけ**を掴む的。線そのものより上に置く (端の上では端が勝つ)。
 * 掴んだ端だけを付け替えられるようにするためのもの
 * (実機で「配線の先端を選択して、その先端だけ移動できるようにする」)。
 */
function wireEndHits(points: readonly Point[], line: number, theme: RenderStyle['theme']): string {
  const ends = [
    { at: points[0], end: 'from' },
    { at: points[points.length - 1], end: 'to' },
  ];
  return ends
    .map(({ at, end }) => (at === undefined ? '' : element('circle', {
      class: 'cf-wire-end',
      'data-line': String(line),
      'data-end': end,
      cx: num(at.x),
      cy: num(at.y),
      r: num(theme.metrics.wireWidth * 1.6),
      fill: 'transparent',
    })))
    .join('');
}

/**
 * 切り抜いた図 (`view:`)。図の座標のままの絵を**入れ子の svg** に入れ、その `viewBox` で範囲と倍率を決める
 * (入れ子の svg は外にはみ出した物を描かない。`clipPath` と違って id が要らないので、1 つの頁に図をいくつ貼ってもぶつからない)。
 * 縁は破線 — 基板やボードをそこで切っていて、図が全体ではないことを示す。
 */
function renderCrop(drawing: readonly string[], view: Rect, crop: { readonly width: number; readonly height: number }, x: number, theme: RenderStyle['theme']): string {
  const inner = `<svg x="${num(x)}" y="${num(VIEW.top)}" width="${num(crop.width)}" height="${num(crop.height)}"`
    + ` viewBox="${num(view.x)} ${num(view.y)} ${num(view.width)} ${num(view.height)}">\n${drawing.join('\n')}\n</svg>`;
  const frame = { x: num(x), y: num(VIEW.top), width: num(crop.width), height: num(crop.height), fill: 'none' };
  // 明るい線を下に敷く。暗い基板の上では破線の切れ目が明るく、明るい地の上では破線そのものが見える。
  const under = element('rect', { ...frame, stroke: theme.palette.canvas ?? '#ffffff', 'stroke-width': 2 });
  const edge = element('rect', { ...frame, class: 'view-edge', stroke: theme.palette.partText, 'stroke-width': 2, 'stroke-dasharray': VIEW.dash });
  return inner + under + edge;
}

/** 刻みの行の高さ (字の大きさに対する比)。注釈の `loose` の行送りと同じ。 */
const STAMP_LINE = 1.4;

/**
 * 右下に刻む版。字は書けない (処理系が埋めるものなので)。
 * **字の大きさは注釈 (`notes:`) の既定 (`normal` = 図の字の大きさ) と同じ** — 9 つのフェンスでそろえる。
 */
function renderStamp(right: number, height: number, theme: RenderStyle['theme']): string {
  return svgText(right, height - 4, STAMP_TEXT, {
    'font-size': num(theme.metrics.textSize),
    fill: theme.palette.partText,
    'fill-opacity': 0.55,
    anchor: 'end',
  });
}

/**
 * 部品の絵から名札 (`CAPTION_CLASS` の `<text>`) を抜き出して、胴と分けて返す。
 * **字の中身は必ずエスケープ済み**なので (`svgText`)、`</text>` までを 1 つの名札と
 * 読んでよい。
 */
function liftCaptions(parts: readonly string[]): { bodies: string[]; captions: string[] } {
  const pattern = new RegExp(`<text [^>]*class="${CAPTION_CLASS}"[^>]*>[^<]*</text>`, 'g');
  const captions: string[] = [];
  const bodies = parts.map((svg) => svg.replace(pattern, (caption) => {
    captions.push(caption);
    return '';
  }));
  return { bodies, captions };
}
