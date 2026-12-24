/** 1 回の頼みで回す量の上限。**回す前に数えて断る。** */
export const SIM_LIMITS = {
  /** 1 回の計算の点の数。 */
  points: 100_000,
  /** 結果の数の個数 (点の数 × 結果の本数。`ac` は複素数なので 2 倍)。返ってきた結果にも掛ける。 */
  values: 3_000_000,
  /** 素子の数。 */
  elements: 300,
  /** 値の組の数と、組にする部品の数。 */
  combos: 64,
  sweepParts: 4,
  /** 1 回の頼み全体の時間。 */
  totalMs: 10_000,
} as const;
export type SimLimits = { readonly [Key in keyof typeof SIM_LIMITS]: number };
