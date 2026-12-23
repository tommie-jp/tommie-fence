import { termsOf } from './japanese.ts';

/** 探した結果の 1 個。`ref` をそのまま図に書ける (`U1: kicad 5,4 <ref>`)。 */
export type SearchHit = {
  readonly ref: string;
  readonly description: string;
  readonly footprint: string;
  readonly datasheet: string;
  readonly pins: number;
  readonly units: number;
  /** 内蔵の記号 (何も写さなくても描け、ピンの名前もデータシートで確かめてある)。 */
  readonly bundled: boolean;
  /** 部品 ID の頭文字 (`U1` の `U`)。 */
  readonly prefix: string;
};

export type SearchOptions = {
  readonly limit?: number;
  /** ピンの本数で絞る。 */
  readonly pins?: number;
  /** ライブラリの名前で絞る (`Timer`。大文字と小文字は見ない)。 */
  readonly library?: string;
};

/** 問い合わせ 1 組。`count` は当たった数、`rows` は先頭の `limit` 個。値の並びは `rows` だけ、最後に limit が付く。 */
export type SearchPlan =
  | { readonly ok: true; readonly count: string; readonly rows: string; readonly values: readonly (string | number)[]; readonly order: readonly (string | number)[] }
  | { readonly ok: false; readonly error: string };

export const MAX_HITS = 100;
const DEFAULT_HITS = 20;
const MAX_QUERY = 200;
const MAX_GROUPS = 8;
/** トリグラムの索引が当てられる字数。これより短い語は `LIKE` で全部の行を見る。 */
const TRIGRAM = 3;

const FIELDS = ['name', 'description', 'keywords', 'pin_names'] as const;

const like = (word: string): string => `%${word.replace(/[\\%_]/g, '\\$&')}%`;
const quoted = (word: string): string => `"${word.replaceAll('"', '""')}"`;
const lengthOf = (word: string): number => [...word].length;

/**
 * 探す言葉から問い合わせを組む。**言葉は全部に当たる物だけ** (AND)。訳語が複数ある日本語は、どれかに当たればよい (OR)。
 * 並びは、名前がそのまま → 内蔵の記号 → (数字のある語なら) 名前の頭・途中 → 説明の順位 (bm25)。
 * 同じなら短い名前、参照の順で、いつも同じ結果にする。
 */
export function searchPlan(query: string, options: SearchOptions = {}): SearchPlan {
  if (query.length > MAX_QUERY) return { ok: false, error: `探す言葉が長すぎます (${MAX_QUERY} 字まで)` };
  // 制御文字は探す字にならない (NUL は SQLite の字の途中切れにもなる)。
  const { groups, named, unknown } = termsOf(query.replace(/\p{Cc}/gu, ' '));
  if (unknown.length > 0) {
    return { ok: false, error: `「${unknown.join('」「')}」は訳語の表に無い日本語です。KiCad の説明は英語なので、英語 (temperature sensor など) か型番で探します` };
  }
  if (groups.length === 0) return { ok: false, error: '探す言葉を書きます (型番の一部・英語の説明・ピンの名前。例: 555、low dropout、SDA SCL)' };
  if (groups.length > MAX_GROUPS) return { ok: false, error: `探す言葉が多すぎます (${MAX_GROUPS} 語まで)` };

  const long = groups.filter((group) => group.every((word) => lengthOf(word) >= TRIGRAM));
  const short = groups.filter((group) => !long.includes(group));
  const where: string[] = [];
  const values: (string | number)[] = [];
  if (long.length > 0) {
    where.push('fts MATCH ?');
    values.push(long.map((group) => `(${group.map(quoted).join(' OR ')})`).join(' AND '));
  }
  for (const group of short) {
    where.push(`(${group.flatMap(() => FIELDS.map((field) => `sym.${field} LIKE ? ESCAPE '\\'`)).join(' OR ')})`);
    values.push(...group.flatMap((word) => FIELDS.map(() => like(word))));
  }
  if (options.pins !== undefined) {
    where.push('sym.pins = ?');
    values.push(options.pins);
  }
  if (options.library !== undefined) {
    where.push('sym.library = ? COLLATE NOCASE');
    values.push(options.library);
  }
  const from = `FROM sym${long.length > 0 ? ' JOIN fts ON fts.rowid = sym.id' : ''} WHERE ${where.join(' AND ')}`;
  const model = named !== null && /\d/.test(named) ? like(named) : null;
  const limit = Math.max(1, Math.min(MAX_HITS, Math.trunc(options.limit ?? DEFAULT_HITS)));
  return {
    ok: true,
    count: `SELECT count(*) AS n ${from}`,
    rows: `SELECT sym.ref, sym.description, sym.footprint, sym.datasheet, sym.pins, sym.units, sym.common, sym.prefix ${from}
ORDER BY sym.name = ? COLLATE NOCASE DESC, sym.common DESC,${model === null ? '' : " CASE WHEN sym.name LIKE ? ESCAPE '\\' THEN 0 WHEN sym.name LIKE ? ESCAPE '\\' THEN 1 ELSE 2 END,"}
  ${long.length > 0 ? 'round(bm25(fts, 4.0, 2.0, 2.0, 1.0), 6), ' : ''}length(sym.name), sym.ref
LIMIT ?`,
    values,
    order: [named ?? '', ...(model === null ? [] : [model.slice(1), model]), limit],
  };
}

export type SearchResult = { readonly total: number; readonly hits: readonly SearchHit[] };
/** SQL を 1 つ走らせて、列の名前つきの行を返す口 (`node:sqlite` と sqlite-wasm の違いはここだけ)。 */
export type Ask = (sql: string, values: readonly (string | number)[]) => readonly Readonly<Record<string, unknown>>[];

/** 探す。言葉が読めないときは理由。 */
export function searchWith(ask: Ask, query: string, options?: SearchOptions): SearchResult | string {
  const plan = searchPlan(query, options);
  if (!plan.ok) return plan.error;
  const total = Number(ask(plan.count, plan.values)[0]?.['n'] ?? 0);
  return { total, hits: total === 0 ? [] : ask(plan.rows, [...plan.values, ...plan.order]).map(hitOf) };
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** SQLite の 1 行 (列の名前つき) を結果の形にする。 */
const hitOf = (row: Readonly<Record<string, unknown>>): SearchHit => ({
  ref: text(row['ref']), description: text(row['description']), footprint: text(row['footprint']), datasheet: text(row['datasheet']),
  pins: Number(row['pins']), units: Number(row['units']), bundled: Number(row['common']) === 1, prefix: text(row['prefix']),
});
