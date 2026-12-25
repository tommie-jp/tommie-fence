/** 1 回の頼みで回す量の上限。**回す前に数えて断る。** */
export const SIM_LIMITS = {
  /** 1 回の計算で記録する点の数。 */
  points: 500_000,
  /** 時間波形の計算の歩数 (記録の始めより前も数える)。測ると、小さな回路で 10 秒に 430 万歩ほど。越える物は、回しても時間切れになる。 */
  steps: 4_000_000,
  /** 結果の数の個数 (点の数 × 結果の本数。`ac` は複素数なので 2 倍)。返ってきた結果にも掛ける。 */
  values: 3_000_000,
  /** 素子の数。 */
  elements: 300,
  /** ネットリストの字数。折れ点を並べた電源 (方形波・三角波の `PWL`) を何十個も書くと、小さな図から数 MB になる。 */
  deckChars: 400_000,
  /** 値の組の数と、組にする部品の数。 */
  combos: 64,
  sweepParts: 4,
  /** 1 回の頼み全体の時間。 */
  totalMs: 10_000,
} as const;
export type SimLimits = { readonly [Key in keyof typeof SIM_LIMITS]: number };
