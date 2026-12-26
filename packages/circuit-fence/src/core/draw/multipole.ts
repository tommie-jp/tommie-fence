import { DEFAULT_PITCH, toPoint } from '../model/address.ts';
import { headerStepOf } from '../pinGrid.ts';
import { isTurned, partTypeOf, turnSide } from '../parts.ts';
import type { PartType, PinSide, Turn } from '../parts.ts';
import { lookupBoardPart } from 'fence-kit';
import { NOTE_INK } from '../notes.ts';
import { escapeHtml } from '../render/html.ts';
import type { Standard } from '../standard.ts';
import { labelText, plainText, valueText } from '../tex/figureText.ts';
import type { FigureText } from '../tex/figureText.ts';
import { DEFAULT_WIRE_WIDTH, SIGN_BAR, SIGN_DX, SIGN_SHIFT } from './layout.ts';
import { TEXT_SIZES as TEX_TEXT_PT } from './layout.ts';
import { ANCHOR_OF, OPPOSITE, SIDE_OF, STACK_PT, awayFrom, namePlace } from '../tex/multiPlace.ts';
import { NO_UNIT } from '../tex/partText.ts';
import { besideStemPlace, underAnchor } from '../tex/valueAnchor.ts';
import type { MultiTerminalPart } from '../types.ts';
import { INK } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import { CAP_HEIGHT, DEG, PT_PER_CM } from './metrics.ts';
import { hasPinFont, placeOf, putGateNumbers, putNode, putPinNames } from './place.ts';
import type { Place } from './place.ts';
import { dipShape, dipchipShape, isDip, putDipNumbers, showsDipNumbers } from './dip.ts';
import { drawHeader, headerPinPoint, isDrawableHeader, isHeaderType } from './header.ts';
import { drawKicad, isDrawableKicad, isKicadType, kicadPinPoint } from './kicad.ts';
import type { CaptionShift } from './captionMove.ts';
import type { Vec } from './metrics.ts';
import { MULTIPOLES } from './multipoles.generated.ts';
import { atWidth } from './widthShape.ts';
import { scaleToStep } from './pitched.ts';
import { boxAtWidth } from './strokeBox.ts';
import type { CapturedMultipole } from './multipoles.generated.ts';
import type { PathCommand } from './symbols.generated.ts';

/**
 * 多端子の部品 (トランジスタ・FET・SMA・オペアンプ・論理ゲート) を描く (52 の docs/185 の区切り 2c)。
 *
 * 形とアンカーは TeX の図から取り出した表 (`multipoles.generated.ts`) を、部品の向きに回して置くだけ。
 * 字 (型番と名札) の置き場は TeX で描く道と同じ決め方 (`tex/multiPlace.ts`) を使い、TikZ のノードの箱の
 * 数え方 (余白・外側の余白・寄せ) で字を置く。
 */

/** 表の鍵。± の向き (`+up`) で形が変わる記号は `種類|向き` (scripts/multipoles.mjs と同じ組み方)。 */
const multipoleKey = (part: MultiTerminalPart): string =>
  part.orientation === null ? part.type : `${part.type}|${part.orientation}`;

/** ピンを番地の刻みに乗せる箱 (ボードとピンヘッダ)。形が図の pitch の刻みで縦に伸び縮みする (pitched.ts)。 */
const isPitched = (type: PartType | null): boolean =>
  type !== null && (type.symbol === 'dipchip' || /^sip\d+$/.test(type.symbol));

/** 既定の刻みに対する図の刻みの比。刻みで形の変わらない種類は 1。 */
const stepRatioOf = (part: MultiTerminalPart, pitch: number): number =>
  isPitched(partTypeOf(part)) ? headerStepOf(pitch) / headerStepOf(DEFAULT_PITCH) : 1;

/** 表を引く。その流儀の形が無ければ american の形。どちらにも無ければ undefined。 */
function lookup(key: string, standard: Standard): CapturedMultipole | undefined {
  return MULTIPOLES[standard][key] ?? MULTIPOLES.american[key];
}

/** 反転して描かせた形の鍵の後ろ (scripts/multipoles.mjs と同じ)。 */
const MIRRORED = '|mirror';

type Placed = { readonly symbol: CapturedMultipole; readonly turn: Turn };

/**
 * 取り出した記号と、それを置く向き。流儀で形の違う種類は、その流儀の形。まだ描けない種類は null。
 * **反転で形の変わる記号** (トランスの巻線) は反転して描かせた形を引き、反転は済んだ物として回すだけにする。
 */
function multipoleOf(part: MultiTerminalPart, standard: Standard, pitch: number): Placed | null {
  // DIP は型番の名前で箱の幅が変わるので、表に控えずに式で組む (dip.ts)。
  if (isDip(part.type)) {
    const type = partTypeOf(part);
    const symbol = type === null ? null : dipShape(type, part.type, pitch);
    return symbol === null ? null : { symbol, turn: part.turn };
  }
  const key = multipoleKey(part);
  const ratio = stepRatioOf(part, pitch);
  const mirrored = part.turn.mirror ? lookup(`${key}${MIRRORED}`, standard) : undefined;
  if (mirrored !== undefined) return { symbol: scaleToStep(mirrored, ratio), turn: { ...part.turn, mirror: false } };
  const symbol = lookup(key, standard);
  // 表に無いボードは、DIP と同じ式で組む (表は TeX から取り出した物で、もう増やせない)。
  const board = symbol === undefined ? partTypeOf(part) : null;
  if (board !== null && board.symbol === 'dipchip' && board.pinLabels !== undefined) {
    return { symbol: dipchipShape(board, board.pinLabels.length, pitch), turn: part.turn };
  }
  return symbol === undefined ? null : { symbol: scaleToStep(symbol, ratio), turn: part.turn };
}

/**
 * 自前で描ける多端子の部品か。名札を角に置く物は、まだ TeX に任せる。光の矢 (フォトトランジスタ) は形と一緒に取り出してある。
 */
export function isDrawableMultipole(part: MultiTerminalPart, standard: Standard, pitch: number = DEFAULT_PITCH): boolean {
  // 自前で宣言した箱の部品 (機器・IC) は寸法の関数から組む (header.ts)。
  if (isHeaderType(part.type)) return isDrawableHeader(part, pitch);
  if (isKicadType(part.type)) return isDrawableKicad(part);
  const type = partTypeOf(part);
  const symbol = type === null ? null : multipoleOf(part, standard, pitch)?.symbol ?? null;
  if (type === null || symbol === null) return false;
  // ピンの名前を刷る箱は、名前を置く縁 (`bpin K`) を取り出してある種類だけ。
  const labelled = type.pinLabels === undefined
    || (hasPinFont(type) && type.pinLabels.every((_label, index) => Object.hasOwn(symbol.anchors, `bpin ${index + 1}`)));
  return labelled && type.nameAtCorner !== true;
}

/** 記号の中の字の送り幅 (em)。TeX が刷る cmr10・cmsy10 の字送り。 */
const INNER_ADVANCE: Readonly<Record<string, number>> = { '&': 0.777779, '=': 0.777779, '≥': 0.777779, '1': 0.5 };

type InnerText = NonNullable<CapturedMultipole['texts']>[number];

/**
 * 記号の中の字 (IEC のゲートの `&` `≥1`)。TeX の 1 字ずつの左端と基線に、記号と一緒に回して刷る。
 * **反転した記号でも字は鏡文字にしない** — TeX は字ごと反転して読めない字を刷るが、ここでは字の並び (左端の字から右端の字の
 * 送りの終わりまで) の置き場だけを記号の真ん中を軸に左右に返し、字の順と向きはそのままにする。
 */
function putInnerTexts(canvas: Canvas, texts: readonly InnerText[], at: Vec, turn: Turn): void {
  if (texts.length === 0) return;
  const upright = placeOf(at, { ...turn, mirror: false });
  const left = Math.min(...texts.map((inner) => inner.x));
  const right = Math.max(...texts.map((inner) => inner.x + (INNER_ADVANCE[inner.text] ?? 0) * inner.size));
  for (const inner of texts) {
    const x = turn.mirror ? inner.x - left - right : inner.x;
    const point = upright(x, inner.y);
    canvas.text(escapeHtml(inner.text), point.x, point.y, { size: inner.size, color: INK, rotate: turn.rotate });
  }
}

const num = (value: number): string => String(Math.round(value * 1000) / 1000);

/** 命令の並びを置いた先の SVG の d にする。外枠に数える点も返す (y は上向き)。 */
function placedPath(commands: readonly PathCommand[], place: Place, turn: Turn): { readonly d: string; readonly points: (readonly [number, number])[] } {
  const points: (readonly [number, number])[] = [];
  const point = (x: number, y: number): string => {
    const { x: px, y: py } = place(x, y);
    points.push([px, py]);
    return `${num(px)} ${num(-py)}`;
  };
  const d = commands.map(([name, ...v]) => {
    if (name === 'Z') return 'Z';
    if (name === 'A') {
      // 反転すると弧の回る向きが逆になり、楕円の傾きも裏返る。回すと傾きが足される。
      const sweep = turn.mirror ? 1 - (v[4] ?? 0) : v[4];
      const tilt = (turn.mirror ? -(v[2] ?? 0) : v[2] ?? 0) + turn.rotate;
      return `A${num(v[0] ?? 0)} ${num(v[1] ?? 0)} ${num(tilt)} ${v[3]} ${sweep} ${point(v[5] ?? 0, v[6] ?? 0)}`;
    }
    const pairs: string[] = [];
    for (let index = 0; index < v.length; index += 2) pairs.push(point(v[index] ?? 0, v[index + 1] ?? 0));
    return `${name}${pairs.join(' ')}`;
  }).join('');
  return { d, points };
}

/** 名札を値の外へ逃がす向き (pt)。 */
const STACK_SHIFT: Readonly<Record<string, Vec>> = {
  top: { x: 0, y: STACK_PT }, bottom: { x: 0, y: -STACK_PT }, left: { x: -STACK_PT, y: 0 }, right: { x: STACK_PT, y: 0 },
};

/** 型番の置き場 (点とノードの寄せ) と、型番が出た側。かつて TeX で描いたときと同じ決め方。 */
function valuePlace(part: MultiTerminalPart, type: PartType, anchorPoint: (name: string) => Vec): { readonly at: Vec; readonly anchor: string; readonly outward: string } {
  const blocked = type.valueAwayFrom;
  const free = blocked === undefined ? null : awayFrom(type, blocked, part.turn);
  const place = free?.place ?? underAnchor(part.turn);
  const outward = free?.outward ?? 'north';
  const aside = free === null ? besideStemPlace(part, type) : null;
  if (aside === null) return { at: anchorPoint(place), anchor: outward, outward };
  // `under -| stem` は「stem の横の位置で、under の高さ」。
  return { at: { x: anchorPoint(aside.stem).x, y: anchorPoint(aside.under).y }, anchor: aside.anchor, outward };
}

/** 字の大きさ (pt)。箱の中の字は種類が `font=\\scriptsize` を持てば小さい字。 */
const nodePtOf = (type: PartType): number => ((type.options ?? []).includes('font=\\scriptsize') ? TEX_TEXT_PT.script : TEX_TEXT_PT.normal);

/**
 * 字をノードの中の字として置く。寄せは真ん中、基線は `X` の高さの半分下。
 * **リレーの形だけは字が点から右へ伸びる** — 形の `text` アンカーが「`value` の点から右へ」になっている
 * (tex/shapes.ts の `relayShapeTex`)。差し込む字は目印の箱の真ん中に来るので、字の幅の半分だけ右が真ん中。
 */
const RIGHTWARD_INSIDE: ReadonlySet<string> = new Set(['relay2c']);

function putInside(canvas: Canvas, text: FigureText, size: number, at: Vec, symbol: string): void {
  const x = RIGHTWARD_INSIDE.has(symbol) ? at.x + (text.em * size) / 2 : at.x;
  canvas.text(text.markup, x, at.y - (CAP_HEIGHT * size) / 2, { size, color: NOTE_INK, align: 'center' });
}

/**
 * 箱の中の字・型番を置き、型番が出た側 (名札が避ける側) を返す。かつて TeX で描いたときと同じ決め方:
 *
 * - ボード (`pico2`) は箱の中に種類の名前、型番は箱の外
 * - 中に型番を書く箱 (`valueInside`) は箱の中。立てた DIP は番号の列の間に入らないので下の外 (`valueBelowUpright`)
 * - **回した箱の中の字は一緒に回る**ので、回したら字は別のノードにして立てる (掛け先は `turnedValueAnchor`)
 * - ほかは型番を記号の外 (`valuePlace`)
 */
function drawValues(canvas: Canvas, part: MultiTerminalPart, type: PartType, anchorPoint: (name: string) => Vec, wire: number): PinSide | null {
  const board = lookupBoardPart(part.type);
  const kind = board === null ? null : plainText(board.mark ?? part.type);
  const value = part.value === null ? null : valueText(part.value, NO_UNIT.tex, null);
  const turned = isTurned(part.turn);
  const below = type.valueBelowUpright === true && (part.turn.rotate === 0 || part.turn.rotate === 180);
  const inside = type.valueInside === true && !below;
  const inner = type.turnedValueAnchor ?? 'center';

  // 立てた箱のノードの中の字 (種類か、中に書く型番)。
  const content = kind ?? (inside ? value : null);
  if (!turned && content !== null) putInside(canvas, content, nodePtOf(type), anchorPoint(inner), type.symbol);
  const turnedInside = turned ? content : null;

  if (kind !== null) {
    if (turnedInside !== null) putNode(canvas, turnedInside, TEX_TEXT_PT.script, anchorPoint(inner), 'center', wire);
    if (value === null) return null;
    // ボードの型番は箱の外 (ピンの無い辺)。
    const placed = valuePlace(part, type, anchorPoint);
    putNode(canvas, value, TEX_TEXT_PT.script, placed.at, placed.outward, wire, undefined, undefined, 'value');
    return SIDE_OF[OPPOSITE[placed.outward] ?? 'south'] ?? null;
  }
  if (inside) {
    // 回した箱の型番。外の辺に出す種類 (リレー) は、その辺の外へ寄せる。
    const besideSide = type.turnedValueSide === undefined ? null : turnSide(type.turnedValueSide, part.turn);
    const besideAnchor = besideSide === null ? null : OPPOSITE[ANCHOR_OF[besideSide] ?? 'west'] ?? null;
    if (turnedInside !== null) putNode(canvas, turnedInside, TEX_TEXT_PT.script, anchorPoint(inner), besideAnchor ?? 'center', wire);
    // **箱の中の値は外を塞がない。** 回して外の辺に出した型番だけ、名札が避ける。
    return besideSide !== null && turned && value !== null ? besideSide : null;
  }
  if (value === null) return null;
  const placed = valuePlace(part, type, anchorPoint);
  putNode(canvas, value, TEX_TEXT_PT.script, placed.at, placed.anchor, wire, undefined, undefined, 'value');
  return SIDE_OF[OPPOSITE[placed.outward] ?? 'south'] ?? null;
}

/** ピンを指す線の端 (図の座標、pt)。描けない部品なら null。 */
export function pinPoint(part: MultiTerminalPart, anchor: string, pitch: number, standard: Standard): Vec | null {
  if (isHeaderType(part.type)) return headerPinPoint(part, anchor, pitch);
  if (isKicadType(part.type)) return kicadPinPoint(part, anchor, pitch);
  const placed = multipoleOf(part, standard, pitch);
  const at = placed?.symbol.anchors[anchor];
  if (placed === null || at === undefined) return null;
  const point = toPoint(part.at, pitch);
  return placeOf({ x: point.x * PT_PER_CM, y: point.y * PT_PER_CM }, placed.turn)(at[0], at[1]);
}

export function drawMultipole(canvas: Canvas, part: MultiTerminalPart, pitch: number, wire: number, standard: Standard, moves?: CaptionShift): void {
  if (isHeaderType(part.type)) {
    drawHeader(canvas, part, pitch, wire);
    return;
  }
  if (isKicadType(part.type)) {
    drawKicad(canvas, part, pitch, wire, moves);
    return;
  }
  const placedSymbol = multipoleOf(part, standard, pitch);
  const type = partTypeOf(part);
  if (placedSymbol === null || type === null) return;
  const { turn } = placedSymbol;
  // 太さで形の変わる記号は、控えた 1.6 pt の形との按分で描く。その外枠はもうその太さの外枠。
  const sized = wire !== DEFAULT_WIRE_WIDTH && placedSymbol.symbol.widthBound === true && placedSymbol.symbol.thick !== undefined;
  const symbol = sized && placedSymbol.symbol.thick !== undefined ? atWidth(placedSymbol.symbol, placedSymbol.symbol.thick, wire) : placedSymbol.symbol;
  const point = toPoint(part.at, pitch);
  // 形とアンカーは置く向き (反転を済ませた形なら回すだけ)。字の置き場の決め方は書いた向きのまま (TeX の道と同じ)。
  const place = placeOf({ x: point.x * PT_PER_CM, y: point.y * PT_PER_CM }, turn);

  for (const path of symbol.paths) {
    const placed = placedPath(path.d, place, turn);
    canvas.shape(placed.d, { ...path, width: path.width * wire }, placed.points);
  }
  // 記号の外枠 (取り出した箱を図の線の太さに合わせ、向きのぶん回す)。
  const { left, right, top, bottom } = sized ? symbol.box : boxAtWidth(symbol.box, symbol.paths, wire);
  for (const [x, y] of [[left, top], [right, top], [left, bottom], [right, bottom]] as const) {
    const corner = place(x, y);
    canvas.hold({ left: corner.x, right: corner.x, bottom: corner.y, top: corner.y });
  }

  const anchorPoint = (name: string): Vec => {
    const at = symbol.anchors[name] ?? [0, 0];
    return place(at[0], at[1]);
  };
  putInnerTexts(canvas, symbol.texts ?? [], { x: point.x * PT_PER_CM, y: point.y * PT_PER_CM }, turn);
  // circuitikz が記号の中に刷る DIP のピンの番号は、記号と一緒に (名札より前に) 置く。
  if (isDip(part.type) && showsDipNumbers(type)) putDipNumbers(canvas, Object.keys(type.pinRow ?? {}).length, turn, anchorPoint);
  const valueSide = drawValues(canvas, part, type, anchorPoint, wire);
  const name = namePlace(type, part.turn, valueSide);
  putNode(
    canvas, labelText(part.id, part.id), TEX_TEXT_PT.normal, anchorPoint(name.at), name.anchor, wire,
    name.stack === null ? undefined : STACK_SHIFT[name.stack], undefined, 'name',
  );
  putPinNames(canvas, type, part.turn, anchorPoint, wire);
  putGateNumbers(canvas, part, type, anchorPoint, wire);
  if (type.symbol === 'plain amp') drawAmplifierSigns(canvas, part, anchorPoint, wire);
}

/**
 * オペアンプの ±。**記号と一緒には回らない** — 棒は図にまっすぐ描く。
 * 置き場はピンからもう一方のピンへ SIGN_SHIFT だけ寄せた点。立った記号は そこから右へ、回した記号は
 * ピンを結ぶ線に直角な向きへ SIGN_DX だけ入った点を真ん中に描く。
 */
function drawAmplifierSigns(canvas: Canvas, part: MultiTerminalPart, anchorPoint: (name: string) => Vec, wire: number): void {
  const [bar, dx] = [SIGN_BAR * PT_PER_CM, SIGN_DX * PT_PER_CM];
  const plusPin = anchorPoint('+');
  const minusPin = anchorPoint('-');
  const toward = (from: Vec, to: Vec, part_: number): Vec => ({ x: from.x + (to.x - from.x) * part_, y: from.y + (to.y - from.y) * part_ });
  const plus = toward(plusPin, minusPin, SIGN_SHIFT);
  const minus = toward(minusPin, plusPin, SIGN_SHIFT);
  const horizontal = (centre: Vec): void => canvas.line([[centre.x - bar / 2, centre.y], [centre.x + bar / 2, centre.y]], wire);
  const vertical = (centre: Vec): void => canvas.line([[centre.x, centre.y - bar / 2], [centre.x, centre.y + bar / 2]], wire);

  if (!isTurned(part.turn)) {
    // 立った記号: 点から右へ dx 離して、長さ bar の棒。+ は縦の棒も。
    const plusAt = { x: plus.x + dx + bar / 2, y: plus.y };
    horizontal(plusAt);
    vertical(plusAt);
    horizontal({ x: minus.x + dx + bar / 2, y: minus.y });
    return;
  }
  // 回した記号: `($from!dx!角度:(toward)$)` — from から toward へ向かう向きを角度 (反時計回り) だけ回し、dx 進んだ点。
  const hand = part.turn.mirror ? 1 : -1;
  const into = (from: Vec, to: Vec, quarter: number): Vec => {
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const angle = quarter * hand * DEG;
    const [ux, uy] = [(to.x - from.x) / length, (to.y - from.y) / length];
    return { x: from.x + dx * (ux * Math.cos(angle) - uy * Math.sin(angle)), y: from.y + dx * (ux * Math.sin(angle) + uy * Math.cos(angle)) };
  };
  const plusIn = into(plus, minusPin, 90);
  horizontal(plusIn);
  vertical(plusIn);
  horizontal(into(minus, plusPin, -90));
}
