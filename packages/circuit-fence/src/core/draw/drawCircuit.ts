import { LIMITS } from '../limits.ts';
import { DEFAULT_PITCH, toPoint } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import type { Circuit } from '../model/circuit.ts';
import {
  DEFAULT_NOTE_SIZE, NOTE_INK, noteBoldWidth, noteColor, noteLine, noteMonoWidth, notePt, noteSourceLine, noteSpan,
  noteWidth,
} from '../notes.ts';
import type { NoteSize } from '../notes.ts';
import { isTurned, partTypeOf } from '../parts.ts';
import { EMPTY_STYLE } from '../parser/style.ts';
import { escapeHtml } from '../render/html.ts';
import { listingOf } from '../tex/drawNotes.ts';
import { labelText, plainText, supplyText, valueText } from '../tex/figureText.ts';
import type { FigureText } from '../tex/figureText.ts';
import {
  BIPOLE_LENGTH, DEFAULT_WIRE_WIDTH, GRID_DOT_OPACITY, JUNCTION_ENDS, cellsOf, groundScale,
} from '../tex/generate.ts';
import { unitOf } from '../tex/partText.ts';
import type { OneTerminalPart, SourceNote, StyleSpec, TextNote, TwoTerminalPart } from '../types.ts';
import { STAMP_TEXT } from '../version.ts';
import { createCanvas } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import { placeLabel } from './labelPlace.ts';
import type { PlacedLabel } from './labelPlace.ts';

/**
 * 回路図を、TeX を使わずに SVG で描く (52 の docs/185 の区切り 2a)。
 *
 * **正は TeX (circuitikz) の図。** 寸法・字の置き場・外枠・描く順は、TeX に描かせた図を測って写してある。
 * 同じフェンスをどちらで描いても同じ図になることを `scripts/draw-diff.mjs` で突き合わせる。
 *
 * 描けるのは `drawableOf` が通した図だけ。1 つでも描けない物があれば null を返し、呼ぶ側は TeX に描かせる。
 * 出す SVG は TeX のエンジンが出す素の SVG と同じ約束 (線は `#000`、升目は `gray`) なので、
 * 仕上げ (`render/finish.ts` の色の塗り替えと大きさ) をそのまま通せる。
 *
 * 座標は pt で、y は上向き (TeX と同じ)。裏返すのは canvas。
 */

/** 1 cm の pt (TeX の pt)。 */
const PT_PER_CM = 72.27 / 2.54;
/** 2 端子の記号の長さ (pt)。記号の寸法はどれもこの長さとの比で決まる。 */
const UNIT = BIPOLE_LENGTH * PT_PER_CM;
/** 字の大きさ (pt)。部品まわりの字と、升目の番号。 */
const TEXT_PT = 10;
const GRID_LABEL_PT = 7;
/** `X` の高さと幅 (字の大きさ 1 に対する比)。TeX は目印の `X` の箱で字の置き場を決めていた。 */
const CAP_HEIGHT = 0.6833;
const CAP_WIDTH = 0.734;
/** 節点 (`circ`) と端子 (`ocirc`) の丸の半径。 */
const NODE_RADIUS = 0.04 * UNIT;
/** TikZ のノードの既定の余白 (`.3333em`)。 */
const INNER_SEP = TEXT_PT / 3;
/** 升目の色。描き上がったあとグリッドの色に塗り替わる。 */
const GRAY = 'gray';

/** 自前で描ける 2 端子の記号。体の半分の長さ・字を掛ける縁までの距離・描き方。 */
type Bipole = {
  readonly half: number;
  readonly reach: number;
  readonly draw: (canvas: Canvas, centre: Vec, along: Vec, across: Vec, wire: number) => void;
};
type Vec = { readonly x: number; readonly y: number };

const at = (centre: Vec, along: Vec, across: Vec, a: number, b: number): readonly [number, number] =>
  [centre.x + along.x * a + across.x * b, centre.y + along.y * a + across.y * b];

/**
 * 抵抗 (ジグザグ)。山は 6 つで、振れは記号の長さの 0.15 倍。
 * circuitikz 1.0 は線の太さの半分だけ体を長く取り、ジグザグ全体を進む向きへ同じだけずらして描く (実測)。
 */
const RESISTOR: Bipole = {
  half: 0.4 * UNIT,
  reach: 1.1 * 0.15 * UNIT,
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
  half: 0.1 * UNIT,
  reach: 1.1 * 0.3 * UNIT,
  draw: (canvas, centre, along, across, wire) => {
    for (const side of [-1, 1]) {
      canvas.line(
        [at(centre, along, across, side * 0.1 * UNIT, -0.3 * UNIT), at(centre, along, across, side * 0.1 * UNIT, 0.3 * UNIT)],
        2 * wire,
      );
    }
  },
};

const BIPOLES: Readonly<Record<string, Bipole>> = { resistor: RESISTOR, capacitor: CAPACITOR };

/** 自前で描ける 1 端子の記号。 */
const MONOPOLES: ReadonlySet<string> = new Set(['port', 'ground', 'vcc']);

/**
 * この図を自前で描けるか。**描けない物が 1 つでもあれば描かない** — 一部だけ自前にすると、
 * 同じ図の中で記号の形が混ざる。描けない理由は返さない (呼ぶ側は黙って TeX に描かせる)。
 */
export function isDrawable(circuit: Circuit, style: StyleSpec): boolean {
  if ((style.standard ?? 'american') !== 'american') return false;
  // 字の注釈と書き出しだけ。丸・枠・指し棒は次の区切りで足す。
  if (circuit.notes.some((note) => note.kind !== 'text' && note.kind !== 'source')) return false;
  if (circuit.wires.some((wire) => wire.from.kind !== 'cell' || wire.to.kind !== 'cell')) return false;

  return circuit.parts.every((part) => {
    if (part.kind === 'two-terminal') {
      return Object.hasOwn(BIPOLES, part.type) && part.current === null && part.voltage === null;
    }
    if (part.kind === 'one-terminal') {
      return MONOPOLES.has(part.type) && !isTurned(part.turn) && part.direction === undefined;
    }
    return false;
  });
}

const cm = (point: Vec): Vec => ({ x: point.x * PT_PER_CM, y: point.y * PT_PER_CM });

const ink = (text: FigureText): string => text.markup;

function putLabel(canvas: Canvas, text: FigureText, placed: PlacedLabel): void {
  canvas.text(ink(text), placed.at.x, placed.at.y, {
    size: TEXT_PT, color: NOTE_INK, align: 'center',
    ...(placed.turn === undefined ? {} : { rotate: placed.turn.angle, about: placed.turn.about }),
  });
  canvas.hold(placed.box);
}

function drawTwoTerminal(canvas: Canvas, part: TwoTerminalPart, pitch: number, wire: number): void {
  const symbol = BIPOLES[part.type];
  if (symbol === undefined) return;
  const from = cm(toPoint(part.from, pitch));
  const to = cm(toPoint(part.to, pitch));
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  // 番地が同じなら記号は出ない (TeX の図と同じ)。
  if (length === 0) return;

  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const across = { x: -along.y, y: along.x };
  const centre = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };

  // 両端は線の太さの半分だけ外枠を広げる (TeX の図の外枠がそうなっている。実測)。
  for (const end of [from, to]) canvas.hold({ left: end.x - wire / 2, right: end.x + wire / 2, bottom: end.y - wire / 2, top: end.y + wire / 2 });
  canvas.line([[from.x, from.y], at(centre, along, across, -symbol.half, 0)], wire);
  canvas.line([at(centre, along, across, symbol.half, 0), [to.x, to.y]], wire);
  symbol.draw(canvas, centre, along, across, wire);
  // 記号の箱は、体の高さに線の太さを、長さに線の太さの 2 倍を足した所まで外枠に数える (実測)。
  for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    const [x, y] = at(centre, along, across, a * (symbol.half + 2 * wire), b * (symbol.reach / 1.1 + wire));
    canvas.hold({ left: x, right: x, bottom: y, top: y });
  }

  const direction = ((Math.atan2(along.y, along.x) * 180) / Math.PI + 360) % 360;
  const type = partTypeOf(part);
  // 名札は進む向きの右 (`l_`)、値は左 (`a^`)。
  if (type?.nameless !== true) {
    const text = labelText(part.label ?? part.id, part.id);
    putLabel(canvas, text, placeLabel(centre, direction, symbol.reach, 'below', text.em * TEXT_PT));
  }
  if (part.value !== null) {
    const unit = unitOf(part.type, part.value);
    const text = valueText(part.value, unit.tex, unit.scaled);
    putLabel(canvas, text, placeLabel(centre, direction, symbol.reach, 'above', text.em * TEXT_PT));
  }
}

function drawOneTerminal(canvas: Canvas, part: OneTerminalPart, pitch: number, wire: number): void {
  const { x, y } = cm(toPoint(part.at, pitch));

  if (part.type === 'port') {
    // 白丸と、左上に添える名前 (`above left`)。
    canvas.circle(x, y, NODE_RADIUS, { fill: 'paper', stroke: wire, reach: NODE_RADIUS + wire / 2 });
    const text = plainText(part.id);
    const width = text.em * TEXT_PT;
    const gap = wire / 2 + INNER_SEP;
    canvas.text(ink(text), x - gap - width / 2, y + gap, { size: TEXT_PT, color: NOTE_INK, align: 'center' });
    canvas.hold({
      left: x - wire / 2 - 2 * INNER_SEP - width, right: x - wire / 2,
      bottom: y + wire / 2, top: y + wire / 2 + 2 * INNER_SEP + CAP_HEIGHT * TEXT_PT,
    });
    return;
  }

  if (part.type === 'ground') {
    // 縦の線と、だんだん短くなる 3 本の横棒。線が太いと棒がくっつくので、記号ごと広げる (groundScale)。
    const scale = groundScale(wire);
    const stem = 0.3 * UNIT * scale;
    canvas.line([[x, y], [x, y - stem]], wire);
    [0.15, 0.1, 0.0625].forEach((half, index) => {
      const barY = y - stem - index * 0.05 * UNIT * scale;
      canvas.line([[x - half * UNIT * scale, barY], [x + half * UNIT * scale, barY]], 2 * wire);
    });
    // 記号の箱は、棒の外側に線の太さぶん (上は半分) 広い (実測)。
    canvas.hold({
      left: x - 0.15 * UNIT * scale - wire, right: x + 0.15 * UNIT * scale + wire,
      bottom: y - stem - 0.1 * UNIT * scale - wire, top: y + wire / 2,
    });
    return;
  }

  // 電源レール。上向きの矢と、その上の字 (書いた電圧か ID)。
  const stem = 0.3 * UNIT;
  canvas.line([[x - 0.1 * UNIT, y + 0.16 * UNIT], [x, y + stem], [x + 0.1 * UNIT, y + 0.16 * UNIT]], 2 * wire);
  canvas.line([[x, y], [x, y + stem]], wire);
  const text = part.supply === undefined ? plainText(part.id) : supplyText(part.supply);
  const baseline = y + stem + CAP_HEIGHT * TEXT_PT;
  canvas.text(ink(text), x, baseline, { size: TEXT_PT, color: NOTE_INK, align: 'center' });
  // 字の箱は字の幅だけ (余白なし)。上は字の高さの 1.5 倍まで (実測)。
  const half = (text.em * TEXT_PT) / 2;
  canvas.hold({ left: x - half, right: x + half, bottom: y, top: baseline + 1.5 * CAP_HEIGHT * TEXT_PT });
}

/** 升目の点と番号。決まりは tex/generate.ts の `drawGrid` と同じ (広すぎる升目は描かない)。 */
function drawGrid(canvas: Canvas, used: readonly Address[], style: StyleSpec, pitch: number, wire: number): void {
  const corner = style.gridTo;
  const lastRow = Math.ceil(Math.max(0, ...used.map((cell) => cell.row), corner?.row ?? 0));
  const lastCol = Math.ceil(Math.max(0, ...used.map((cell) => cell.col), corner?.col ?? 0));
  if ((lastRow + 1) * (lastCol + 1) > LIMITS.gridCells) return;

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

/** 字の注釈。番地が字の端 (寄せで決まる) で、高さは字の真ん中。場所の取り方は tex/drawNotes.ts と同じ。 */
function drawTextNote(canvas: Canvas, note: TextNote, pitch: number, wire: number): void {
  const point = toPoint(note.at, pitch);
  const size = notePt(note.size);
  const { x, y } = cm(point);
  // 番地は、ノードの外側の余白 (線の太さの半分) だけ字の端より外にある。
  canvas.text(escapeHtml(note.text), x + wire / 2, y - (CAP_HEIGHT * size) / 2, {
    size, color: noteColor(note.color) ?? NOTE_INK, align: note.align, bold: note.bold, rotate: note.rotate,
  });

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
  });

  const margin = noteLine(note.size);
  const width = Math.max(0, ...lines.map((text) => noteMonoWidth(text, note.size)));
  const span = noteSpan(point.x, width, note.align);
  holdCm(canvas, span.from, span.to, point.y - step * (lines.length - 1) - margin, point.y + margin);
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
export function drawCircuit(circuit: Circuit, options: DrawOptions = {}): string | null {
  const style = options.style ?? EMPTY_STYLE;
  if (!isDrawable(circuit, style)) return null;

  const pitch = style.pitch ?? DEFAULT_PITCH;
  const wire = style.wireWidth ?? DEFAULT_WIRE_WIDTH;
  const canvas = createCanvas();
  const cells = cellsOf(circuit);

  if (style.grid === true) drawGrid(canvas, [...cells.values()].map((cell) => cell.address), style, pitch, wire);

  for (const part of circuit.parts) {
    if (part.kind === 'two-terminal') drawTwoTerminal(canvas, part, pitch, wire);
    else if (part.kind === 'one-terminal') drawOneTerminal(canvas, part, pitch, wire);
  }

  for (const line of circuit.wires) {
    if (line.from.kind !== 'cell' || line.to.kind !== 'cell') continue;
    const from = cm(toPoint(line.from.address, pitch));
    const to = cm(toPoint(line.to.address, pitch));
    // `-|` は横へ出てから縦、`|-` は縦へ出てから横。
    const corner: readonly (readonly [number, number])[] = line.operator === '-|'
      ? [[to.x, from.y]] : line.operator === '|-' ? [[from.x, to.y]] : [];
    canvas.line([[from.x, from.y], ...corner, [to.x, to.y]], wire);
  }

  for (const cell of cells.values()) {
    if (cell.ends < JUNCTION_ENDS) continue;
    const { x, y } = cm(toPoint(cell.address, pitch));
    canvas.circle(x, y, NODE_RADIUS, { fill: 'ink', stroke: wire, reach: NODE_RADIUS + wire / 2 });
  }

  const listing = listingOf(options.source ?? '');
  for (const note of circuit.notes) {
    if (note.kind === 'text') drawTextNote(canvas, note, pitch, wire);
    else if (note.kind === 'source') drawSourceNote(canvas, note, pitch, listing, wire);
  }

  if (circuit.title !== null) drawTitle(canvas, circuit.title, wire);
  if (style.stamp !== false) drawStamp(canvas, wire);

  return canvas.svg();
}
