import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { KICAD_LIBRARY_LIMIT, isSafeKicadName, scanKicadLibrary } from 'fence-kit';
import { isBundledKicadRef } from 'kicad-symbols';
import type { Library } from './archive.ts';
import { rowOfSymbol } from './row.ts';
import { INDEX_VERSION, INSERT, SCHEMA } from './schema.ts';
import { sqlite } from './sqlite.ts';

/** 索引を作る (52 の docs/197 の段 C2)。索引は捨てて作り直せる派生物で、記号の字は持たない。 */

export type Skipped = { readonly ref: string; readonly why: string };
export type Built = { readonly symbols: number; readonly skipped: readonly Skipped[] };
/** 記号の字がどこにあるか。`archive` は圧縮ファイル、`directory` は KiCad の symbols のディレクトリ。 */
export type Origin = { readonly kind: 'archive' | 'directory'; readonly path: string; readonly sha256?: string; readonly commit?: string };

/** `path` へ索引を書く。**途中で止まっても半端な索引を残さない** (別の名前で作ってから置き換える)。 */
export function buildIndex(path: string, origin: Origin, libraries: Iterable<Library>): Built {
  const { open } = sqlite();
  mkdirSync(dirname(path), { recursive: true });
  // プロセスの番号では足りない (同じプロセスの別のスレッドが、同時に作ることがある)。
  const working = `${path}.${randomUUID()}.tmp`;
  const skipped: Skipped[] = [];
  let symbols = 0;
  try {
    const db = open(working, false);
    try {
      // 作り直せる物なので、書き込みの途中を守る記録は要らない。
      db.exec(`PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; ${SCHEMA} BEGIN`);
      const insert = db.prepare(INSERT);
      for (const { library, symbols: texts } of libraries) {
        for (const name of [...texts.keys()].sort()) {
          const row = rowOfSymbol(library, name, (wanted) => texts.get(wanted) ?? null);
          if (typeof row === 'string') {
            skipped.push({ ref: `${library}/${name}`, why: row });
            continue;
          }
          insert.run(row.ref, row.library, row.name, row.description, row.keywords, row.pinNames, row.footprint, row.datasheet, row.pins, row.units, isBundledKicadRef(row.ref) ? 1 : 0, row.prefix);
          symbols += 1;
        }
      }
      const meta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
      const facts = { version: INDEX_VERSION, symbols, kind: origin.kind, path: origin.path, sha256: origin.sha256 ?? '', commit: origin.commit ?? '' };
      for (const [key, value] of Object.entries(facts)) meta.run(key, String(value));
      db.exec("INSERT INTO fts(fts) VALUES ('rebuild'); INSERT INTO fts(fts) VALUES ('optimize'); COMMIT; VACUUM");
    } finally {
      db.close();
    }
    renameSync(working, path);
  } finally {
    rmSync(working, { force: true });
  }
  return { symbols, skipped };
}

const DIRECTORY = '.kicad_symdir';
const SYMBOL = '.kicad_sym';

/** 入れてある KiCad の symbols を、ライブラリごとに読む (1 記号 1 ファイルの形と、1 ファイルに全部の形)。 */
export function* readDirectory(root: string): Generator<Library> {
  for (const entry of readdirSync(root).sort()) {
    const path = join(root, entry);
    const info = statSync(path, { throwIfNoEntry: false });
    const symbols = new Map<string, string>();
    let library = '';
    if (entry.endsWith(DIRECTORY) && info?.isDirectory() === true) {
      library = basename(entry, DIRECTORY);
      for (const file of readdirSync(path)) {
        const name = basename(file, SYMBOL);
        if (file.endsWith(SYMBOL) && isSafeKicadName(name)) symbols.set(name, readFileSync(join(path, file), 'utf8').replaceAll('\r\n', '\n'));
      }
    } else if (entry.endsWith(SYMBOL) && info?.isFile() === true && info.size <= KICAD_LIBRARY_LIMIT) {
      library = basename(entry, SYMBOL);
      const text = readFileSync(path, 'utf8');
      const scan = scanKicadLibrary(text);
      if (typeof scan === 'string') continue;
      for (const [name, [start, end]] of scan.ranges) if (isSafeKicadName(name)) symbols.set(name, `${scan.head}${text.slice(start, end)}\n)\n`.replaceAll('\r\n', '\n'));
    }
    if (symbols.size > 0 && isSafeKicadName(library)) yield { library, symbols };
  }
}
