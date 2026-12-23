/**
 * 索引の表。`node:sqlite` で作り、`node:sqlite` と sqlite-wasm の両方で引くので、SQL は 1 組だけ持つ。
 * 全文索引はトリグラム — 型番の途中 (`555`) が当たる。`fts` は `sym` の字を借りる (同じ字を 2 度持たない)。
 */

/** 表の形の版。変えたら上げる (古い索引は作り直しを頼む)。 */
export const INDEX_VERSION = 1;

export const SCHEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE sym (
  id INTEGER PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  library TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  keywords TEXT NOT NULL,
  pin_names TEXT NOT NULL,
  footprint TEXT NOT NULL,
  datasheet TEXT NOT NULL,
  pins INTEGER NOT NULL,
  units INTEGER NOT NULL,
  common INTEGER NOT NULL,
  prefix TEXT NOT NULL
);
CREATE VIRTUAL TABLE fts USING fts5(name, description, keywords, pin_names, content='sym', content_rowid='id', tokenize='trigram');
`;

/** `IndexRow` の並びで値を渡す。 */
export const INSERT = `INSERT INTO sym (ref, library, name, description, keywords, pin_names, footprint, datasheet, pins, units, common, prefix)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
