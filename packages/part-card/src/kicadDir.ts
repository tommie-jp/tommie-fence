import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { KICAD_LIMITS, isSafeKicadName } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { isInside } from './inside.ts';
import { readKicadPins } from './kicadPins.ts';

/**
 * 手元へ写した KiCad の記号の置き場 (`.tommie-fence/kicad/<ライブラリ>.kicad_symdir/<記号>.kicad_sym`) を読む
 * (52 の docs/197 の段 B1)。形は KiCad 10 のリポジトリと同じ。字を持つだけで、S 式を読むのは描くとき。
 */
export const KICAD_FOLDER = 'kicad';
export const KICAD_LIBRARY_SUFFIX = '.kicad_symdir';
export const KICAD_SYMBOL_SUFFIX = '.kicad_sym';
/** ピンの名前の上書き (`NE555P.pins.yaml`)。記号の隣に置く。 */
export const KICAD_PINS_SUFFIX = '.pins.yaml';
/** 1 つの置き場から読む記号の数と、字の合計の上限 (ライブラリを丸ごと写されて詰まらせない)。 */
export const MAX_KICAD_SYMBOLS = 500;
export const MAX_KICAD_BYTES = 20_000_000;

export type KicadDirRead = { readonly symbols: Readonly<Record<string, KicadSymbolText>>; readonly problems: readonly string[] };

/** 部品カードの置き場に対応する KiCad の記号の置き場。`.tommie-fence/parts` なら隣、`--cards` で渡した置き場なら中。 */
export const kicadDirOf = (cardDir: string): string =>
  (basename(dirname(cardDir)) === '.tommie-fence' ? join(dirname(cardDir), KICAD_FOLDER) : join(cardDir, KICAD_FOLDER));

const listDir = (dir: string): readonly string[] => readdirSync(dir).sort();
const isDir = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;

/** 置き場の記号を全部読む。置き場が無ければ空。並びは名前の順。 */
export function loadKicadDir(dir: string): KicadDirRead {
  if (!isDir(dir)) return { symbols: {}, problems: [] };
  const root = realpathSync(dir);
  const problems: string[] = [];
  const symbols: Record<string, KicadSymbolText> = {};
  let [count, bytes] = [0, 0];

  /** 置き場の中の普通のファイルの字。読まないなら null (理由は problems へ)。 */
  const textOf = (path: string, shown: string): string | null => {
    if (!isInside(realpathSync(path), root)) {
      problems.push(`${shown} は置き場の外を指すリンクなので読みません`);
      return null;
    }
    const info = statSync(path);
    if (!info.isFile()) return null;
    if (info.size > KICAD_LIMITS.bytes || bytes + info.size > MAX_KICAD_BYTES) {
      problems.push(`${shown} は大きすぎるので読みません (1 個 ${KICAD_LIMITS.bytes / 1_000_000} MB、合わせて ${MAX_KICAD_BYTES / 1_000_000} MB まで)`);
      return null;
    }
    bytes += info.size;
    return readFileSync(path, 'utf8');
  };

  for (const folder of listDir(dir)) {
    const path = join(dir, folder);
    if (folder.endsWith(KICAD_SYMBOL_SUFFIX) && !isDir(path)) {
      problems.push(`${folder} は記号を全部まとめたライブラリなので、そのままでは読みません。使う記号だけを part-card vendor-kicad --from ${path} <記号> で写します`);
      continue;
    }
    if (!folder.endsWith(KICAD_LIBRARY_SUFFIX) || !isDir(path)) continue;
    if (!isInside(realpathSync(path), root)) {
      problems.push(`${folder} は置き場の外を指すリンクなので読みません`);
      continue;
    }
    const library = folder.slice(0, -KICAD_LIBRARY_SUFFIX.length);
    if (!isSafeKicadName(library)) {
      problems.push(`${folder}: ライブラリの名前に使えない字があります (英数字と _ . + - # だけ)`);
      continue;
    }
    for (const file of listDir(path).filter((name) => name.endsWith(KICAD_SYMBOL_SUFFIX))) {
      const name = file.slice(0, -KICAD_SYMBOL_SUFFIX.length);
      if (!isSafeKicadName(name)) {
        problems.push(`${folder}/${file}: 記号の名前に使えない字があります (英数字と _ . + - # だけ)`);
        continue;
      }
      count += 1;
      if (count > MAX_KICAD_SYMBOLS) continue;
      const text = textOf(join(path, file), `${folder}/${file}`);
      if (text === null) continue;
      const pinsFile = `${name}${KICAD_PINS_SUFFIX}`;
      const pinsText = existsSync(join(path, pinsFile)) ? textOf(join(path, pinsFile), `${folder}/${pinsFile}`) : null;
      const pins = pinsText === null ? null : readKicadPins(pinsText);
      for (const problem of pins?.problems ?? []) problems.push(`${folder}/${pinsFile}:${problem.line}: ${problem.message}`);
      symbols[`${library}/${name}`] = { text, ...(pins === null || pins.pins === null ? {} : { pins: pins.pins }) };
    }
  }
  if (count > MAX_KICAD_SYMBOLS) problems.push(`KiCad の記号が ${count} 個あります。${MAX_KICAD_SYMBOLS} 個まで読みます`);
  return { symbols, problems };
}
