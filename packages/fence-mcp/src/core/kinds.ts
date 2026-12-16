/**
 * どのフェンスか。**9 つ**。道具の引数と結果に現れる綴りはここで決める。
 *
 * playground の `kinds.ts` と同じ並び・同じ綴り (種類は長い綴り、フェンスに書く字は短い綴り)。
 * 写しを持つのは、playground がページ専用のパッケージで出口を持たないため。3 つ目の使い手が
 * 出たら fence-kit へ引き上げる (直下の CLAUDE.md: 先回りして共通化しない)。
 */
export const KINDS = ['circuit', 'breadboard', 'perfboard', 'copper', 'vna', 'scope', 'spectrum', 'graph', 'logic'] as const;

export type Kind = (typeof KINDS)[number];

/** 正でない綴りと、その指し先 (フェンスに書く短い綴り)。 */
const ALSO: Readonly<Record<string, Kind>> = { bread: 'breadboard', perf: 'perfboard' };

/** 道具の引数に書ける綴り (正の綴りと短い綴り)。 */
export const KIND_SPELLINGS = [...KINDS, 'bread', 'perf'] as const;

/** 外から来た字を種類に直す。読めなければ null。 */
export const toKind = (value: unknown): Kind | null => {
  if (typeof value !== 'string') return null;
  if ((KINDS as readonly string[]).includes(value)) return value as Kind;
  return Object.hasOwn(ALSO, value) ? ALSO[value] ?? null : null;
};

/** フェンスに書く綴り (` ```perf `)。 */
export const FENCE_NAME: Readonly<Record<Kind, string>> = {
  circuit: 'circuit',
  breadboard: 'bread',
  perfboard: 'perf',
  copper: 'copper',
  vna: 'vna',
  scope: 'scope',
  spectrum: 'spectrum',
  graph: 'graph',
  logic: 'logic',
};

/** その図の呼び名。 */
export const KIND_READING: Readonly<Record<Kind, string>> = {
  circuit: '回路図',
  breadboard: 'ブレッドボード図',
  perfboard: 'ユニバーサル基板の実体配線図',
  copper: '銅張り基板図',
  vna: 'VNA の画面',
  scope: 'オシロスコープの画面',
  spectrum: 'スペクトラムアナライザの画面',
  graph: 'グラフ',
  logic: 'ロジックアナライザの画面',
};

/** そのフェンスのパッケージ名。 */
export const packageOf = (kind: Kind): string => `${kind}-fence`;
