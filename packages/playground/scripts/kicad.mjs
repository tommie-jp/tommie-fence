// KiCad の公式の記号ライブラリを、頁から引ける形で置く (52 の docs/197 の段 C5)。
//
//   dist/kicad/index.sqlite.gz        探すための索引 (6 MB。探す窓を開いたときだけ取る)
//   dist/kicad/<ライブラリ>.json.gz    記号の名前 → `.kicad_sym` の字 (図に使ったライブラリだけ取る)
//   dist/kicad/LICENSE.md NOTICE.md   ライセンス (CC-BY-SA 4.0、KiCad の例外つき) と出どころ
//
// **リポジトリには KiCad の物を入れない。** 組み立てのときに、固定したコミットを取って指紋を確かめる (part-index)。
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { KICAD_PIN, fetchKicad, indexPath, openIndex, readArchive } from '../../part-index/src/node.ts';

const license = fileURLToPath(new URL('../../kicad-symbols/LICENSE.md', import.meta.url));

const notice = `# KiCad の記号ライブラリの写し / Copy of the KiCad symbol libraries

- 出どころ / Source: <https://gitlab.com/kicad/libraries/kicad-symbols>, commit ${KICAD_PIN.commit}
- 帰属 / Attribution: Copyright the KiCad Libraries contributors
- ライセンス / License: CC-BY-SA 4.0 with the KiCad library exception (LICENSE.md)

\`<ライブラリ>.json.gz\` は、記号のファイルの字をライブラリごとに 1 つの JSON にまとめた物で、記号の字は変えていません。
\`index.sqlite.gz\` は、記号の名前・説明・ピンの名前などを抜き出した検索用の索引です。
Each \`<library>.json.gz\` packs the symbol files of one library into a JSON object without changing their text.
\`index.sqlite.gz\` is a search index made of symbol names, descriptions and pin names taken from the libraries.
`;

export async function writeKicad(out) {
  const { symbols } = await fetchKicad({ said: console.log });
  const index = openIndex();
  const archive = index.origin.path;
  index.close();
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'index.sqlite.gz'), gzipSync(await readFile(indexPath()), { level: 9 }));
  for (const library of readArchive(await readFile(archive))) {
    await writeFile(join(out, `${library.library}.json.gz`), gzipSync(JSON.stringify(Object.fromEntries(library.symbols)), { level: 9 }));
  }
  await copyFile(license, join(out, 'LICENSE.md'));
  await writeFile(join(out, 'NOTICE.md'), notice);
  return symbols;
}
