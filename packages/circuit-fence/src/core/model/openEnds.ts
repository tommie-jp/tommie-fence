import { withCards } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { normalizeNewlines } from '../newlines.ts';
import { parseFence } from '../parser/parseFence.ts';
import { cellOf, nameOfEndpoint } from '../types.ts';
import type { NoteSpec, TextNote, WireSpec } from '../types.ts';
import { cornerOf, formatAddress } from './address.ts';
import type { Address } from './address.ts';
import { buildCircuit, noteAnchorCell, resolveNoteTarget, wireContacts } from './circuit.ts';
import type { Circuit } from './circuit.ts';
import { wiringOf } from './nets.ts';

/**
 * **行き先の無い所**: 何も無い番地で終わる線と、相手のいない記号 (`port` `vcc` `vee` `ground`)。
 *
 * コアの ERC は、わざとこれを言わない (`erc.ts` の `looseTerminals`)。記号の見本の図は、ピンから線を引いて何も無い所で
 * 終えるのが普通なので、お知らせにすると正しい図が毎回叱られる。ここでは**事実として**並べ、言うかどうかは使う側
 * (fence-mcp の `doubts.ts`) が決める。見本の図 (どの部品にも、ほかの部品が届いていない所) は、ここで外す。
 */
export type OpenEnds = {
  readonly ends: readonly { readonly wire: string; readonly at: string }[];
  readonly symbols: readonly { readonly id: string; readonly type: string; readonly at: string }[];
};

/** 端のそばの字が、わざと空けた所 (`開放` や `GND へ`) を言っていると見る距離 (マス)。 */
const NOTE_REACH = 1.1;
/** 字の幅の見積り (半角 1 字あたりのマス)。 */
const CHAR_WIDTH = 0.15;
/** 枠や印が、端に触れていると見る距離。 */
const TOUCH = 0.3;

const NONE: OpenEnds = { ends: [], symbols: [] };

const written = ({ from, operator, to }: WireSpec): string => {
  const spell = (end: WireSpec['from']): string => {
    const cell = cellOf(end);
    return cell === null ? nameOfEndpoint(end) : formatAddress(cell);
  };
  return `${spell(from)} ${operator} ${spell(to)}`;
};

export function openEndsOf(input: string, cards?: CardTable): OpenEnds {
  return withCards(cards, () => {
    const { doc } = parseFence(normalizeNewlines(input));
    const { circuit } = buildCircuit(doc);
    return doc.style.check === false ? NONE : openIn(circuit);
  });
}

const distance = (one: Address, other: Address): number => Math.hypot(one.col - other.col, one.row - other.row);

/** 字のそばか。横に並べた札は、書き出しでなく字の端までの近さで見る (線の左に置いた札は、書き出しが遠い)。 */
function isBeside({ at, text, align, rotate }: TextNote, cell: Address): boolean {
  if (distance(at, cell) <= NOTE_REACH) return true;
  if (rotate !== 0 || Math.abs(at.row - cell.row) > TOUCH) return false;
  const width = [...text].reduce((sum, letter) => sum + (letter < '\u0100' ? 1 : 2), 0) * CHAR_WIDTH;
  const left = at.col - (align === 'left' ? 0 : align === 'right' ? width : width / 2);
  return cell.col >= left - NOTE_REACH && cell.col <= left + width + NOTE_REACH;
}

/** 枠の辺に乗っているか。 */
function isOnEdge(from: Address, to: Address, { col, row }: Address): boolean {
  const [left, right] = [Math.min(from.col, to.col), Math.max(from.col, to.col)];
  const [top, bottom] = [Math.min(from.row, to.row), Math.max(from.row, to.row)];
  const isWithin = col >= left - TOUCH && col <= right + TOUCH && row >= top - TOUCH && row <= bottom + TOUCH;
  return isWithin && Math.min(Math.abs(col - left), Math.abs(col - right), Math.abs(row - top), Math.abs(row - bottom)) <= TOUCH;
}

/** その番地を名指す注釈があるか (そばの字・印・指し棒の先・負荷の枠)。 */
function noteFinder({ notes, parts, points }: Circuit): (cell: Address) => boolean {
  const byId = new Map(parts.map((part) => [part.id, part]));
  const isAt = (target: string, cell: Address): boolean => {
    const anchor = resolveNoteTarget(target, byId, points);
    return anchor?.kind === 'cell' && distance(noteAnchorCell(anchor), cell) <= TOUCH;
  };
  const marks = (note: NoteSpec, cell: Address): boolean => {
    if (note.kind === 'text') return isBeside(note, cell);
    if (note.kind === 'box') return isOnEdge(note.from, note.to, cell);
    if (note.kind === 'circle') return isAt(note.target, cell);
    return note.kind === 'arrow' && (isAt(note.from, cell) || isAt(note.to, cell));
  };
  return (cell) => notes.some((note) => marks(note, cell));
}

function openIn(circuit: Circuit): OpenEnds {
  const isNoted = noteFinder(circuit);
  const { rootOf, members } = wiringOf(circuit);
  const idsAt = new Map<string, ReadonlySet<string>>();
  for (const { cell, part } of members) idsAt.set(rootOf(cell), new Set([...(idsAt.get(rootOf(cell)) ?? []), part.id]));
  // ほかの部品に 1 つでも届いている部品。届いていない部品は、記号の見本。
  const joined = new Set([...idsAt.values()].filter((ids) => ids.size > 1).flatMap((ids) => [...ids]));

  const pinned = new Set(members.map(({ cell }) => cell));
  const touched = new Set(wireContacts(circuit).map(({ cell }) => formatAddress(cell)));
  const named = new Set([...circuit.points.values()].map(formatAddress));
  const cells = circuit.wires.flatMap((wire) => [wire.from, wire.to].flatMap((end) => {
    const cell = cellOf(end);
    return cell === null ? [] : [{ wire, at: formatAddress(cell), isNoted: isNoted(cell) }];
  }));
  const ends = cells.filter(({ at, isNoted: isMeant }) => !isMeant && !pinned.has(at) && !touched.has(at) && !named.has(at)
    && cells.filter((other) => other.at === at).length === 1
    && [...idsAt.get(rootOf(at)) ?? []].some((id) => joined.has(id)));

  const names = new Set([...named].map((at) => rootOf(at)));
  // 線の端と、折れ線の角 (`nets.ts` と同じく、角に置いた記号もつながる)。
  const wired = new Set([...cells.map(({ at }) => at), ...circuit.wires.flatMap(({ from, to, operator }) => {
    const [one, other] = [cellOf(from), cellOf(to)];
    const corner = one === null || other === null ? null : cornerOf(one, other, operator);
    return corner === null ? [] : [formatAddress(corner)];
  })]);
  // 部品の端が、番地で重なっている図か (GND や同じ電圧の電源は、離れていても名前でつながるので見ない)。
  const isOverlaid = circuit.wires.length === 0 && members.some((one) => members.some((other) => other.cell === one.cell && other.part !== one.part));
  const symbols = circuit.parts.flatMap((part) => {
    if (part.kind !== 'one-terminal') return [];
    const at = formatAddress(part.at);
    // 同じ名前の相手がほかの所でつながっていても、その番地に何も来ていない記号は、線を忘れた所。
    const isBare = !named.has(at) && !wired.has(at) && !touched.has(at) && !members.some((one) => one.cell === at && one.part !== part);
    const isLone = !names.has(rootOf(at)) && (idsAt.get(rootOf(at))?.size ?? 0) <= 1;
    // 線の無い図は記号の見本のことが多い。部品の端を重ねて描いた回路の、裸の端子だけを言う。
    const isOpen = circuit.wires.length === 0 ? isBare && part.type === 'port' && isOverlaid : isBare || isLone;
    return isOpen ? [{ id: part.id, type: part.type, at }] : [];
  });
  return { ends: ends.map(({ wire, at }) => ({ wire: written(wire), at })), symbols };
}
