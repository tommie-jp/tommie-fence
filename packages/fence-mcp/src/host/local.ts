import { readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { dataFrom as graphData } from 'graph-fence/data';
import { cardIssueLines, findCardDir, loadCardDir } from 'part-card/node';
import { dataFrom as scopeData } from 'scope-fence/data';
import { dataFrom as spectrumData } from 'spectrum-fence/data';
import { dataFrom as vnaData } from 'vna-fence/data';
import type { Context } from '../core/check.ts';
import type { Doc } from '../core/document.ts';
import { InputError } from '../core/input.ts';
import type { Kind } from '../core/kinds.ts';
import { LIMITS } from '../core/limits.ts';
import type { DataSource } from '../core/ran.ts';

/**
 * 手元のファイルを読む口 (`path`)。**手元版 (stdio) だけが持つ** — 公開版はファイルを開かない。
 *
 * CLI と同じ読み方をする:
 *
 * - `.md` `.markdown` はフェンスを取り出す。`.yaml` `.yml` は丸ごと 1 枚の図 (種類を一緒に渡す)
 * - `data:` は入力と同じディレクトリの通常のファイルだけ (読み方の守りは各フェンスの `data` が持つ)
 * - 部品カードは、入力から上へ辿って `.tommie-fence/parts/` を探す
 */

const MARKDOWN = ['.md', '.markdown'];
const YAML = ['.yaml', '.yml'];

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function dataFor(home: string): (kind: Kind) => DataSource | undefined {
  const sources: Partial<Record<Kind, DataSource>> = {
    vna: vnaData(home), scope: scopeData(home), spectrum: spectrumData(home), graph: graphData(home),
  };
  return (kind) => sources[kind];
}

/** `file` が `root` の下にあるか。**どちらもシンボリックリンクを辿った先を渡す** (リンクで外へ出させない)。 */
function isUnder(root: string, file: string): boolean {
  const way = relative(root, file);
  return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

export type LocalRead = { readonly doc: Doc; readonly context: Context };

export const NO_ROOT_MESSAGE = 'path で読む範囲が決まっていません。サーバーを起こしたフォルダがファイルシステムの根かホームなので、'
  + 'そこを範囲にすると機械のどこでも読むことになります。環境変数 FENCE_MCP_ROOT に、読ませるフォルダを 1 つ書いてください '
  + '(文書の中身を markdown か source で渡せば、範囲を決めなくても使えます)';

/** 手元版の入口が使う読み口。範囲が決まらない (`root` が null) ときは、読まずにそう言う。 */
export function localReader(root: string | null): (path: string, kind: Kind | null) => LocalRead {
  return (path, kind) => {
    if (root === null) throw new InputError(NO_ROOT_MESSAGE);
    return readLocal(path, kind, root);
  };
}

/** `root` を渡すと、そのフォルダの下のファイルだけを読む。手元版の入口は必ず渡す (`FENCE_MCP_ROOT`、無ければ起こしたフォルダ)。 */
export function readLocal(path: string, kind: Kind | null, root: string | null = null): LocalRead {
  let full = resolve(path);
  const extension = extname(full).toLowerCase();
  const whole = YAML.includes(extension);
  if (!whole && !MARKDOWN.includes(extension)) {
    throw new InputError(`${basename(full)}: 読めるのは .md .markdown .yaml .yml です`);
  }
  if (whole && kind === null) throw new InputError(`${basename(full)}: .yaml は丸ごと 1 枚の図として読むので、kind も書きます`);

  // 範囲を絞るときは、隣のファイルと部品カードも辿った先から探す (どちらも範囲の外へ出さない)。
  let limit: string | undefined;
  if (root !== null) {
    try {
      limit = realpathSync(root);
      full = realpathSync(full);
    } catch (error) {
      throw new InputError(`ファイルを扱えませんでした: ${reason(error)}`);
    }
  }
  if (limit !== undefined && !isUnder(limit, full)) throw new InputError(`${basename(full)}: 読めるのは ${root} の下のファイルだけです (範囲は FENCE_MCP_ROOT で決めます。書いていなければ、サーバーを起こしたフォルダの下だけ)`);

  let text: string;
  try {
    const stats = statSync(full);
    if (!stats.isFile()) throw new Error('通常のファイルではありません');
    if (stats.size > LIMITS.pathBytes) throw new Error(`大きすぎます (${LIMITS.pathBytes} バイトまで)`);
    text = readFileSync(full, 'utf8');
  } catch (error) {
    throw new InputError(`ファイルを扱えませんでした: ${reason(error)}`);
  }

  const name = basename(full, extname(full));
  const doc: Doc = whole && kind !== null ? { whole: true, name, kind, source: text } : { whole: false, name, markdown: text };

  const cardDir = findCardDir(full, limit);
  const cards = cardDir === null ? null : loadCardDir(cardDir);
  return {
    doc,
    context: {
      dataFor: dataFor(dirname(full)),
      ...(cards === null ? {} : { cards: cards.table, notes: cardIssueLines(cards) }),
    },
  };
}
