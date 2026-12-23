import type { DatabaseSync } from 'node:sqlite';

/**
 * `node:sqlite` を読む所はここだけ (52 の docs/194 の決め 14)。まだ試験的な API なので、変わったらここだけ直す。
 * 無い Node (22.12 以前と、古い VS Code) では、**検索だけ**を断る — 描くのには要らない。
 */
export type Sqlite = { readonly open: (path: string, readOnly: boolean) => DatabaseSync };

export class NoSqliteError extends Error {}

export function sqlite(): Sqlite {
  const emit = process.emitWarning;
  try {
    // 読み込むと「試験的な機能」の警告が標準エラーに出る。探すたびに出ても使う人には何もできないので、この間だけ止める。
    process.emitWarning = () => undefined;
    const found = typeof process.getBuiltinModule === 'function' ? process.getBuiltinModule('node:sqlite') : undefined;
    if (found === undefined) throw new Error('node:sqlite がありません');
    return { open: (path, readOnly) => new found.DatabaseSync(path, { readOnly }) };
  } catch {
    throw new NoSqliteError(`記号を探すには Node 22.13 以降 (VS Code なら新しい版) が要ります (今は Node ${process.versions.node})。描くのには要りません`);
  } finally {
    process.emitWarning = emit;
  }
}
