import { findExample, searchExamples } from './exampleSearch.ts';
import { InputError, kindOf } from './input.ts';
import { KINDS } from './kinds.ts';
import type { Kind } from './kinds.ts';
import type { Library, LibraryExample } from './library.ts';
import { LIMITS } from './limits.ts';

/**
 * `fence_examples` の中身。各フェンスの `examples/` を引く。**どれも CI で通ることを確かめてある例**
 * なので、書き方を写す元として手引きより確か。
 */
export type ExamplesArgs = {
  readonly kind?: string | undefined;
  readonly name?: string | undefined;
  readonly query?: string | undefined;
  readonly file?: string | undefined;
};

const row = ({ name, title, figures }: LibraryExample): string => `- ${name} — ${title} (図 ${figures} 枚)`;

const listOf = (library: Library, kinds: readonly Kind[]): string[] =>
  kinds.flatMap((kind) => [`${kind} (${library[kind].examples.length} 本):`, ...library[kind].examples.map(row), '']);

/** 探した結果に、当たった行を添える例の数。残りは名前と題だけ。 */
const DETAILED = 8;
/** 並べる例の数。それより多いときは、言葉を足して絞らせる。 */
const LISTED = 30;

/** 探した言葉に合う順に、当たった節と、図の中の行を返す。 */
function search(library: Library, kinds: readonly Kind[], query: string): string {
  const asked = query.trim();
  if (asked === '') throw new InputError('query が空です');
  const shown = asked.slice(0, 60);
  const { found, dropped, instead } = searchExamples(kinds.flatMap((kind) => library[kind].examples.map((example) => ({ kind, example }))), asked);
  if (found.length === 0) {
    const hint = instead.length === 0 ? '' : `「${dropped.join('」「')}」がどの例にも出てきません。ほかの言葉だけなら ${[...new Set(instead)].slice(0, DETAILED).join(' / ')} に出てきます。`;
    return `「${shown}」を含む例はありません。${hint}kind だけを渡すと、その種類の例の一覧が返ります。`;
  }
  return [
    `「${shown}」を含む例 (${found.length} 本、合う順)。kind と name を渡すと本文が返ります:`,
    ...(dropped.length === 0 ? [] : [`(「${dropped.join('」「')}」はどの例にも無いので、外して探しました)`]),
    ...found.slice(0, LISTED).flatMap(({ kind, example, heading, lines }, at) => [
      `- ${kind} / ${example.name} — ${example.title}${heading === null ? '' : ` › ${heading}`}`,
      ...(at < DETAILED ? lines.map((line) => `    | ${line}`) : []),
    ]),
    ...(found.length > LISTED ? [`…ほか ${found.length - LISTED} 本。言葉を足すと絞れます。`] : []),
  ].join('\n');
}

/** 例が読む隣のファイル (`data:`)。本文に名前が出てくる物だけ。 */
const neighborsOf = (library: Library, kind: Kind, example: LibraryExample): string[] =>
  Object.keys(library[kind].files).filter((name) => example.text.includes(name));

export function examples(library: Library, args: ExamplesArgs): string {
  const kind = kindOf(args.kind);
  const kinds = kind === null ? KINDS : [kind];

  if (args.query !== undefined) return search(library, kinds, args.query);
  if (kind === null) {
    if (args.name !== undefined || args.file !== undefined) throw new InputError('name や file を書くときは kind も書きます');
    return ['例の一覧。kind と name を渡すと本文が返ります。query で語を探せます。', '', ...listOf(library, kinds)].join('\n').trimEnd();
  }

  if (args.file !== undefined) {
    const { files } = library[kind];
    if (!Object.hasOwn(files, args.file)) {
      throw new InputError(`${kind} の例に ${args.file.slice(0, 60)} というファイルはありません (あるのは ${Object.keys(files).join(' / ') || '無し'})`);
    }
    return files[args.file] ?? '';
  }

  if (args.name === undefined) return listOf(library, kinds).join('\n').trimEnd();

  const example = findExample(library[kind].examples, args.name);
  if (example === undefined) {
    return [`${kind} に「${args.name.slice(0, 60)}」という例はありません。あるのは:`, ...library[kind].examples.map(row)].join('\n');
  }
  const neighbors = neighborsOf(library, kind, example);
  const cut = example.text.length > LIMITS.exampleChars;
  return [
    `[${kind} / ${example.name}] 図 ${example.figures} 枚`,
    ...(neighbors.length === 0 ? [] : [
      `この例は隣のファイルを読みます: ${neighbors.join(' / ')}。中身は fence_examples の file で取り、fence_check と fence_render には files で渡します。`,
    ]),
    '',
    cut ? example.text.slice(0, LIMITS.exampleChars) : example.text,
    ...(cut ? [`(長いので ${LIMITS.exampleChars} 字で切りました。全体は ${example.text.length} 字)`] : []),
  ].join('\n');
}
