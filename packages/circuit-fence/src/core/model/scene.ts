import { sceneWireNames, withCards } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import type { Scene, SceneBody, SceneCaption, ScenePoint, SceneTerminal, SceneWire } from 'fence-kit';
import { DEFAULT_STANDARD, captionsOfCircuit, partAnchorPoint } from '../draw/drawCircuit.ts';
import { DEFAULT_WIRE_WIDTH } from '../draw/layout.ts';
import { parseFence } from '../parser/parseFence.ts';
import { hiddenKicadAnchors } from '../kicadPart.ts';
import { normalizeNewlines } from '../newlines.ts';
import type { PinSide } from '../parts.ts';
import { cellOf, nameOfEndpoint } from '../types.ts';
import type { Endpoint, PartSpec, StyleSpec } from '../types.ts';
import { DEFAULT_PITCH, cornerOf } from './address.ts';
import type { Address } from './address.ts';
import { buildCircuit } from './circuit.ts';
import type { Circuit } from './circuit.ts';
import { netLookupOf, wireNetsOf } from './nets.ts';
import { pinPlacesOnGrid } from './pinCells.ts';

/**
 * 図の幾何 (fence-check が見る形。52 の docs/148)。
 *
 * 番地の升目を 96 dpi の px に直し、2 端子の記号は記号の長さ (1.2 cm) から見積もる
 * (`approximate: true`)。線の交差と 4 方向の交点は升目の上で正確に出る。
 *
 * ピンの位置と多端子部品の胴 (四辺の縁) は、描き手が線の端を決めるのと同じ数え方
 * (`draw/drawCircuit.ts` の `partAnchorPoint`) で出す。
 *
 * **名札 (部品の名前と値の字) は、描き手が字を置いた所をそのまま帯にする** (`captionsOfCircuit`。docs/148 の段 C)。
 * 置き場は図と同じ。字の幅は字送りの表からの見積もりで、読み手の字体で少し変わる。
 * 描き手が描けない図では出さない。
 */

/** 1 cm を 96 dpi の px に。 */
const PX_PER_CM = 96 / 2.54;

/** 描き手の pt を 96 dpi の px に (1 in = 72.27 pt)。 */
const PX_PER_PT = 96 / 72.27;

/** 2 端子の記号の長さと太さ (cm)。`bipoles/length` 1.2 cm に抵抗の割合 (0.8・0.3) を掛けた見積もり。 */
const BODY_LENGTH = 0.96;
const BODY_THICKNESS = 0.36;

/** 記号を描かない 2 端子 (ただの線)。 */
const LINE_ONLY = new Set(['short']);

/**
 * 多端子部品の胴の縁のアンカー。**四辺の 4 つはどの記号にもある**。
 * 回した部品では向きが入れ替わるので、4 点の端から箱を組む。
 */
const BODY_ANGLES = ['east', 'north', 'west', 'south'] as const;


type Read = {
  readonly circuit: Circuit;
  readonly pitch: number;
  readonly style: StyleSpec;
  readonly source: string;
  /** 部品のアンカーの位置 (px、下が +y)。描き手の数え方。分からなければ null。 */
  readonly anchorAt: (part: PartSpec, anchor: string) => ScenePoint | null;
};

function circuitOf(input: string): Read | null {
  const { doc } = parseFence(normalizeNewlines(input));
  if (doc.parts.length === 0) return null;
  const { circuit } = buildCircuit(doc);
  const pitch = doc.style.pitch ?? DEFAULT_PITCH;
  const standard = doc.style.standard ?? DEFAULT_STANDARD;
  const wire = doc.style.wireWidth ?? DEFAULT_WIRE_WIDTH;
  const anchorAt = (part: PartSpec, anchor: string): ScenePoint | null => {
    const point = partAnchorPoint(part, anchor, pitch, standard, wire);
    return point === null ? null : { x: point.x * PX_PER_PT, y: -point.y * PX_PER_PT };
  };
  return { circuit, pitch, style: doc.style, source: doc.source, anchorAt };
}

/** 描き手の控えた名札と値の帯 (pt。SVG の向き) を、図の px に直す。描き手が描けない図は空。 */
function captionsOf({ circuit, style, source }: Read): readonly SceneCaption[] {
  return (captionsOfCircuit(circuit, { style, source }) ?? []).map(({ owner, role, cx, cy, width, height, angle }) => ({
    owner,
    role,
    rect: { cx: cx * PX_PER_PT, cy: cy * PX_PER_PT, width: width * PX_PER_PT, height: height * PX_PER_PT, angle },
  }));
}

export function scenesOfCircuit(input: string, cards?: CardTable): readonly Scene[] {
  return withCards(cards, () => scenesOf(input));
}

function scenesOf(input: string): readonly Scene[] {
  const read = circuitOf(input);
  if (read === null) return [];
  const { circuit, pitch, anchorAt } = read;
  const byId = new Map(circuit.parts.map((part) => [part.id, part]));
  const at = (address: Address): ScenePoint => ({
    x: address.col * pitch * PX_PER_CM,
    y: address.row * pitch * PX_PER_CM,
  });

  const parts: SceneBody[] = [];
  const leads: SceneWire[] = [];
  for (const part of circuit.parts) {
    if (part.kind !== 'two-terminal') continue;
    const from = at(part.from);
    const to = at(part.to);
    leads.push({ id: part.id, points: [from, to], line: part.line, lead: true });
    const span = Math.hypot(to.x - from.x, to.y - from.y);
    if (LINE_ONLY.has(part.type) || span === 0) continue;
    parts.push({
      id: part.id,
      rect: {
        cx: (from.x + to.x) / 2,
        cy: (from.y + to.y) / 2,
        width: Math.min(span, BODY_LENGTH * PX_PER_CM),
        height: BODY_THICKNESS * PX_PER_CM,
        angle: Math.atan2(to.y - from.y, to.x - from.x),
      },
      pins: [from, to],
      line: part.line,
    });
  }

  const pointOf = (end: Endpoint): ScenePoint | null => {
    const cell = cellOf(end);
    if (cell !== null) return at(cell);
    const part = end.kind === 'pin' ? byId.get(end.part) : undefined;
    return end.kind === 'pin' && part !== undefined ? anchorAt(part, end.pin) : null;
  };

  let skipped = 0;
  const wires: SceneWire[] = [];
  const pinsOf = new Map<string, ScenePoint[]>();
  // 名前は描けなかった線も含めて付ける (端の分からない線があっても名前がずれないように)。
  const names = sceneWireNames(circuit.wires.map((wire) => [nameOfEndpoint(wire.from), nameOfEndpoint(wire.to)] as const));
  const nets = wireNetsOf(circuit);
  circuit.wires.forEach((wire, index) => {
    const from = pointOf(wire.from);
    const to = pointOf(wire.to);
    if (from === null || to === null) {
      skipped += 1;
      return;
    }
    for (const [end, point] of [[wire.from, from], [wire.to, to]] as const) {
      if (end.kind === 'pin') pinsOf.set(end.part, [...(pinsOf.get(end.part) ?? []), point]);
    }
    wires.push({ id: names[index] ?? `wire#${index + 1}`, points: bentPoints(wire.from, wire.to, from, to, wire.operator), line: wire.line, net: nets[index] ?? null });
  });

  parts.push(...multiTerminalBodies(circuit, anchorAt, pinsOf, at));

  return [{
    fence: 'circuit',
    sheet: null,
    parts,
    wires: [...leads, ...wires],
    captions: captionsOf(read),
    approximate: true,
    skipped,
    terminals: terminalsOf(read),
  }];
}

/** ピンの出ている辺 → ピンの先から胴へ向かう向き (度、y は下が +)。 */
const INWARD: Readonly<Record<PinSide, SceneTerminal['inward']>> = { left: 0, right: 180, top: 90, bottom: 270 };

/** 多端子部品の、見えているピンの全部。 */
function terminalsOf({ circuit, style, anchorAt }: Read): readonly SceneTerminal[] {
  const { ofPin } = netLookupOf(circuit);
  return circuit.parts.flatMap((part): SceneTerminal[] => {
    if (part.kind !== 'multi-terminal') return [];
    const hidden = hiddenKicadAnchors(part.id, part.value);
    return pinPlacesOnGrid(part, style).flatMap(({ anchor, name, side }) => {
      const at = hidden.has(anchor) ? null : anchorAt(part, anchor);
      return at === null ? [] : [{ part: part.id, name, at, inward: INWARD[side], net: ofPin(part.id, anchor), line: part.line }];
    });
  });
}

/** `-|` は先に横・`|-` は先に縦 (TikZ と同じ)。曲がり角が端に乗れば曲げない。 */
function bentPoints(
  fromEnd: Endpoint,
  toEnd: Endpoint,
  from: ScenePoint,
  to: ScenePoint,
  operator: Circuit['wires'][number]['operator'],
): readonly ScenePoint[] {
  const fromCell = cellOf(fromEnd);
  const toCell = cellOf(toEnd);
  if (fromCell !== null && toCell !== null) {
    return cornerOf(fromCell, toCell, operator) === null ? [from, to] : [from, cornerPoint(from, to, operator), to];
  }
  if (operator === '--' || from.x === to.x || from.y === to.y) return [from, to];
  return [from, cornerPoint(from, to, operator), to];
}

const cornerPoint = (from: ScenePoint, to: ScenePoint, operator: string): ScenePoint =>
  operator === '-|' ? { x: to.x, y: from.y } : { x: from.x, y: to.y };

/** 多端子部品の胴 (記号の上下左右の縁)。外形の分からない部品は足さない。 */
function multiTerminalBodies(
  circuit: Circuit,
  anchorAt: Read['anchorAt'],
  pinsOf: ReadonlyMap<string, readonly ScenePoint[]>,
  at: (address: Address) => ScenePoint,
): SceneBody[] {
  return circuit.parts.flatMap((part): SceneBody[] => {
    if (part.kind !== 'multi-terminal') return [];
    const edges = BODY_ANGLES.map((angle) => anchorAt(part, angle));
    if (edges.some((point) => point === null)) return [];
    const xs = edges.map((point) => point!.x);
    const ys = edges.map((point) => point!.y);
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    if (width === 0 || height === 0) return [];
    return [{
      id: part.id,
      rect: { cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2, width, height, angle: 0 },
      pins: pinsOf.get(part.id) ?? [],
      // **置いた番地にも線が来てよい** — SMA の中心へ番地で引く線 (03-nanovna の治具)。
      joins: [at(part.at)],
      line: part.line,
    }];
  });
}
