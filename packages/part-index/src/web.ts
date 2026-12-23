import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm';
import { INDEX_VERSION } from './schema.ts';
import { searchWith } from './search.ts';
import type { Ask, SearchOptions, SearchResult } from './search.ts';

/**
 * 索引をブラウザで引く (52 の docs/197 の段 C5)。Node で作った索引のファイルを、公式の sqlite-wasm でメモリの上に開く。
 * **`sql.js` は使えない** (標準のビルドに全文検索 FTS5 が無い)。WASM を読み込むのは呼ぶ側 (探すときだけ)。
 */
export type WebIndex = {
  readonly symbols: number;
  readonly search: (query: string, options?: SearchOptions) => SearchResult | string;
  readonly close: () => void;
};

export function openWebIndex(sqlite3: Sqlite3Static, bytes: Uint8Array): WebIndex {
  const db = new sqlite3.oo1.DB(':memory:');
  try {
    const { capi, wasm } = sqlite3;
    const memory = wasm.allocFromTypedArray(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    // メモリは SQLite に渡す (閉じるときに SQLite が放す)。読むだけで、大きくはしない。
    db.checkRc(capi.sqlite3_deserialize(db, 'main', memory, bytes.byteLength, bytes.byteLength, capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_READONLY));
    const ask: Ask = (sql, values) => db.selectObjects(sql, [...values]);
    const facts = Object.fromEntries(ask('SELECT key, value FROM meta', []).map((row) => [String(row['key']), String(row['value'])]));
    if (facts['version'] !== String(INDEX_VERSION)) throw new Error('索引の形が違います');
    return { symbols: Number(facts['symbols']), search: (query, options) => searchWith(ask, query, options), close: () => db.close() };
  } catch (error) {
    db.close();
    throw error;
  }
}
