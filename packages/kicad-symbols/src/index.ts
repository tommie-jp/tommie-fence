import { discreteTable, lookupPinoutNames, readKicadSymbol } from 'fence-kit';
import type { KicadResult } from 'fence-kit';
import { KICAD_COMMIT, KICAD_FILES, KICAD_REFS } from './bundled.gen.ts';

/**
 * 内蔵の KiCad の記号 (52 の docs/197 の段 A2)。**中身は KiCad の公式の記号ライブラリの逐語の写し**で、
 * このパッケージだけ CC-BY-SA 4.0 (LICENSE.md・NOTICE.md)。読み取りは fence-kit の純関数。
 */

/** 写しの出どころ。図や画面に帰属を出すホストが使う。 */
export const KICAD_SOURCE = {
  name: 'KiCad Symbol Libraries',
  url: 'https://gitlab.com/kicad/libraries/kicad-symbols',
  commit: KICAD_COMMIT,
  license: 'CC-BY-SA 4.0 (with the KiCad library exception)',
} as const;

/** 図に書ける記号の参照 (`ライブラリ/記号`)。 */
export const bundledKicadRefs = (): readonly string[] => Object.keys(KICAD_REFS);

export const isBundledKicadRef = (ref: string): boolean => Object.hasOwn(KICAD_REFS, ref);

/** ピンの名前を借りる同梱カードの型番。対応するカードが無い記号は null。 */
export const kicadCardOf = (ref: string): string | null => (Object.hasOwn(KICAD_REFS, ref) ? KICAD_REFS[ref] ?? null : null);

/**
 * 対応する同梱カードのピンの名前 (1 番から)。カードが無い記号は null。
 * カードの名前はデータシートで確かめてあるので、KiCad の名前より先に使う (52 の docs/197 の決め 7)。
 */
export function kicadCardPinNames(ref: string): readonly string[] | null {
  const card = kicadCardOf(ref);
  if (card === null) return null;
  return lookupPinoutNames(card)?.names ?? discreteTable().find((row) => row.models.includes(card))?.names ?? null;
}

/** 内蔵の記号のファイルの字 (`ライブラリ/記号`。`extends` の親も引ける)。無ければ null。 */
export const bundledKicadText = (ref: string): string | null => (Object.hasOwn(KICAD_FILES, ref) ? KICAD_FILES[ref] ?? null : null);

// 写しは束ねた定数で変わらないので、読んだ結果を持ってよい (ファイルを読む道のキャッシュとは別の話)。
const read = new Map<string, KicadResult>();

/** 内蔵の記号を読む。内蔵に無い参照は理由を返す。 */
export function bundledKicadSymbol(ref: string): KicadResult {
  const known = read.get(ref);
  if (known !== undefined) return known;
  const [lib, name, ...rest] = ref.split('/');
  const result: KicadResult = !isBundledKicadRef(ref) || lib === undefined || name === undefined || rest.length > 0
    ? { ok: false, error: `内蔵の記号に ${ref} はありません` }
    : readKicadSymbol(name, (wanted) => (Object.hasOwn(KICAD_FILES, `${lib}/${wanted}`) ? KICAD_FILES[`${lib}/${wanted}`] ?? null : null));
  read.set(ref, result);
  return result;
}
