import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { KICAD_PIN, indexDirectory, loadArchive, openIndex, takeFromIndex } from 'part-index/node';
import type { FetchOptions } from 'part-index/node';

/**
 * 公開版が引く KiCad の公式の記号の置き場を作る (`FENCE_MCP_KICAD` に書くフォルダ。52 の docs/197 の段 C4)。
 *
 * 版を固定した公式ライブラリを取り (中身の指紋を確かめる。`part-index`)、**1 記号 1 ファイルに開いて**から索引を作る。
 * 手元版のように圧縮ファイルのまま持たないのは、記号を取り出すたびに全体 (250 MB) をメモリに開くため —
 * 開いておけば、取り出しは 1 ms とかからず、メモリも増えない (ディスクは約 280 MB と索引 33 MB)。
 *
 * - 書くファイルの名前は、`readArchive` が確かめた名前だけ (tar の中の道に書き先を決めさせない)
 * - 索引は記号の置き場を絶対パスで覚える。**作ったフォルダを動かさない** (Dockerfile は同じ道に写す)
 * - 最後に、作った物から記号を 1 つ引いて確かめる。引けなければ例外
 */

const NOTICE = `# KiCad Symbol Libraries

The \`symbols/\` directory holds the official **KiCad Symbol Libraries**.

- Source: <https://gitlab.com/kicad/libraries/kicad-symbols>
- Commit: \`${KICAD_PIN.commit}\`
- Copyright: the KiCad Libraries contributors
- License: [CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode) with the KiCad library exception
  (<https://www.kicad.org/libraries/license/>)

The files are verbatim copies. Nothing was changed except that line endings are LF.
\`kicad/index.sqlite\` is a search index derived from them.
`;

export type KicadLibraryBuilt = {
  /** 作ったフォルダ (絶対パス)。 */
  readonly dir: string;
  /** 索引に載せた記号と、描けないので載せなかった記号 (ピンの無い物など) の数。 */
  readonly symbols: number;
  readonly skipped: number;
  readonly libraries: number;
};

export async function buildKicadLibrary(out: string, options: FetchOptions = {}): Promise<KicadLibraryBuilt> {
  const dir = resolve(out);
  const { libraries } = await loadArchive(options);
  const symbolsDir = join(dir, 'symbols');
  // 作り直すときに、前の版の記号を残さない。
  rmSync(symbolsDir, { recursive: true, force: true });
  for (const { library, symbols } of libraries) {
    const folder = join(symbolsDir, `${library}.kicad_symdir`);
    mkdirSync(folder, { recursive: true });
    for (const [name, text] of symbols) writeFileSync(join(folder, `${name}.kicad_sym`), text);
  }
  writeFileSync(join(dir, 'NOTICE.md'), NOTICE);
  options.said?.('索引を作っています…');
  const built = indexDirectory(symbolsDir, dir);
  checkLibrary(dir, libraries.flatMap(({ library, symbols }) => [...symbols.keys()].map((name) => `${library}/${name}`)), built.symbols);
  return { dir, symbols: built.symbols, skipped: built.skipped.length, libraries: libraries.length };
}

/** 作った物を、公開版と同じ読み方で引く。索引に載った最初の記号 (描けない物は載らない) を取り出せればよい。 */
function checkLibrary(dir: string, refs: readonly string[], symbols: number): void {
  const index = openIndex(dir);
  if (index === null) throw new Error('作ったはずの索引がありません');
  try {
    const ref = refs.find((one) => index.has(one));
    if (index.symbols !== symbols || ref === undefined) throw new Error(`索引に記号がありません (${symbols} 個)`);
    const taken = takeFromIndex(index, [ref])[0];
    if (taken?.ok !== true) throw new Error(`作った置き場から ${ref} を引けません${taken === undefined ? '' : `: ${taken.error}`}`);
  } finally {
    index.close();
  }
}
