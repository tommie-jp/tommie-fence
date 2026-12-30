import { repeatedPinName, writtenPinsProblem } from 'fence-kit';
import { fenceError, safeToken } from '../errors.ts';
import { LIMITS, isPinName } from '../limits.ts';
import { footprintOf } from '../parts/footprint.ts';
import { MIRROR_WORD, rotationOf } from '../parts/orient.ts';
import { parsePartLine } from './parts.ts';
import type { BoardExtent, Parsed, WrittenPart } from './parts.ts';

/**
 * 入れ子で書いた `dipN` `sipN`。**型番の表に無い IC のピンに、`pins:` で名前を付ける** (52 の docs/231)。
 * 名前の並びは 1 行に畳めないので、この 2 つだけが入れ子を受ける。
 *
 * **ピンの名前のほかは 1 行の形に直して、同じパーサに通す** — 向き・値・基板の色の決まりを 2 か所に持たない。
 */

const KEYS = ['type', 'holes', 'value', 'pins', 'turn', 'color'] as const;

const fail = (id: string, message: string, token?: string): Parsed<never> =>
  ({ ok: false, error: fenceError(`${safeToken(id)}: ${message}`, null, token) });

/** 入れ子で書かれた `dipN` `sipN` か (`dip8/sop` も)。ほかの入れ子は機器として読む。 */
export const isMappedPart = (entries: Record<string, unknown> | undefined): entries is Record<string, unknown> =>
  typeof entries?.type === 'string' && /^(?:dip|sip)\d/.test(entries.type);

/** 字か数。YAML は `value: 555` を数にする。 */
const asText = (raw: unknown): string | null =>
  (typeof raw === 'string' ? raw.trim() : typeof raw === 'number' ? String(raw) : null);

/** 並び (`[A, B]`) か、空白で区切った 1 行 (`A B`。機器の `pins: + -` と同じ)。 */
function asWords(raw: unknown): readonly string[] | null {
  if (typeof raw === 'string') return raw.split(/\s+/).filter((word) => word !== '');
  if (!Array.isArray(raw)) return null;
  const words = raw.map(asText);
  return words.every((word): word is string => word !== null) ? words : null;
}

const isTurnWord = (word: string): boolean => word === MIRROR_WORD || rotationOf(word) !== null;

export function parseMappedPart(id: string, entries: Record<string, unknown>, board: BoardExtent): Parsed<WrittenPart> {
  const unknown = Object.keys(entries).find((key) => !(KEYS as readonly string[]).includes(key));
  if (unknown !== undefined) return fail(id, `知らない項目です: ${safeToken(unknown)} (${KEYS.join(' / ')})`, unknown);

  const type = String(entries.type).trim();
  const holes = asWords(entries.holes);
  if (holes === null || holes.length !== 1) return fail(id, 'holes には胴の左上 (1 列なら 1 番ピン) の穴を 1 つ書きます (例: holes: [c3])');

  const turn = entries.turn === undefined ? [] : asWords(entries.turn);
  if (turn === null || !turn.every(isTurnWord)) {
    return fail(id, `turn は r90 / r180 / r270 / ${MIRROR_WORD} で書きます`, String(entries.turn));
  }
  const value = entries.value === undefined ? '' : asText(entries.value);
  if (value === null) return fail(id, 'value は型番の字で書きます');
  const color = entries.color === undefined ? '' : asText(entries.color);
  if (color === null) return fail(id, 'color は色の名前か #RRGGBB です');

  const part = parsePartLine(id, [type, ...holes, ...turn, value, color].join(' '), board);
  if (!part.ok) return part;
  if (color !== '' && part.value.color == null) return fail(id, `color は色の名前か #RRGGBB です (今は ${safeToken(color)})`, color);

  if (entries.pins === undefined) return { ok: true, value: { ...part.value, block: true } };
  const pins = readPins(id, entries.pins, part.value);
  return pins.ok ? { ok: true, value: { ...part.value, pinNames: pins.value, block: true } } : pins;
}

function readPins(id: string, raw: unknown, part: WrittenPart): Parsed<readonly string[]> {
  const names = asWords(raw);
  if (names === null) return fail(id, 'pins はピンの名前の並びで書きます (pins: [OUT, IN, GND]。+ や - は引用符で囲みます)');
  const bad = names.find((name) => !isPinName(name));
  if (bad !== undefined) {
    return fail(id, `ピン名 ${safeToken(bad)} は使えません (空白を含まない ${LIMITS.pinNameLength} 文字までの名前)`, bad);
  }
  const repeated = repeatedPinName(names, part.type);
  if (repeated !== null) return fail(id, `ピン名 ${safeToken(repeated)} が 2 回出てきます`, repeated);
  const problem = writtenPinsProblem(names, footprintOf(part.type, part.variant)?.pins ?? 0, safeToken);
  return problem === null ? { ok: true, value: names } : fail(id, problem);
}
