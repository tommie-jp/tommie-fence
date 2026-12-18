import { isLang } from 'fence-kit';
import type { Lang } from 'fence-kit';
import { cardsOf } from './cards.ts';
import type { Context } from './check.ts';
import type { Doc } from './document.ts';
import { KIND_SPELLINGS, toKind } from './kinds.ts';
import type { Kind } from './kinds.ts';
import { LIMITS } from './limits.ts';

/**
 * 道具の引数を、確かめる文書に直す。**外から来た字はここで確かめる。**
 */

/** 引数の誤り。道具はこれを「読めなかった」という結果にして返す (例外のまま出さない)。 */
export class InputError extends Error {}

/** `fence_check` と `fence_render` が共通で受ける引数。 */
export type DocArgs = {
  readonly markdown?: string | undefined;
  readonly kind?: string | undefined;
  readonly source?: string | undefined;
  readonly name?: string | undefined;
  readonly files?: Readonly<Record<string, string>> | undefined;
  readonly cards?: Readonly<Record<string, string>> | undefined;
  readonly lang?: string | undefined;
  readonly path?: string | undefined;
};

export const DEFAULT_NAME = '入力';

/** 見出しに使う名前。改行を落として、長さを切る (見出しは 1 行)。 */
export const nameOf = (name: string | undefined): string => {
  const flat = (name ?? '').replace(/\s+/g, ' ').trim();
  return flat === '' ? DEFAULT_NAME : flat.slice(0, LIMITS.nameChars);
};

export function kindOf(kind: string | undefined): Kind | null {
  if (kind === undefined) return null;
  const known = toKind(kind);
  if (known === null) throw new InputError(`知らない種類です: ${kind.slice(0, 20)} (書けるのは ${KIND_SPELLINGS.join(' / ')})`);
  return known;
}

export function langOf(lang: string | undefined): Lang | undefined {
  if (lang === undefined) return undefined;
  if (!isLang(lang)) throw new InputError('lang は ja か en です');
  return lang;
}

/** 言うことに混ぜる名前。空白と引用符を落として、長さを切る。 */
const shownName = (name: string): string => name.replace(/[\s"\\]+/g, ' ').trim().slice(0, LIMITS.nameChars);

/**
 * `files` (名前 → 中身) を `data:` の読み口にする。名前の形はコアが絞る。
 *
 * **`files` が無くても読み口は渡す。** 渡さないと、コアは「この宿主では読めません (CLI か VS Code の拡張で…)」と
 * 言う。ここは `files` で渡せば読める入口なので、それは嘘になる。読み口を渡せばコアは「見つかりません」と言い、
 * こちらは**どの名前を `files` に渡せばよいか**を頭に添える (`lateNotes`。図を読んだ後で分かる)。
 */
function dataOf(files: Readonly<Record<string, string>> | undefined): Pick<Context, 'dataFor' | 'lateNotes'> {
  const given = files ?? {};
  const names = Object.keys(given);
  if (names.length > LIMITS.files) throw new InputError(`files は ${LIMITS.files} 個までです (${names.length} 個あります)`);
  for (const name of names) {
    if (Buffer.byteLength(given[name] ?? '', 'utf8') > LIMITS.fileBytes) {
      throw new InputError(`files の ${name.slice(0, 40)} が大きすぎます (${LIMITS.fileBytes} バイトまで)`);
    }
  }
  const missing = new Set<string>();
  const source = (name: string): string | null => {
    if (Object.hasOwn(given, name)) return given[name] ?? null;
    missing.add(name);
    return null;
  };
  return {
    dataFor: () => source,
    lateNotes: () => [...missing].map((name) =>
      `data: の ${shownName(name)} を受け取っていません。files に「名前 → 中身」で渡すと読みます (files: {"${shownName(name)}": "…中身…"})。`
      + `${names.length === 0 ? '' : ` 受け取った名前: ${names.map(shownName).join(' / ')}`}`),
  };
}

/** `markdown` か、`kind` と `source` の組から文書を作る (`path` は宿主が読む)。 */
export function docOfArgs(args: DocArgs): { readonly doc: Doc; readonly context: Context } {
  const lang = langOf(args.lang);
  const cards = args.cards === undefined ? null : cardsOf(args.cards);
  const context: Context = {
    ...(lang === undefined ? {} : { lang }),
    ...dataOf(args.files),
    ...(cards === null ? {} : { cards: cards.table, notes: cards.notes }),
  };
  const name = nameOf(args.name);

  if (args.markdown !== undefined && args.source !== undefined) {
    throw new InputError('markdown と source は一緒に書けません (Markdown 1 本か、フェンス 1 枚か)');
  }
  if (args.markdown !== undefined) {
    if (args.markdown.length > LIMITS.markdownChars) {
      throw new InputError(`markdown が長すぎます (${LIMITS.markdownChars} 字まで)。文書を分けて渡してください`);
    }
    return { doc: { whole: false, name, markdown: args.markdown }, context };
  }
  if (args.source !== undefined) {
    const kind = kindOf(args.kind);
    if (kind === null) throw new InputError(`source を渡すときは kind も書きます (${KIND_SPELLINGS.join(' / ')})`);
    if (args.source.length > LIMITS.sourceChars) throw new InputError(`source が長すぎます (${LIMITS.sourceChars} 字まで)`);
    return { doc: { whole: true, name, kind, source: args.source }, context };
  }
  throw new InputError('markdown (Markdown 1 本) か、kind と source (フェンス 1 枚の中身) を渡してください');
}
