/**
 * KiCad の記号を言葉から探す索引 (52 の docs/197 の期 C)。**この入口は Node も DOM も使わない** — 索引の形・
 * 問い合わせの組み立て・日本語の訳語だけ。SQLite を開くのは `./node` (`node:sqlite`) と、playground の sqlite-wasm。
 *
 * **描く経路はここを通らない。** 図の本文に残るのは完全な参照 (`Timer/NE555P`) で、描くときは写しを直に読む。
 */
export { rowOfSymbol } from './row.ts';
export type { IndexRow } from './row.ts';
export { INDEX_VERSION, INSERT, SCHEMA } from './schema.ts';
export { kicadRefsIn } from './refs.ts';
export { MAX_HITS, searchPlan, searchWith } from './search.ts';
export type { Ask, SearchHit, SearchOptions, SearchPlan, SearchResult } from './search.ts';
export { termsOf } from './japanese.ts';
