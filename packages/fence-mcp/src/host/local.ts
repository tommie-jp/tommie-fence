import { readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { readKicadSchematic } from 'circuit-fence/src/core';
import type { CardTable } from 'fence-kit';
import { EMPTY_CARD_TABLE } from 'fence-kit';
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
 * - `.kicad_sch` (KiCad の回路図) は、`circuit-fence from-kicad` と同じ読み方で回路図 1 枚に直す (52 の docs/215)
 * - `data:` は入力と同じディレクトリの通常のファイルだけ (読み方の守りは各フェンスの `data` が持つ)
 * - 部品カードは、入力から上へ辿って `.tommie-fence/parts/` を探す
 */

const MARKDOWN = ['.md', '.markdown'];
const YAML = ['.yaml', '.yml'];
const SCHEMATIC = '.kicad_sch';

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

/** お知らせの `(12 行目)` は図面の行。文書の行と取り違えないよう、図面のほうだと言う。 */
const lineWords = (line: number | null): string => (line === null || line <= 1 ? '' : ` (図面の ${line} 行目)`);

/** KiCad の回路図を、フェンス 1 枚の文書にする。**ファイルは書かない** — 記号は、この 1 回の表にだけ足す。 */
function readSchematic(name: string, text: string, own: CardTable | undefined): LocalRead {
  const { source, symbols, errors, notices } = readKicadSchematic(text, { title: name.replace(/\p{C}+/gu, ' ') });
  if (source === null) throw new InputError(`${name}: KiCad の回路図を読めませんでした: ${errors.map(({ message, line }) => `${message}${lineWords(line)}`).join('、')}`);
  const count = Object.keys(symbols).length;
  const base = own ?? EMPTY_CARD_TABLE;
  return {
    doc: { whole: true, name, kind: 'circuit', source },
    context: {
      ...(count === 0 && own === undefined ? {} : { cards: { ...base, kicad: { ...base.kicad, ...symbols } } }),
      converted: source,
      notes: [
        ...notices.map(({ message, line }) => `お知らせ: ${message}${lineWords(line)}`),
        ...(count === 0 ? [] : [`お知らせ: この図の記号 ${count} 個は、図面の中の物です。フェンスだけを文書に貼っても描けません。文書に残すなら、`
          + 'VS Code の命令「KiCad の回路図を取り込む」か circuit-fence from-kicad を使います (記号も一緒に写します)']),
      ],
    },
  };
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
  const isSchematic = extension === SCHEMATIC;
  if (!whole && !isSchematic && !MARKDOWN.includes(extension)) {
    throw new InputError(`${basename(full)}: 読めるのは .md .markdown .yaml .yml ${SCHEMATIC} です`);
  }
  if (isSchematic && kind !== null && kind !== 'circuit') throw new InputError(`${basename(full)}: ${SCHEMATIC} は回路図 (circuit) として読みます`);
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
  const cardDir = findCardDir(full, limit);
  const cards = cardDir === null ? null : loadCardDir(cardDir);
  if (isSchematic) {
    const read = readSchematic(name, text, cards?.table);
    return cards === null ? read : { ...read, context: { ...read.context, notes: [...cardIssueLines(cards), ...(read.context.notes ?? [])] } };
  }
  const doc: Doc = whole && kind !== null ? { whole: true, name, kind, source: text } : { whole: false, name, markdown: text };
  return {
    doc,
    context: {
      dataFor: dataFor(dirname(full)),
      ...(cards === null ? {} : { cards: cards.table, notes: cardIssueLines(cards) }),
    },
  };
}
