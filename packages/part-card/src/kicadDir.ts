import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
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

/** 置き場の言うこと。`path` は絶対パス。 */
export type KicadDirIssue = { readonly path: string; readonly line: number; readonly message: string };
export type KicadDirRead = { readonly symbols: Readonly<Record<string, KicadSymbolText>>; readonly issues: readonly KicadDirIssue[] };

/** 部品カードの置き場に対応する KiCad の記号の置き場。`.tommie-fence/parts` なら隣、`--cards` で渡した置き場なら中。 */
export const kicadDirOf = (cardDir: string): string =>
  (basename(dirname(cardDir)) === '.tommie-fence' ? join(dirname(cardDir), KICAD_FOLDER) : join(cardDir, KICAD_FOLDER));

const listDir = (dir: string): readonly string[] => {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
};
/** ディレクトリか。輪のリンクなど、調べられない物は違うとみなす。 */
export const isDir = (path: string): boolean => {
  try {
    return statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
  } catch {
    return false;
  }
};

/** 辿った先の本当の場所。切れたリンク・輪のリンクは null。 */
function realOf(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/** 置き場の記号を全部読む。置き場が無ければ空。**1 つのファイルの不具合で、ほかの記号や部品カードを巻き込まない。** */
export function loadKicadDir(dir: string): KicadDirRead {
  if (!isDir(dir)) return { symbols: {}, issues: [] };
  const issues: KicadDirIssue[] = [];
  const say = (path: string, message: string, line = 1): void => {
    issues.push({ path, line, message });
  };
  const symbols: Record<string, KicadSymbolText> = {};
  const [root, home] = [realOf(dir), realOf(dirname(dir))];
  if (root === null || home === null || !isInside(root, home)) {
    say(dir, 'KiCad の記号の置き場が外を指すリンクなので読みません');
    return { symbols, issues };
  }
  let [count, bytes] = [0, 0];

  /** 置き場の中の普通のファイルの字。読まないなら null (理由は issues へ)。 */
  const textOf = (path: string): string | null => {
    const real = realOf(path);
    if (real === null || !isInside(real, root)) {
      say(path, real === null ? '切れたリンクなので読みません' : '置き場の外を指すリンクなので読みません');
      return null;
    }
    try {
      const info = statSync(path);
      if (!info.isFile()) return null;
      if (info.size > KICAD_LIMITS.bytes || bytes + info.size > MAX_KICAD_BYTES) {
        say(path, `大きすぎるので読みません (1 個 ${KICAD_LIMITS.bytes / 1_000_000} MB、合わせて ${MAX_KICAD_BYTES / 1_000_000} MB まで)`);
        return null;
      }
      bytes += info.size;
      return readFileSync(path, 'utf8');
    } catch (error) {
      say(path, `読めません (${error instanceof Error ? error.message : String(error)})`);
      return null;
    }
  };

  for (const folder of listDir(dir)) {
    const path = join(dir, folder);
    if (folder.endsWith(KICAD_SYMBOL_SUFFIX)) {
      say(path, `記号を全部まとめたライブラリなので、そのままでは読みません。使う記号だけを part-card vendor-kicad <記号> --from ${path} で写します`);
      continue;
    }
    if (!folder.endsWith(KICAD_LIBRARY_SUFFIX)) continue;
    const real = realOf(path);
    if (real === null || !isInside(real, root)) {
      say(path, '置き場の外を指すリンクなので読みません');
      continue;
    }
    if (!isDir(path)) continue;
    const library = folder.slice(0, -KICAD_LIBRARY_SUFFIX.length);
    if (!isSafeKicadName(library)) {
      say(path, 'ライブラリの名前に使えない字があります (英数字と _ . + - # だけ)');
      continue;
    }
    const files = listDir(path);
    for (const file of files.filter((name) => name.endsWith(KICAD_SYMBOL_SUFFIX))) {
      const name = file.slice(0, -KICAD_SYMBOL_SUFFIX.length);
      if (!isSafeKicadName(name)) {
        say(join(path, file), '記号の名前に使えない字があります (英数字と _ . + - # だけ)');
        continue;
      }
      count += 1;
      if (count > MAX_KICAD_SYMBOLS) continue;
      const text = textOf(join(path, file));
      if (text === null) continue;
      const pinsFile = `${name}${KICAD_PINS_SUFFIX}`;
      const pinsText = files.includes(pinsFile) ? textOf(join(path, pinsFile)) : null;
      const pins = pinsText === null ? null : readKicadPins(pinsText);
      for (const problem of pins?.problems ?? []) say(join(path, pinsFile), problem.message, problem.line);
      symbols[`${library}/${name}`] = { text, ...(pins === null || pins.pins === null ? {} : { pins: pins.pins }) };
    }
  }
  if (count > MAX_KICAD_SYMBOLS) say(dir, `KiCad の記号が ${count} 個あります。${MAX_KICAD_SYMBOLS} 個まで読みます`);
  return { symbols, issues };
}
