import { KICAD } from './kicadPart.ts';
import { pinNames } from './parts.ts';
import type { PartType } from './parts.ts';

/** 数字だけのピンを範囲でまとめるかどうかの境目。これを超えると並べても読めない。 */
const LISTED_PINS = 4;

/**
 * 案内に並べるピン名。KiCad の記号は数百本になるので、小文字の別名 (`A1` の `a1`) と、
 * 束ねた番号の書かれたままの綴り (`[1,15]`。`1` と `15` が並ぶ) を省く。
 */
function writtenPinNames(type: PartType): readonly string[] {
  const names = pinNames(type);
  if (type.symbol !== KICAD) return names;
  const aliases = new Set(names.filter((name) => name !== name.toLowerCase()).map((name) => name.toLowerCase()));
  return names.filter((name) => !aliases.has(name) && !name.startsWith('['));
}

/** 続いた番号を範囲に畳む (`1 / 3 / 10〜14`)。**飛んだ番号を「ある」と言わない** (KiCad の記号のユニットは飛ぶ)。 */
function foldedNumbers(numbers: readonly number[]): string {
  const runs = [...numbers].sort((a, b) => a - b).reduce<readonly (readonly [number, number])[]>((done, number) => {
    const last = done.at(-1);
    return last !== undefined && last[1] + 1 === number ? [...done.slice(0, -1), [last[0], number]] : [...done, [number, number]];
  }, []);
  return runs.map(([from, to]) => (from === to ? `${from}` : `${from}〜${to}`)).join(' / ');
}

/**
 * 「書けるピンはこれです」と伝えるときの並べ方。
 * DIP のように数字だけのピンは範囲にまとめる (40 本を並べても読めない)。
 */
export function pinHint(type: PartType): string {
  const names = writtenPinNames(type);
  const numbers = names.filter((name) => /^\d+$/.test(name));
  const numbered = numbers.length > LISTED_PINS;
  if (numbered && numbers.length === names.length) return foldedNumbers(numbers.map(Number));
  // **名前を刷った DIP** は番号を範囲に畳み、名前は印字の綴りだけを並べる
  // (小文字の別名まで並べると 2 倍の長さになる)。
  if (numbered && type.pinNumbers !== undefined && type.pinLabels !== undefined) {
    const printed = type.pinLabels.filter((label) => names.includes(label));
    return `1〜${numbers.length} / ${printed.join(' / ')}`;
  }
  return names.join(' / ');
}
