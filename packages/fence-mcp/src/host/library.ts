import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { jobsOf } from '../core/document.ts';
import { KINDS, packageOf } from '../core/kinds.ts';
import type { Kind } from '../core/kinds.ts';
import { titleOf } from '../core/library.ts';
import type { KindLibrary, Library, LibraryDoc, LibraryExample } from '../core/library.ts';
import { LIMITS } from '../core/limits.ts';
import { drawingDocOf } from './drawing.ts';

/**
 * 手引きと例を集める。**出所は各フェンスの `docs/` と `examples/`** (1 段だけ見る — `out/` の図と、
 * わざと読めなく書いた `examples/errors/` は入れない)。描き方の流儀だけは別のリポジトリから来る (`drawing.ts`)。
 *
 * 束ねるとき (`esbuild.mjs`) に `collectLibrary` で集めて `dist/library.json` に書き、
 * 起動のときに `loadLibrary` で読む。試験はリポジトリから直に集める。
 */

const isMarkdown = (path: string): boolean => extname(path) === '.md';

const filesIn = (directory: string): string[] =>
  (existsSync(directory) ? readdirSync(directory) : [])
    .map((name) => join(directory, name))
    .filter((path) => statSync(path).isFile())
    .sort();

/** `01-syntax.md` → `syntax`。 */
const docId = (path: string): string => basename(path, '.md').replace(/^\d+-/, '');

function docsOf(directory: string): LibraryDoc[] {
  return filesIn(directory).filter(isMarkdown).map((path) => {
    const text = readFileSync(path, 'utf8');
    return { id: docId(path), title: titleOf(text), text };
  });
}

function examplesOf(directory: string): LibraryExample[] {
  return filesIn(directory)
    // README は例の一覧 (図を持たない)。一覧はこちらで作るので入れない。
    .filter((path) => isMarkdown(path) && basename(path) !== 'README.md')
    .map((path) => {
      const text = readFileSync(path, 'utf8');
      const name = basename(path, '.md');
      return { name, title: titleOf(text), figures: jobsOf({ whole: false, name, markdown: text }).jobs.length, text };
    });
}

/** 例の `data:` が読む隣のファイル (`.csv` `.s1p` `.s2p` など)。大きすぎる物は入れない。 */
function dataOf(directory: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const path of filesIn(directory)) {
    if (isMarkdown(path) || statSync(path).size > LIMITS.fileBytes) continue;
    files[basename(path)] = readFileSync(path, 'utf8');
  }
  return files;
}

/** リポジトリの根から集める。 */
export function collectLibrary(root: string): Library {
  const library = {} as Record<Kind, KindLibrary>;
  for (const kind of KINDS) {
    const home = join(root, 'packages', packageOf(kind));
    library[kind] = {
      // 描き方の流儀は最後 (節を探すときは、文法の手引きが先)。
      docs: [...docsOf(join(home, 'docs')), drawingDocOf(root, kind)],
      examples: examplesOf(join(home, 'examples')),
      files: dataOf(join(home, 'examples')),
    };
  }
  return library;
}

/** 束ねたときに書いた `library.json` を読む。 */
export const loadLibrary = (path: string): Library => JSON.parse(readFileSync(path, 'utf8')) as Library;

/**
 * 入口が置いてある場所 (`here`) から、手引きと例を読む。束ねたときに書いた `library.json` が隣にあればそれ、
 * 無ければ (ソースのまま動かしているとき) リポジトリから集める。
 */
export function libraryNear(here: string): Library {
  const packed = join(here, 'library.json');
  return existsSync(packed) ? loadLibrary(packed) : collectLibrary(join(here, '..', '..', '..'));
}
