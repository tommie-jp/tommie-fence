import { DEFAULT_PITCH, toPoint } from '../model/address.ts';
import { isTurned, partTypeOf } from '../parts.ts';
import type { PartType, Turn } from '../parts.ts';
import type { Standard } from '../standard.ts';
import { labelText, valueText } from '../tex/figureText.ts';
import { SIGN_BAR, SIGN_DX, SIGN_SHIFT } from '../tex/generate.ts';
import { TEXT_PT as TEX_TEXT_PT } from '../tex/marks.ts';
import { OPPOSITE, SIDE_OF, STACK_PT, awayFrom, namePlace } from '../tex/multiPlace.ts';
import { NO_UNIT } from '../tex/partText.ts';
import { besideStemPlace, underAnchor } from '../tex/valueAnchor.ts';
import type { MultiTerminalPart } from '../types.ts';
import type { Canvas } from './canvas.ts';
import { DEG, PT_PER_CM } from './metrics.ts';
import { hasPinFont, placeOf, putGateNumbers, putNode, putPinNames } from './place.ts';
import type { Place } from './place.ts';
import { drawHeader, headerPinPoint, isDrawableHeader, isHeaderType } from './header.ts';
import type { Vec } from './metrics.ts';
import { MULTIPOLES } from './multipoles.generated.ts';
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
const multipoleKey = (part: MultiTerminalPart): string => (part.orientation === null ? part.type : `${part.type}|${part.orientation}`);

/** 表を引く。載っていなければ undefined、載っていて null なら「その流儀ではまだ描けない」。 */
function lookup(key: string, standard: Standard): CapturedMultipole | null | undefined {
  const own = MULTIPOLES[standard];
  // 載っていて null なら、その流儀の形は記号の中に字があってまだ描けない (american の形で代えない)。
  if (Object.hasOwn(own, key)) return own[key] ?? null;
  return Object.hasOwn(MULTIPOLES.american, key) ? MULTIPOLES.american[key] ?? null : undefined;
}

/** 反転して描かせた形の鍵の後ろ (scripts/multipoles.mjs と同じ)。 */
const MIRRORED = '|mirror';

type Placed = { readonly symbol: CapturedMultipole; readonly turn: Turn };

/**
 * 取り出した記号と、それを置く向き。流儀で形の違う種類は、その流儀の形。まだ描けない種類は null。
 * **反転で形の変わる記号** (トランスの巻線) は反転して描かせた形を引き、反転は済んだ物として回すだけにする。
 */
function multipoleOf(part: MultiTerminalPart, standard: Standard): Placed | null {
  const key = multipoleKey(part);
  const mirrored = part.turn.mirror ? lookup(`${key}${MIRRORED}`, standard) : undefined;
  if (mirrored !== undefined) return mirrored === null ? null : { symbol: mirrored, turn: { ...part.turn, mirror: false } };
  const symbol = lookup(key, standard);
  return symbol === undefined || symbol === null ? null : { symbol, turn: part.turn };
}

/**
 * 自前で描ける多端子の部品か。**型番だけを外に書く素直な記号**に限る —
 * 箱の中に字を書く物・飾り (光の矢) のある物は、まだ TeX に任せる。
 */
export function isDrawableMultipole(part: MultiTerminalPart, standard: Standard): boolean {
  // 自前で宣言した箱の部品 (機器・IC) は寸法の関数から組む (header.ts)。
  if (isHeaderType(part.type)) return isDrawableHeader(part, DEFAULT_PITCH);
  const type = partTypeOf(part);
  const symbol = type === null ? null : multipoleOf(part, standard)?.symbol ?? null;
  if (type === null || symbol === null) return false;
  // ピンの名前を刷る箱は、名前を置く縁 (`bpin K`) を取り出してある種類だけ。
  const labelled = type.pinLabels === undefined
    || (hasPinFont(type) && type.pinLabels.every((_label, index) => Object.hasOwn(symbol.anchors, `bpin ${index + 1}`)));
  return type.valueInside !== true && labelled && type.ornament === undefined && type.nameAtCorner !== true;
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

/** 型番の置き場 (点とノードの寄せ) と、型番が出た側。tex/generate.ts の `drawMultiTerminal` と同じ決め方。 */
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

/** ピンを指す線の端 (図の座標、pt)。描けない部品なら null。 */
export function pinPoint(part: MultiTerminalPart, anchor: string, pitch: number, standard: Standard): Vec | null {
  if (isHeaderType(part.type)) return headerPinPoint(part, anchor, pitch);
  const placed = multipoleOf(part, standard);
  const at = placed?.symbol.anchors[anchor];
  if (placed === null || at === undefined) return null;
  const point = toPoint(part.at, pitch);
  return placeOf({ x: point.x * PT_PER_CM, y: point.y * PT_PER_CM }, placed.turn)(at[0], at[1]);
}

export function drawMultipole(canvas: Canvas, part: MultiTerminalPart, pitch: number, wire: number, standard: Standard): void {
  if (isHeaderType(part.type)) {
    drawHeader(canvas, part, pitch, wire);
    return;
  }
  const placedSymbol = multipoleOf(part, standard);
  const type = partTypeOf(part);
  if (placedSymbol === null || type === null) return;
  const { symbol, turn } = placedSymbol;
  const point = toPoint(part.at, pitch);
  // 形とアンカーは置く向き (反転を済ませた形なら回すだけ)。字の置き場の決め方は書いた向きのまま (TeX の道と同じ)。
  const place = placeOf({ x: point.x * PT_PER_CM, y: point.y * PT_PER_CM }, turn);

  for (const path of symbol.paths) {
    const placed = placedPath(path.d, place, turn);
    canvas.shape(placed.d, { ...path, width: path.width * wire }, placed.points);
  }
  // 記号の外枠 (取り出した箱を、向きのぶん回す)。
  const { left, right, top, bottom } = symbol.box;
  for (const [x, y] of [[left, top], [right, top], [left, bottom], [right, bottom]] as const) {
    const corner = place(x, y);
    canvas.hold({ left: corner.x, right: corner.x, bottom: corner.y, top: corner.y });
  }

  const anchorPoint = (name: string): Vec => {
    const at = symbol.anchors[name] ?? [0, 0];
    return place(at[0], at[1]);
  };
  // 型番 (scriptsize) が先、名札が後 (TeX の図の字の順)。
  const value = part.value === null ? null : valuePlace(part, type, anchorPoint);
  if (value !== null && part.value !== null) {
    putNode(canvas, valueText(part.value, NO_UNIT.tex, null), TEX_TEXT_PT.script, value.at, value.anchor, wire);
  }
  const valueSide = value === null ? null : SIDE_OF[OPPOSITE[value.outward] ?? 'south'] ?? null;
  const name = namePlace(type, part.turn, valueSide);
  putNode(
    canvas, labelText(part.id, part.id), TEX_TEXT_PT.normal, anchorPoint(name.at), name.anchor, wire,
    name.stack === null ? undefined : STACK_SHIFT[name.stack],
  );
  putPinNames(canvas, type, part.turn, anchorPoint, wire);
  putGateNumbers(canvas, part, type, anchorPoint, wire);
  if (type.symbol === 'plain amp') drawAmplifierSigns(canvas, part, anchorPoint, wire);
}

/**
 * オペアンプの ± (tex/generate.ts の `amplifierSigns` と同じ描き方)。**記号と一緒には回らない** — 棒は図にまっすぐ描く。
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
