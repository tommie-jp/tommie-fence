import { LIMITS } from '../limits.ts';
import { DEFAULT_PITCH, toPoint } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import { noteAnchorCell, resolveNoteTarget } from '../model/circuit.ts';
import type { Circuit, NoteAnchor } from '../model/circuit.ts';
import {
  DEFAULT_NOTE_SIZE, NOTE_INK, noteBoldWidth, noteColor, noteLine, noteMonoWidth, notePt, noteSourceLine, noteSpan,
  noteWidth,
} from '../notes.ts';
import type { NoteSize } from '../notes.ts';
import { isTurned, laidOf, lookupPartType, partTypeOf } from '../parts.ts';
import type { Laid } from '../parts.ts';
import { EMPTY_STYLE } from '../parser/style.ts';
import { escapeHtml } from '../render/html.ts';
import { BOX_CORNER, BOX_PAD, NOTE_RADIUS, arrowGap, listingOf, trimSegment } from './layout.ts';
import { labelText, plainText, valueText } from '../tex/figureText.ts';
import type { FigureText } from '../tex/figureText.ts';
import {
  BIPOLE_LENGTH, DEFAULT_WIRE_WIDTH, GRID_DOT_OPACITY, LIGHT_ARROW_REACH, LIGHT_VALUE_GAP, anchorFacing, cellsOf,
  gridExtent, groundScale,
} from './layout.ts';
import { unitOf } from '../tex/partText.ts';
import type { Standard } from '../standard.ts';
import type {
  ArrowNote, BoxNote, CircleNote, Endpoint, LineNote, OneTerminalPart, PartSpec, SourceNote, StyleSpec, TextNote, TwoTerminalPart,
} from '../types.ts';
import { STAMP_TEXT } from '../version.ts';
import { createCanvas } from './canvas.ts';
import { drawCurrent } from './current.ts';
import { drawPortArrows, portArrowsOf } from './portArrow.ts';
import type { Box, Canvas, Caption, CaptionRole } from './canvas.ts';
import { placeLabel, placeStackedLabel } from './labelPlace.ts';
import { canDrawVoltage, canDrawVoltageArc, drawVoltage, drawVoltageArc } from './voltage.ts';
import { captionMoves, newTrace, recording } from './captionMove.ts';
import type { CaptionMoves, Movable, Trace } from './captionMove.ts';
import { kicadBody } from './kicad.ts';
import { drawMultipole, isDrawableMultipole, pinPoint } from './multipole.ts';
import { branchDotsOf } from './branchDots.ts';
import type { PlacedLead, PlacedWire } from './branchDots.ts';
import { CAP_HEIGHT, CAP_WIDTH, DEG, INNER_SEP, PT_PER_CM, TEXT_PT } from './metrics.ts';
import { drawRail } from './rail.ts';
import type { Vec } from './metrics.ts';
import { boxAtWidth } from './strokeBox.ts';
import { atWidth } from './widthShape.ts';
import { CAPTURED } from './symbols.generated.ts';
import type { CapturedSymbol, PathCommand } from './symbols.generated.ts';
import type { PlacedLabel } from './labelPlace.ts';

/**
 * 回路図を SVG で描く (52 の docs/185)。図を描く唯一の道。
 *
 * 寸法・字の置き場・外枠・描く順は、かつて TeX (circuitikz) に描かせた図を測って写した。
 *
 * 描けるのは `drawableOf` が通した図だけ。1 つでも描けない物があれば null を返す (コアが UNDRAWABLE のエラーを出す)。
 * 出す SVG は線が `#000`、升目が `gray` の素の色なので、仕上げ (`render/finish.ts` の色の塗り替えと大きさ) をそのまま通せる。
 *
 * 座標は pt で、y は上向き (TikZ と同じ)。裏返すのは canvas。
 */

/** 2 端子の記号の長さ (pt)。記号の寸法はどれもこの長さとの比で決まる。 */
const UNIT = BIPOLE_LENGTH * PT_PER_CM;
const GRID_LABEL_PT = 7;
/** 節点 (`circ`) と端子 (`ocirc`) の丸の半径。 */
const NODE_RADIUS = 0.04 * UNIT;
/** 升目の色。描き上がったあとグリッドの色に塗り替わる。 */
const GRAY = 'gray';
export const DEFAULT_STANDARD: Standard = 'american';

/** 自前で描ける 2 端子の記号。体の半分の長さ・字を掛ける縁までの距離・描き方。 */
type Bipole = {
  /** 両端の線が体に届く所 (真ん中からの距離。入り側は負)。 */
  readonly leadIn: number;
  readonly leadOut: number;
  /** 字を掛ける縁までの距離 (進む向きの左が north、右が south)。 */
  readonly north: number;
  readonly south: number;
  /** 3 本目のピン (ポテンショメータの `wiper`)。真ん中からの距離 (進む向き・y は下向き)。 */
  readonly anchors?: Readonly<Record<string, readonly [number, number]>>;
  /** TeX の図から読んだ記号の上下の外枠 (y は下向き。軸からの距離)。図の線の太さを渡す。手で式にした記号には無い。 */
  readonly extent?: (wire: number) => { readonly top: number; readonly bottom: number };
  readonly draw: (canvas: Canvas, centre: Vec, along: Vec, across: Vec, wire: number) => void;
};

const at = (centre: Vec, along: Vec, across: Vec, a: number, b: number): readonly [number, number] =>
  [centre.x + along.x * a + across.x * b, centre.y + along.y * a + across.y * b];

/**
 * 抵抗 (ジグザグ)。山は 6 つで、振れは記号の長さの 0.15 倍。
 * circuitikz 1.0 は線の太さの半分だけ体を長く取り、ジグザグ全体を進む向きへ同じだけずらして描く (実測)。
 */
const RESISTOR: Bipole = {
  leadIn: -0.4 * UNIT,
  leadOut: 0.4 * UNIT,
  north: 1.1 * 0.15 * UNIT,
  south: 1.1 * 0.15 * UNIT,
  draw: (canvas, centre, along, across, wire) => {
    const shift = wire / 2;
    const half = 0.4 * UNIT + shift;
    const step = half / 6;
    const swing = 0.15 * UNIT;
    const peaks = [-5, -3, -1, 1, 3, 5].map((k, index) => at(centre, along, across, k * step + shift, index % 2 === 0 ? swing : -swing));
    canvas.line(
      [at(centre, along, across, -half - shift, 0), ...peaks, at(centre, along, across, half + shift, 0)],
      2 * wire, { join: 'bevel' },
    );
  },
};

/** コンデンサ (平行な 2 枚の極板)。極板の間は記号の長さの 0.2 倍、極板の長さは 0.6 倍。 */
const CAPACITOR: Bipole = {
  leadIn: -0.1 * UNIT,
  leadOut: 0.1 * UNIT,
  north: 1.1 * 0.3 * UNIT,
  south: 1.1 * 0.3 * UNIT,
  draw: (canvas, centre, along, across, wire) => {
    for (const side of [-1, 1]) {
      canvas.line(
        [at(centre, along, across, side * 0.1 * UNIT, -0.3 * UNIT), at(centre, along, across, side * 0.1 * UNIT, 0.3 * UNIT)],
        2 * wire,
      );
    }
  },
};

/** 命令の並びを、記号の真ん中へ移して (回して) SVG の d にする。外枠に数える点も返す (y は上向き)。 */
function placedPath(commands: readonly PathCommand[], centre: Vec, turn: number): { readonly d: string; readonly points: (readonly [number, number])[] } {
  const cos = Math.cos(turn * DEG);
  const sin = Math.sin(turn * DEG);
  const points: (readonly [number, number])[] = [];
  // 控えた座標は y が下向き。回してから、図の座標 (SVG では y を裏返した所) へ移す。
  const point = (x: number, y: number): string => {
    const px = centre.x + x * cos - y * sin;
    const py = -centre.y + x * sin + y * cos;
    points.push([px, -py]);
    return `${num(px)} ${num(py)}`;
  };
  const d = commands.map(([name, ...v]) => {
    if (name === 'Z') return 'Z';
    if (name === 'A') return `A${num(v[0] ?? 0)} ${num(v[1] ?? 0)} ${num((v[2] ?? 0) + turn)} ${v[3]} ${v[4]} ${point(v[5] ?? 0, v[6] ?? 0)}`;
    const pairs: string[] = [];
    for (let index = 0; index < v.length; index += 2) pairs.push(point(v[index] ?? 0, v[index + 1] ?? 0));
    return `${name}${pairs.join(' ')}`;
  }).join('');
  return { d, points };
}

const num = (value: number): string => String(Math.round(value * 1000) / 1000);

/**
 * TeX の図から取り出した記号 (symbols.generated.ts) を、手で書いた記号と同じ形にする。
 * 形は線の太さ 0.8 pt で取り出してあるので、その太さの図でだけ使う (`isDrawable`)。
 */
const capturedBipole = (symbol: CapturedSymbol, sized = false): Bipole => ({
  leadIn: symbol.leadIn,
  leadOut: symbol.leadOut,
  north: symbol.north,
  south: symbol.south,
  // 太さで按分した形 (`sized`) の外枠は、もうその太さの外枠。
  ...(symbol.extent === undefined ? {} : {
    extent: (wire: number) => (sized ? symbol.extent : boxAtWidth(symbol.extent, symbol.paths, wire)),
  }),
  ...(symbol.anchors === undefined ? {} : { anchors: symbol.anchors }),
  draw: (canvas, centre, along, _across, wire) => {
    // 部品の向き (y が上向きで反時計回り) を、SVG の向き (時計回り) に直す。
    const turn = -Math.atan2(along.y, along.x) / DEG;
    for (const path of symbol.paths) {
      const placed = placedPath(path.d, centre, turn);
      canvas.shape(placed.d, { ...path, width: path.width * wire }, placed.points);
    }
    // 回さない形 (丸い電源の中の波) と、記号の中の字 (計器の V)。
    for (const path of symbol.upright ?? []) {
      const placed = placedPath(path.d, centre, 0);
      canvas.shape(placed.d, { ...path, width: path.width * wire }, placed.points);
    }
    for (const inner of symbol.inner ?? []) {
      const look = { size: inner.size, color: NOTE_INK, align: inner.anchor === 'middle' ? 'center' as const : 'left' as const };
      // 記号と一緒に回る字は、記号の真ん中を軸に回す。
      canvas.text(escapeHtml(inner.text), centre.x + inner.x, centre.y - inner.y,
        inner.turns === true && turn !== 0 ? { ...look, rotate: turn, about: centre } : look);
    }
  },
});

/** 形を描いても外枠を広げない画面 (外枠は呼ぶ側が TeX の図から読んだ数で広げる)。 */
const quiet = (canvas: Canvas): Canvas => ({ ...canvas, shape: (d, look) => canvas.shape(d, look, []), hold: () => undefined });

/** 直流電源の丸の中の + と −。**先に書いた番地が + 側**で、棒は図にまっすぐ描く。 */
const DC_REACH = 0.6 * 0.3 * UNIT;
const DC_BAR = DC_REACH * 0.75;
const DC_GAP = DC_REACH - DC_BAR / 2;

function directCurrentSource(circle: Bipole): Bipole {
  return {
    ...circle,
    draw: (canvas, centre, along, across, wire) => {
      circle.draw(canvas, centre, along, across, wire);
      const plus = { x: centre.x - along.x * DC_GAP, y: centre.y - along.y * DC_GAP };
      const minus = { x: centre.x + along.x * DC_GAP, y: centre.y + along.y * DC_GAP };
      const half = DC_BAR / 2;
      canvas.line([[plus.x - half, plus.y], [plus.x + half, plus.y]], wire);
      canvas.line([[plus.x, plus.y - half], [plus.x, plus.y + half]], wire);
      canvas.line([[minus.x - half, minus.y], [minus.x + half, minus.y]], wire);
    },
  };
}

/** 素の線 (`short`)。記号が無く、両端の線が真ん中でつながるだけ。 */
const SHORT: Bipole = { leadIn: 0, leadOut: 0, north: 0, south: 0, draw: () => undefined };

/** 手で式にした記号 (american の抵抗とコンデンサ)。線の太さが変わっても同じ形で描ける。 */
const HAND_DRAWN: Readonly<Record<string, Bipole>> = { resistor: RESISTOR, capacitor: CAPACITOR };

/** 名札の下に印 (`NTC`) を足すだけで、記号は同じ種類。 */
const SAME_SHAPE: Readonly<Record<string, string>> = { 'thermistor-ntc': 'thermistor', 'thermistor-ptc': 'thermistor' };

/**
 * その種類の記号。流儀 (`standard:`) で形の違う種類は、その流儀の形で描く。まだ描けない種類は null。
 * 取り出した記号の点の座標は、ほとんどの種類で線の太さで変わらない (線の幅は図の線の太さとの比、外枠は `extent` が太さに合わせる)。
 * 太さで形の変わる種類 (`widthBound`。矢じりは線の太さで大きくなる) は、控えた 1.6 pt の形との按分で描き (`widthShape.ts`)、
 * 按分で当たらない種類 (`thick` の無い物) は、ほかの太さの図でも 0.8 pt の形のまま描く。
 */
function bipoleOf(part: TwoTerminalPart, standard: Standard, wire: number): Bipole | null {
  const { type } = part;
  // 素の線は流儀も太さも選ばない。値は記号の無い 2 端子として線の真ん中に置く (TeX の図と合う)。
  if (type === 'short') return SHORT;
  if (standard === 'american' && Object.hasOwn(HAND_DRAWN, type)) return HAND_DRAWN[type] ?? null;
  // 可変の矢のある記号は、置いた向きで形が違う (矢を右上へ向ける `mirror` `invert`)。向きごとに控えた形を引く。
  // 印の付く種類 (NTC サーミスタ) は、印の無い種類と同じ記号 (名札が 2 行になるだけ)。
  const shape = SAME_SHAPE[type] ?? type;
  const key = lookupPartType(type)?.tunable === undefined ? shape : `${shape}|${laidOfPart(part)}`;
  const own = CAPTURED[standard];
  const symbol = Object.hasOwn(own, key) ? own[key] : Object.hasOwn(CAPTURED.american, key) ? CAPTURED.american[key] : undefined;
  if (symbol === undefined) return null;
  // 太さで形の変わる記号は、控えた 1.6 pt の形 (`thick`) との按分で描く。按分で当たらない記号 (`thick` の無い物) は
  // 0.8 pt の形のまま描く (矢じりの大きさなどが TeX の図と少し違う)。
  const sized = wire !== DEFAULT_WIRE_WIDTH && symbol.widthBound === true && symbol.thick !== undefined;
  const shaped = sized && symbol.thick !== undefined ? atWidth(symbol, symbol.thick, wire) : symbol;
  // 直流電源だけは、丸の中の符号を部品の向きに合わせて描き足す (取り出した横向きの符号は使わない)。
  if (type === 'vsource') return directCurrentSource(capturedBipole({ ...shaped, upright: [] }, sized));
  // 光の矢のある記号の値は別の所に置かれるので、取り出した「上の縁」は当てにならない。下と同じにする。
  return capturedBipole(lookupPartType(type)?.lightArrows === true ? { ...shaped, north: shaped.south } : shaped, sized);
}


/** 2 端子を置いた向き (図の座標の差で決める)。 */
function laidOfPart(part: TwoTerminalPart): Laid {
  const from = toPoint(part.from, DEFAULT_PITCH);
  const to = toPoint(part.to, DEFAULT_PITCH);
  return laidOf(to.x - from.x, to.y - from.y);
}

/** 2 端子の部品の 3 本目のピン (`P1.w`) の点 (pt、y は上向き)。描けない部品・知らないピンなら null。 */
function bipolePinPoint(part: TwoTerminalPart, anchor: string, pitch: number, standard: Standard, wire: number): Vec | null {
  const offset = bipoleOf(part, standard, wire)?.anchors?.[anchor];
  if (offset === undefined) return null;
  const from = cm(toPoint(part.from, pitch));
  const to = cm(toPoint(part.to, pitch));
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return null;
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const [x, y] = at({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, along, { x: -along.y, y: along.x }, offset[0], -offset[1]);
  return { x, y };
}

/**
 * アンテナ (circuitikz の `antenna`。TeX の図で測った)。縦の線の上に、太さ 2 倍の逆三角。
 * 線は点から太さの半分だけ左に寄る (形が `4 刻み − 線の太さの半分` から描き始める)。
 */
const ANTENNA_HEIGHT = 51.215;
const ANTENNA_HALF = 8.536;
const ANTENNA_DROP = 17.072;

function drawAntenna(canvas: Canvas, x: number, y: number, wire: number): void {
  const stem = x - wire / 2;
  const top = y + ANTENNA_HEIGHT;
  canvas.line([[stem, y], [stem, top]], wire);
  canvas.line([[stem, top], [stem + ANTENNA_HALF, top], [stem, top - ANTENNA_DROP], [stem - ANTENNA_HALF, top], [stem, top]], 2 * wire);
}

/** 自前で描ける 1 端子の記号。 */
const MONOPOLES: ReadonlySet<string> = new Set(['port', 'antenna', 'ground', 'vcc', 'vee']);

/**
 * この図を自前で描けるか。**描けない物が 1 つでもあれば描かない** — 一部だけ自前にすると、
 * 同じ図の中で記号の形が混ざる。描けない理由は返さない (呼ぶ側は黙って TeX に描かせる)。
 */
export function isDrawable(circuit: Circuit, style: StyleSpec): boolean {
  const standard = style.standard ?? DEFAULT_STANDARD;
  const wire = style.wireWidth ?? DEFAULT_WIRE_WIDTH;
  // ピンを指す線は、自前で描ける部品のピン (多端子の部品と、3 本目のピンのある 2 端子) だけ。
  const byId = new Map(circuit.parts.map((part) => [part.id, part]));
  const reachable = (end: Endpoint): boolean => {
    if (end.kind === 'cell') return true;
    const part = byId.get(end.part);
    if (part?.kind === 'two-terminal') return bipolePinPoint(part, end.pin, DEFAULT_PITCH, standard, wire) !== null;
    return part?.kind === 'multi-terminal' && pinPoint(part, end.pin, DEFAULT_PITCH, standard) !== null;
  };
  if (circuit.wires.some((line) => !reachable(line.from) || !reachable(line.to))) return false;

  // 自前の矢 (電圧・電流・端子の向き) は、TeX でも線の太さで形が変わらない (線の太さ 0.4〜2.4 pt の図で確かめた)。
  return circuit.parts.every((part) => {
    if (part.kind === 'two-terminal') {
      // 電圧は、置き場を TeX の図から測ってある種類で描く (american の ±、european と jis の矢)。
      const shape = SAME_SHAPE[part.type] ?? part.type;
      const voltage = part.voltage === null || (standard === 'american' ? canDrawVoltage(shape) : canDrawVoltageArc(standard, shape));
      return bipoleOf(part, standard, wire) !== null && voltage;
    }
    if (part.kind === 'one-terminal') {
      // 回せるのはグラウンドと電源の印だけ (文法がそう決めている)。
      return MONOPOLES.has(part.type) && (['ground', 'vcc', 'vee'].includes(part.type) || !isTurned(part.turn));
    }
    return isDrawableMultipole(part, standard, style.pitch ?? DEFAULT_PITCH);
  });
}

const cm = (point: Vec): Vec => ({ x: point.x * PT_PER_CM, y: point.y * PT_PER_CM });

const ink = (text: FigureText): string => text.markup;

/** 名札と値の字に付ける印 (役と字の幅)。fence-check が見る帯になる (canvas.ts の `captions`)。 */
const tagOf = (role: CaptionRole, text: FigureText): { readonly role: CaptionRole; readonly width: number } => ({ role, width: text.em * TEXT_PT });

function putLabel(canvas: Canvas, text: FigureText, placed: PlacedLabel, role: CaptionRole): void {
  canvas.text(ink(text), placed.at.x, placed.at.y, {
    size: TEXT_PT, color: NOTE_INK, align: 'center', tag: tagOf(role, text),
    ...(placed.turn === undefined ? {} : { rotate: placed.turn.angle, about: placed.turn.about }),
  });
  canvas.hold(placed.box);
}

/**
 * 記号の横に、ふつうのノードとして置く字 (光の矢のある記号の値)。記号の真ん中から `across` の向きへ `reach` 離れた点に、
 * その向きの反対側の縁 (8 方位) で掛ける。ノードの余白は内側 3.333 pt・外側は線の太さの半分。
 */
function putBeside(canvas: Canvas, text: FigureText, centre: Vec, across: Vec, reach: number, wire: number): void {
  const anchor = anchorFacing(-across.x, -across.y);
  const halfWidth = (text.em * TEXT_PT) / 2 + INNER_SEP;
  const halfHeight = (CAP_HEIGHT * TEXT_PT) / 2 + INNER_SEP;
  const outer = wire / 2;
  // 掛ける縁から、箱の真ん中までのずれ。
  const dx = anchor.includes('east') ? -(halfWidth + outer) : anchor.includes('west') ? halfWidth + outer : 0;
  const dy = anchor.includes('north') ? -(halfHeight + outer) : anchor.includes('south') ? halfHeight + outer : 0;
  const middle = { x: centre.x + across.x * reach + dx, y: centre.y + across.y * reach + dy };
  canvas.text(ink(text), middle.x, middle.y - (CAP_HEIGHT * TEXT_PT) / 2, { size: TEXT_PT, color: NOTE_INK, align: 'center', tag: tagOf('value', text) });
  canvas.hold({ left: middle.x - halfWidth, right: middle.x + halfWidth, bottom: middle.y - halfHeight, top: middle.y + halfHeight });
}

/** 黒丸を数えるときの、2 端子部品の端から出る線の最短 (pt)。向きを数える円 (`branchDots.ts` の `RING`) より長くする。 */
const MIN_LEAD = 3;

/** 描いた記号の、両端から記号までの線を返す (分岐の黒丸を数えるため)。 */
function drawTwoTerminal(canvas: Canvas, part: TwoTerminalPart, pitch: number, wire: number, standard: Standard): readonly PlacedLead[] {
  const symbol = bipoleOf(part, standard, wire);
  if (symbol === null) return [];
  const from = cm(toPoint(part.from, pitch));
  const to = cm(toPoint(part.to, pitch));
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  // 番地が同じなら記号は出ない (TeX の図と同じ)。
  if (length === 0) return [];

  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const across = { x: -along.y, y: along.x };
  const centre = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };

  // 両端は線の太さの半分だけ外枠を広げる (TeX の図の外枠がそうなっている。実測)。
  for (const end of [from, to]) canvas.hold({ left: end.x - wire / 2, right: end.x + wire / 2, bottom: end.y - wire / 2, top: end.y + wire / 2 });
  canvas.line([[from.x, from.y], at(centre, along, across, symbol.leadIn, 0)], wire);
  canvas.line([at(centre, along, across, symbol.leadOut, 0), [to.x, to.y]], wire);
  // 縦か横に置いた記号で、TeX の図から外枠を読んである物は、その外枠を数える (形の点からは数えない)。
  const { extent } = symbol;
  const square = Math.abs(along.x) < 1e-9 || Math.abs(along.y) < 1e-9;
  if (extent !== undefined && square) {
    symbol.draw(quiet(canvas), centre, along, across, wire);
    // 控えた外枠は y が下向き (下が正)。across は進む向きの左。
    const { top, bottom } = extent(wire);
    const [one, other] = [at(centre, along, across, symbol.leadIn - 2 * wire, -top), at(centre, along, across, symbol.leadOut + 2 * wire, -bottom)];
    canvas.hold({ left: Math.min(one[0], other[0]), right: Math.max(one[0], other[0]), bottom: Math.min(one[1], other[1]), top: Math.max(one[1], other[1]) });
  } else {
    symbol.draw(canvas, centre, along, across, wire);
    // 記号の箱は、体の高さに線の太さを、長さに線の太さの 2 倍を足した所まで外枠に数える (実測)。素の線には箱が無い。
    for (const a of symbol === SHORT ? [] : [symbol.leadIn - 2 * wire, symbol.leadOut + 2 * wire]) {
      for (const b of [symbol.north / 1.1 + wire, -(symbol.south / 1.1 + wire)]) {
        const [x, y] = at(centre, along, across, a, b);
        canvas.hold({ left: x, right: x, bottom: y, top: y });
      }
    }
  }

  const direction = ((Math.atan2(along.y, along.x) * 180) / Math.PI + 360) % 360;
  const type = partTypeOf(part);
  // 名札は進む向きの右 (`l_`)、値は左 (`a^`)。
  if (type?.nameless !== true && type?.mark !== undefined) {
    // 記号だけでは見分けの付かない種類は、名札の下に印をもう 1 行 (`l2_`)。
    const lines = [labelText(part.label ?? part.id, part.id), plainText(type.mark)] as const;
    const placed = placeStackedLabel(centre, direction, symbol.south, 'below', [lines[0].em * TEXT_PT, lines[1].em * TEXT_PT]);
    lines.forEach((line, index) => {
      const row = placed.rows[index] ?? placed.rows[0];
      canvas.text(ink(line), row.x, row.y, {
        size: TEXT_PT, color: NOTE_INK, align: 'center', tag: tagOf('name', line),
        ...(placed.turn === undefined ? {} : { rotate: placed.turn.angle, about: placed.turn.about }),
      });
    });
    canvas.hold(placed.box);
  } else if (type?.nameless !== true) {
    const text = labelText(part.label ?? part.id, part.id);
    putLabel(canvas, text, placeLabel(centre, direction, symbol.south, 'below', text.em * TEXT_PT), 'name');
  }
  if (part.value !== null && type?.lightArrows !== true) {
    const unit = unitOf(part.type, part.value);
    const text = valueText(part.value, unit.tex, unit.scaled);
    putLabel(canvas, text, placeLabel(centre, direction, symbol.north, 'above', text.em * TEXT_PT), 'value');
  }
  // 電流の矢は入り側の線の真ん中。素の線は記号が無いので線全体の真ん中。
  const [headX, headY] = at(centre, along, across, symbol.leadIn, 0);
  drawCurrent(canvas, part, from, type?.symbol === 'short' ? to : { x: headX, y: headY }, direction, wire);
  const [outX, outY] = at(centre, along, across, symbol.leadOut, 0);
  const ends = { from, to, bodyIn: { x: headX, y: headY }, bodyOut: { x: outX, y: outY } };
  // 印の付く種類 (NTC サーミスタ) の電圧は、同じ記号の種類の置き場で描く。
  const shaped = { ...part, type: SAME_SHAPE[part.type] ?? part.type };
  if (standard === 'american') drawVoltage(canvas, shaped, ends, across, direction, wire);
  else drawVoltageArc(canvas, shaped, standard, ends, { centre, along, across }, direction, wire);
  if (part.value !== null && type?.lightArrows === true) {
    // 光の矢のある記号の値は、矢の先より外に置く。部品の線の後の別のノードなので、字の順も後。
    const unit = unitOf(part.type, part.value);
    putBeside(canvas, valueText(part.value, unit.tex, unit.scaled), centre, across, (LIGHT_ARROW_REACH + LIGHT_VALUE_GAP) * PT_PER_CM, wire);
  }

  // 番地の間が記号より短いと、線は記号の中へ戻る向きに描かれる。黒丸を数える向きは、いつも相手の端の側。
  const reach = (along: number): number => Math.max(along, MIN_LEAD);
  const [inward, outward] = [reach(length / 2 + symbol.leadIn), reach(length / 2 - symbol.leadOut)];
  return [
    { cell: part.from, from, to: { x: from.x + along.x * inward, y: from.y + along.y * inward } },
    { cell: part.to, from: to, to: { x: to.x - along.x * outward, y: to.y - along.y * outward } },
  ];
}

/** `move` は、ほかの物に掛かった端子の名前をずらす量。 */
function drawOneTerminal(canvas: Canvas, part: OneTerminalPart, pitch: number, wire: number, move: Vec = { x: 0, y: 0 }): void {
  const { x, y } = cm(toPoint(part.at, pitch));

  if (part.type === 'port' || part.type === 'antenna') {
    // 白丸 (アンテナは線と逆三角) と、左上に添える名前 (`above left`)。
    if (part.type === 'port') canvas.circle(x, y, NODE_RADIUS, { fill: 'paper', stroke: wire, reach: NODE_RADIUS + wire / 2 });
    else drawAntenna(canvas, x, y, wire);
    const text = plainText(part.id);
    const width = text.em * TEXT_PT;
    const gap = wire / 2 + INNER_SEP;
    canvas.text(ink(text), x - gap - width / 2 + move.x, y + gap + move.y, { size: TEXT_PT, color: NOTE_INK, align: 'center', tag: tagOf('name', text) });
    canvas.hold({
      left: x - wire / 2 - 2 * INNER_SEP - width + move.x, right: x - wire / 2 + move.x,
      bottom: y + wire / 2 + move.y, top: y + wire / 2 + 2 * INNER_SEP + CAP_HEIGHT * TEXT_PT + move.y,
    });
    return;
  }

  if (part.type === 'ground') {
    // 縦の線と、だんだん短くなる 3 本の横棒。線が太いと棒がくっつくので、記号ごと広げる (groundScale)。
    // 回した記号は、端子の点を軸に時計回りに回す (反転は左右を入れ替える)。
    const scale = groundScale(wire);
    const stem = 0.3 * UNIT * scale;
    const turn = -part.turn.rotate * DEG;
    const flip = part.turn.mirror ? -1 : 1;
    const put = (dx: number, dy: number): readonly [number, number] =>
      [x + flip * dx * Math.cos(turn) - dy * Math.sin(turn), y + flip * dx * Math.sin(turn) + dy * Math.cos(turn)];
    canvas.line([put(0, 0), put(0, -stem)], wire);
    [0.15, 0.1, 0.0625].forEach((half, index) => {
      const barY = -stem - index * 0.05 * UNIT * scale;
      canvas.line([put(-half * UNIT * scale, barY), put(half * UNIT * scale, barY)], 2 * wire);
    });
    // 記号の箱は、棒の外側に線の太さぶん (上は半分) 広い (実測)。
    const reach = 0.15 * UNIT * scale + wire;
    for (const [dx, dy] of [[-reach, wire / 2], [reach, wire / 2], [-reach, -stem - 0.1 * UNIT * scale - wire], [reach, -stem - 0.1 * UNIT * scale - wire]] as const) {
      const [px, py] = put(dx, dy);
      canvas.hold({ left: px, right: px, bottom: py, top: py });
    }
    return;
  }

  drawRail(canvas, part, { x, y }, wire);
}

/** 升目の点と番号。広すぎる升目は描かない (そう言うのは layout.ts の `gridNotices`)。 */
function drawGrid(canvas: Canvas, used: readonly Address[], style: StyleSpec, pitch: number, wire: number): void {
  const { lastRow, lastCol, cells } = gridExtent(used, style.gridTo);
  if (cells > LIMITS.gridCells) return;

  const dot = Math.max(0.4, pitch * 0.55);
  const margin = pitch * 0.42 * PT_PER_CM;
  const size = style.gridLabelSize === null ? GRID_LABEL_PT : notePt(style.gridLabelSize);
  const color = style.gridLabelColor === null ? GRAY : noteColor(style.gridLabelColor) ?? NOTE_INK;
  const cap = CAP_HEIGHT * size;
  // ノードの余白は字の大きさによらず同じ (`.3333em` は図の地の字で測られる)。外側にさらに線の太さの半分。
  const sep = INNER_SEP;
  const outer = wire / 2;

  for (let col = 0; col <= lastCol; col += 1) {
    for (let row = 0; row <= lastRow; row += 1) {
      canvas.circle(col * pitch * PT_PER_CM, -row * pitch * PT_PER_CM, dot, { fill: 'ink', stroke: 0, color: GRAY, opacity: GRID_DOT_OPACITY });
    }
  }
  // 列の番号は点の上に真ん中で、行の番号は左に右寄せで。
  for (let col = 0; col <= lastCol; col += 1) {
    const text = plainText(String(col + 1));
    const x = col * pitch * PT_PER_CM;
    const half = (text.em * size) / 2 + sep;
    canvas.text(ink(text), x, margin - cap / 2, { size, color, align: 'center' });
    canvas.hold({ left: x - half, right: x + half, bottom: margin - cap / 2 - sep, top: margin + cap / 2 + sep });
  }
  for (let row = 0; row <= lastRow; row += 1) {
    const text = plainText(String(row + 1));
    const y = -row * pitch * PT_PER_CM;
    const width = text.em * size;
    canvas.text(ink(text), -margin - outer - sep - width / 2, y - cap / 2, { size, color, align: 'center' });
    canvas.hold({ left: -margin - outer - 2 * sep - width, right: -margin - outer, bottom: y - cap / 2 - sep, top: y + cap / 2 + sep });
  }
}

/** cm の箱を pt にして外枠に数える。 */
const holdCm = (canvas: Canvas, left: number, right: number, bottom: number, top: number): void => {
  canvas.hold({ left: left * PT_PER_CM, right: right * PT_PER_CM, bottom: bottom * PT_PER_CM, top: top * PT_PER_CM });
};

/** TeX が字の代わりに置いていた目印 (`X` 1 文字) の箱。左端が x、高さの真ん中が y。 */
const holdMark = (canvas: Canvas, x: number, y: number, size: number): void => {
  canvas.hold({ left: x, right: x + CAP_WIDTH * size, bottom: y - (CAP_HEIGHT * size) / 2, top: y + (CAP_HEIGHT * size) / 2 });
};

/** 字の注釈。番地が字の端 (寄せで決まる) で、高さは字の真ん中。場所の取り方は circuitikz の写し。 */
function drawTextNote(canvas: Canvas, note: TextNote, pitch: number, wire: number): void {
  const point = toPoint(note.at, pitch);
  const size = notePt(note.size);
  const { x, y } = cm(point);
  // 番地は、ノードの外側の余白 (線の太さの半分) だけ字の端より外にある。
  canvas.text(escapeHtml(note.text), x + wire / 2, y - (CAP_HEIGHT * size) / 2, {
    size, color: noteColor(note.color) ?? NOTE_INK, align: note.align, bold: note.bold, rotate: note.rotate,
  });

  // 目印の `X` の箱も外枠に数える (1 文字の注釈では、見積もった字の幅より `X` の方が広い。教科書の図で 2 pt ずれて見つけた)。
  holdMark(canvas, x + wire / 2, y, size);
  const half = noteLine(note.size);
  const width = noteWidth(note.text, note.size);
  if (note.rotate === 90 || note.rotate === 270) {
    const along = note.rotate === 270 ? noteSpan(point.y, width, note.align) : noteSpan(-point.y, width, note.align);
    const from = note.rotate === 270 ? along.from : -along.to;
    const to = note.rotate === 270 ? along.to : -along.from;
    holdCm(canvas, point.x - half, point.x + half, Math.min(from, to), Math.max(from, to));
    return;
  }
  const span = noteSpan(point.x, width, note.align);
  holdCm(canvas, span.from, span.to, point.y - half, point.y + half);
}

/** 元のフェンスの書き出し。1 行ずつ、字の行送りで下へ並べる。 */
function drawSourceNote(canvas: Canvas, note: SourceNote, pitch: number, lines: readonly string[], wire: number): void {
  const point = toPoint(note.at, pitch);
  const size = notePt(note.size);
  const step = noteSourceLine(note.size, note.leading);
  lines.forEach((text, index) => {
    const { x, y } = cm({ x: point.x, y: point.y - step * index });
    canvas.text(escapeHtml(text), x + wire / 2, y - (CAP_HEIGHT * size) / 2, {
      size, color: noteColor(note.color) ?? NOTE_INK, align: note.align, bold: note.bold, mono: true,
    });
    holdMark(canvas, x + wire / 2, y, size);
  });

  const margin = noteLine(note.size);
  const width = Math.max(0, ...lines.map((text) => noteMonoWidth(text, note.size)));
  const span = noteSpan(point.x, width, note.align);
  holdCm(canvas, span.from, span.to, point.y - step * (lines.length - 1) - margin, point.y + margin);
}

/** 指し棒の矢じりの縁取りの太さの頭打ち (pt)。TeX の図では、図の線の太さが 1.44 pt を越えても矢じりの縁取りは 1.44 pt のまま。 */
const TIP_LINE_MAX = 1.44;

/**
 * 指し棒の矢じり (`Stealth[length=3mm, width=3mm]`) の形 (指し先からの距離・軸からの幅、pt)。TikZ は塗った多角形を太さ `line` で縁取り、
 * 縁取りごと長さ 3 mm・幅 3 mm に収まるよう点を寄せるので、点は `line` に比例して動く。`line` が 0 で長さ 3 mm (8.536)・幅の半分 1.5 mm (4.268)・
 * くぼみ 3 mm × (1 − 0.325) (5.762、`inset` の既定)。係数は線の太さ 0.2〜1.4 pt の TeX の図から測った。
 */
export function tipOf(wire: number): { readonly start: number; readonly back: number; readonly notch: number; readonly half: number; readonly cut: number; readonly line: number } {
  const line = Math.min(wire, TIP_LINE_MAX);
  return {
    start: 1.11833 * line,
    back: 8.53633 - 1.37167 * line,
    notch: 5.76233 - 0.59667 * line,
    half: 4.26817 - 1.22583 * line,
    cut: 5.76217 - 0.34583 * line,
    line,
  };
}

/** 形の注釈 (丸・枠・指し棒・線)。置き方は circuitikz の写し。 */
function drawShapeNote(
  canvas: Canvas, note: CircleNote | BoxNote | ArrowNote | LineNote, circuit: Circuit,
  byId: ReadonlyMap<string, PartSpec>, pitch: number, wire: number,
): void {
  const color = noteColor(note.color) ?? NOTE_INK;
  const centreOf = (anchor: NoteAnchor): Vec => cm(toPoint(noteAnchorCell(anchor), pitch));

  if (note.kind === 'circle') {
    const anchor = resolveNoteTarget(note.target, byId, circuit.points);
    if (anchor === null) return;
    const { x, y } = centreOf(anchor);
    canvas.circle(x, y, NOTE_RADIUS * PT_PER_CM, { fill: 'none', stroke: wire, color });
    return;
  }

  if (note.kind === 'box') {
    // 角の番地の外側に余白を取って囲む。角は丸め、実線と書かなければ破線。
    const from = cm(toPoint(note.from, pitch));
    const to = cm(toPoint(note.to, pitch));
    const pad = BOX_PAD * PT_PER_CM;
    const [left, right] = [Math.min(from.x, to.x) - pad, Math.max(from.x, to.x) + pad];
    const [bottom, top] = [Math.min(from.y, to.y) - pad, Math.max(from.y, to.y) + pad];
    const r = BOX_CORNER;
    const d = `M${num(left)} ${num(-bottom - r)}V${num(-top + r)}a${r} ${r} 0 0 1 ${r} ${-r}H${num(right - r)}a${r} ${r} 0 0 1 ${r} ${r}`
      + `V${num(-bottom - r)}a${r} ${r} 0 0 1 ${-r} ${r}H${num(left + r)}a${r} ${r} 0 0 1 ${-r} ${-r}Z`;
    canvas.shape(d, { width: wire, fill: 'none', color, dash: !note.solid }, [[left, bottom], [right, top]]);
    return;
  }

  const from = resolveNoteTarget(note.from, byId, circuit.points);
  const to = resolveNoteTarget(note.to, byId, circuit.points);
  if (from === null || to === null) return;
  const [start, end] = trimSegment(
    toPoint(noteAnchorCell(from), pitch), toPoint(noteAnchorCell(to), pitch), arrowGap(from), arrowGap(to),
  ).map(cm) as [Vec, Vec];
  if (note.kind === 'line') {
    canvas.line([[start.x, start.y], [end.x, end.y]], wire, { color });
    return;
  }

  // 指し棒。線は矢じりの手前で止め、矢じりは先が指し先に届くように置く。
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const along = { x: (end.x - start.x) / length, y: (end.y - start.y) / length };
  const across = { x: -along.y, y: along.x };
  const back = (distance: number, side = 0): readonly [number, number] =>
    [end.x - along.x * distance + across.x * side, end.y - along.y * distance + across.y * side];
  const shape = tipOf(wire);
  canvas.line([[start.x, start.y], back(shape.cut)], wire, { color });
  const tip = [back(shape.start), back(shape.back, shape.half), back(shape.notch), back(shape.back, -shape.half)];
  canvas.shape(
    `${tip.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${num(x)} ${num(-y)}`).join('')}Z`,
    { width: shape.line, fill: 'ink', color }, [...tip, [end.x, end.y]],
  );
}

const TITLE_SIZE: NoteSize = 'large';
const TITLE_INSET = 2;
const TITLE_LIFT = 4;
const STAMP_SIZE: NoteSize = DEFAULT_NOTE_SIZE;
const STAMP_INSET = 2;

/** 題。図の左上の外に、太字で載せる。図がどこまで広がったかを見てから置くので、注釈より後。 */
function drawTitle(canvas: Canvas, title: string, wire: number): void {
  const box = canvas.bounds();
  if (box === null) return;
  const size = notePt(TITLE_SIZE);
  const bottom = box.top + TITLE_LIFT;
  canvas.text(escapeHtml(title), box.left + wire / 2 + TITLE_INSET, bottom + wire / 2 + TITLE_INSET, { size, color: NOTE_INK, bold: true });
  canvas.hold({
    left: box.left, right: box.left + noteBoldWidth(title, TITLE_SIZE) * PT_PER_CM,
    bottom, top: bottom + noteLine(TITLE_SIZE) * PT_PER_CM,
  });
}

/** 刻印 (処理系の版)。題まで含めた図の右下の外に、右寄せで置く。 */
function drawStamp(canvas: Canvas, wire: number): void {
  const box = canvas.bounds();
  if (box === null) return;
  const size = notePt(STAMP_SIZE);
  const line = noteLine(STAMP_SIZE) * PT_PER_CM;
  const top = box.bottom - line;
  canvas.text(
    escapeHtml(STAMP_TEXT),
    box.right - wire / 2 - STAMP_INSET - CAP_WIDTH * size, top - wire / 2 - STAMP_INSET - CAP_HEIGHT * size,
    { size, color: GRAY, align: 'right' },
  );
  canvas.hold({ left: box.right - noteWidth(STAMP_TEXT, STAMP_SIZE) * PT_PER_CM, right: box.right, bottom: top - line, top });
}

export type DrawOptions = {
  readonly style?: StyleSpec;
  /** フェンスの中身そのもの。`- source` の注釈が図に書き出す。 */
  readonly source?: string;
};

/**
 * 検証済みの図を SVG にする。自前で描けない図は null (呼ぶ側は TeX に描かせる)。
 * 描く順は TeX の図と同じ: 升目 → 部品 → 配線 → 分岐の黒丸 → 注釈 → 題 → 刻印。
 */
/**
 * 部品のアンカー (ピンの名前、または胴の縁の `east` `north` `west` `south`) の位置 (pt、上が +y)。
 * 線の端を決めるのと同じ数え方で、fence-check の幾何 (model/scene.ts) もこれを使う。
 */
export function partAnchorPoint(part: PartSpec, anchor: string, pitch: number, standard: Standard, wire: number): Vec | null {
  if (part.kind === 'two-terminal') return bipolePinPoint(part, anchor, pitch, standard, wire);
  return part.kind === 'multi-terminal' ? pinPoint(part, anchor, pitch, standard) : null;
}

export const drawCircuit = (circuit: Circuit, options: DrawOptions = {}): string | null => paint(circuit, options)?.svg() ?? null;

/**
 * 描いた図の、部品の名札と値の帯 (fence-check が名札の衝突を見る。model/scene.ts)。自前で描けない図は null。
 * **描くのと同じ道を通す** — 置き場を別に数え直すと、描画を直しても検査が古いまま残る。
 */
export const captionsOfCircuit = (circuit: Circuit, options: DrawOptions = {}): readonly Caption[] | null => paint(circuit, options)?.captions() ?? null;

/** 描いてみて、KiCad の記号の名札と値、端子の名前がほかの物に掛かっていれば、その字だけを逃がして描き直す。 */
function paint(circuit: Circuit, options: DrawOptions): Canvas | null {
  const trace = newTrace();
  const first = paintOnce(circuit, options, NO_MOVES, trace);
  if (first === null) return null;
  const pitch = options.style?.pitch ?? DEFAULT_PITCH;
  const movable = circuit.parts.flatMap((part, index): Movable[] => {
    const body = part.kind === 'multi-terminal' ? kicadBody(part, pitch) : part.type === 'port' && part.kind === 'one-terminal' ? portBody(part, pitch) : null;
    return body === null ? [] : [{ part: index, body }];
  });
  const moves = captionMoves(first.captions(), movable, trace);
  return moves.size === 0 ? first : paintOnce(circuit, options, moves, newTrace());
}

const NO_MOVES: CaptionMoves = new Map();

/** 端子の白丸の箱。 */
function portBody(part: OneTerminalPart, pitch: number): Box {
  const { x, y } = cm(toPoint(part.at, pitch));
  return { left: x - NODE_RADIUS, right: x + NODE_RADIUS, bottom: y - NODE_RADIUS, top: y + NODE_RADIUS };
}

/** 1 度描く。描いた物の箱 (名札と値、題と刻印のほか) と、名札の持ち主を `trace` に足す。 */
function paintOnce(circuit: Circuit, options: DrawOptions, moves: CaptionMoves, trace: Trace): Canvas | null {
  const style = options.style ?? EMPTY_STYLE;
  if (!isDrawable(circuit, style)) return null;

  const pitch = style.pitch ?? DEFAULT_PITCH;
  const wire = style.wireWidth ?? DEFAULT_WIRE_WIDTH;
  const plain = createCanvas();
  const canvas = recording(plain, trace);
  const cells = cellsOf(circuit);

  if (style.grid === true) drawGrid(plain, cells, style, pitch, wire);

  const standard = style.standard ?? DEFAULT_STANDARD;
  const byId = new Map(circuit.parts.map((part) => [part.id, part]));
  const leads: PlacedLead[] = [];
  for (const [index, part] of circuit.parts.entries()) {
    canvas.owner(part.id);
    if (part.kind === 'two-terminal') leads.push(...drawTwoTerminal(canvas, part, pitch, wire, standard));
    else if (part.kind === 'one-terminal') drawOneTerminal(canvas, part, pitch, wire, moves.get(index)?.name);
    else drawMultipole(canvas, part, pitch, wire, standard, moves.get(index));
    while (trace.owners.length < canvas.captions().length) trace.owners.push(index);
  }
  canvas.owner(null);

  // 線の端。番地か、部品のピン (アンカー)。
  const endOf = (end: Endpoint): Vec | null => {
    if (end.kind === 'cell') return cm(toPoint(end.address, pitch));
    const part = byId.get(end.part);
    return part === undefined ? null : partAnchorPoint(part, end.pin, pitch, standard, wire);
  };
  const portArrows = portArrowsOf(circuit);
  const placed: PlacedWire[] = [];
  for (const line of circuit.wires) {
    const from = endOf(line.from);
    const to = endOf(line.to);
    if (from === null || to === null) continue;
    // `-|` は横へ出てから縦、`|-` は縦へ出てから横。
    const corner: readonly (readonly [number, number])[] = line.operator === '-|'
      ? [[to.x, from.y]] : line.operator === '|-' ? [[from.x, to.y]] : [];
    const points: readonly (readonly [number, number])[] = [[from.x, from.y], ...corner, [to.x, to.y]];
    canvas.line(points, wire);
    placed.push({ wire: line, points });
    // 端子の向きの矢は、その線の上 (TeX の道は線の postaction で描く)。
    drawPortArrows(canvas, points, portArrows.get(line) ?? [], wire);
  }

  const spotOf = (address: Address): Vec => cm(toPoint(address, pitch));
  for (const { x, y } of branchDotsOf(circuit, placed, leads, spotOf)) {
    canvas.circle(x, y, NODE_RADIUS, { fill: 'ink', stroke: wire, reach: NODE_RADIUS + wire / 2 });
  }

  const listing = listingOf(options.source ?? '');
  for (const note of circuit.notes) {
    if (note.kind === 'box' || note.kind === 'circle') drawShapeNote(plain, note, circuit, byId, pitch, wire); // 囲みの中は空いている
    else if (note.kind === 'text') drawTextNote(canvas, note, pitch, wire);
    else if (note.kind === 'source') drawSourceNote(canvas, note, pitch, listing, wire);
    else drawShapeNote(canvas, note, circuit, byId, pitch, wire);
  }

  if (circuit.title !== null) drawTitle(plain, circuit.title, wire);
  if (style.stamp !== false) drawStamp(plain, wire);

  return plain;
}
