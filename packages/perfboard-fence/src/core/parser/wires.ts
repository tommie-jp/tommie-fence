import { bentWireOnBoard } from 'fence-kit';
import { colorHint, isColor } from '../color.ts';
import { fenceError, safeToken } from '../errors.ts';
import type { WireJoint } from '../types.ts';
import type { Parsed } from './parts.ts';

/** 端が 2 つの配線: `b7 -- c5` に、色を足せる。 */
const WIRE = /^(\S+)\s*--\s*(\S+)(?:\s+(\S+))?$/;

export type WrittenWire = {
  readonly from: string;
  readonly to: string;
  readonly color: string | null;
  readonly joint?: WireJoint;
};

const fail = (message: string, token?: string): Parsed<never> =>
  ({ ok: false, error: fenceError(message, null, token) });

/**
 * `b7 -- c5 red` のような 1 行を読む。
 *
 * **端が番地か名前かはここでは決めない。** `points:` はフェンスのどこに書いても
 * よいので、全部読み終えてからでないと名前を引けない (解決は wiring/ の仕事)。
 */
export function parseWireLine(line: string): Parsed<WrittenWire> {
  const trimmed = line.trim();
  const found = WIRE.exec(trimmed);
  if (!found) {
    const bent = bentWireOnBoard(trimmed);
    if (bent !== null) return fail(bent);
    return fail(`配線は \`穴 -- 穴\` の形で書きます (例: b7 -- c5): ${safeToken(trimmed)}`);
  }

  const [, from = '', to = '', color] = found;
  if (color === undefined) return { ok: true, value: { from, to, color: null } };

  // **知らない色を素通ししない。** 色は stroke 属性へ流れるので、
  // 持っている名前か `#RRGGBB` の綴りだけを通す関門をここに置く。
  if (!isColor(color)) {
    return fail(`知らない配線の色です: ${safeToken(color)} (${colorHint()})`, color);
  }
  return { ok: true, value: { from, to, color: color.toLowerCase() } };
}

/**
 * 1 行を、1 本ずつの配線に開く。**端は 3 つ以上つないで書ける** (`c3 -- c9 -- c13 red`。breadboard と同じ形)。
 * 隣り合う端ごとの 1 本に、ここで開く — 先の工程は 2 点の配線しか見ない。色はその行の全部に掛かる。
 */
export function parseWireChain(line: string): Parsed<readonly WrittenWire[]> {
  const tokens = line.trim().split(/\s+/);
  const isChain = tokens.length >= 5 && tokens.every((token, index) => index % 2 === 0 || token === '--' || index === tokens.length - 1);
  if (!isChain) {
    const one = parseWireLine(line);
    return one.ok ? { ok: true, value: [one.value] } : one;
  }

  const hasColor = tokens.length % 2 === 0;
  const ends = tokens.slice(0, hasColor ? -1 : undefined).filter((_, index) => index % 2 === 0);
  if (ends.includes('--') || (hasColor && tokens.at(-1) === '--')) {
    return fail(`配線は \`穴 -- 穴\` の形で書きます (例: b7 -- c5 -- c9): ${safeToken(line.trim())}`);
  }
  const color = hasColor ? tokens.at(-1) ?? null : null;
  if (color !== null && !isColor(color)) return fail(`知らない配線の色です: ${safeToken(color)} (${colorHint()})`, color);
  return {
    ok: true,
    value: ends.slice(0, -1).map((from, index) => ({
      from,
      to: ends[index + 1] ?? '',
      color: color?.toLowerCase() ?? null,
      joint: { from: index > 0, to: index < ends.length - 2 },
    })),
  };
}
