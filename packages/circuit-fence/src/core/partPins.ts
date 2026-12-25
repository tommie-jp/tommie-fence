/**
 * 部品の種類の表 (parts.ts) が使う、ピンの名前 (`*_PINS`) と、ピンの出る辺 (`*_SIDE` は中心線に乗る物、`*_ROW` は辺に並ぶ物)。
 */

/** バイポーラトランジスタ。短い名前は回路図の慣習どおり。 */
export const BJT_PINS = {
  b: 'base', base: 'base',
  c: 'collector', collector: 'collector',
  e: 'emitter', emitter: 'emitter',
} as const;

/** MOSFET。 */
export const FET_PINS = {
  g: 'gate', gate: 'gate',
  d: 'drain', drain: 'drain',
  s: 'source', source: 'source',
} as const;

/**
 * 3 ピンの能動素子の中心線。制御端子は横、あとの 2 本は縦に出る。
 * BJT・FET・IGBT で同じ形 (実機の図で確かめた)。
 */
export const BJT_SIDE = { base: 'left', collector: 'top', emitter: 'bottom' } as const;
export const FET_SIDE = { gate: 'left', drain: 'top', source: 'bottom' } as const;
export const IGBT_SIDE = { gate: 'left', collector: 'top', emitter: 'bottom' } as const;

/**
 * p 型 (pnp・p チャネル) は**上下が逆**。circuitikz が記号ごと裏返して描くので、
 * コレクタ / ドレインが下、エミッタ / ソースが上に出る
 * (実機の図で 12 種を 1 つずつ確かめた。実機で「S に配線したのに図では上の
 * 接続点につながっている」と言われて見つけた)。
 */
export const BJT_SIDE_P = { base: 'left', collector: 'bottom', emitter: 'top' } as const;
export const FET_SIDE_P = { gate: 'left', drain: 'bottom', source: 'top' } as const;
export const IGBT_SIDE_P = { gate: 'left', collector: 'bottom', emitter: 'top' } as const;

/** オペアンプ。circuitikz のアンカーがそのまま記号になっている。 */
export const AMP_PINS = { '+': '+', '-': '-', out: 'out' } as const;

/** 出口だけが横の中心線に出る。± は三角形の縁の、中心から外れた高さ。 */
export const AMP_SIDE = { out: 'right' } as const;

/** その ± の出どころ。左の辺に、図と同じで `-` が上。 */
export const AMP_ROW = { '-': 'left', '+': 'left' } as const;

/** IGBT。制御端子はゲートだが、あとの 2 本はバイポーラと同じ呼び名。 */
export const IGBT_PINS = {
  g: 'gate', gate: 'gate',
  c: 'collector', collector: 'collector',
  e: 'emitter', emitter: 'emitter',
} as const;

/** 入力 2 本のロジックゲート。番号でも `a` `b` でも呼べる。 */
export const GATE2_PINS = {
  '1': 'in 1', in1: 'in 1', a: 'in 1',
  '2': 'in 2', in2: 'in 2', b: 'in 2',
  out: 'out', y: 'out',
} as const;

/** 入力 1 本のロジックゲート (`not` / `buffer`)。 */
export const GATE1_PINS = { in: 'in', a: 'in', out: 'out', y: 'out' } as const;

/** 2 入力ゲートは出口だけが中心線。入力 2 本は上下に振り分けられている。 */
export const GATE2_SIDE = { out: 'right' } as const;

/** その入力 2 本の出どころ。左の辺に上から 1・2 の順。 */
export const GATE2_ROW = { 'in 1': 'left', 'in 2': 'left' } as const;

/** 1 入力ゲートは入口も出口も中心線に乗る。 */
export const GATE1_SIDE = { in: 'left', out: 'right' } as const;

/** 切り替えスイッチ。共通が `in`、行き先が 2 つ。 */
export const SPDT_PINS = {
  in: 'in', c: 'in', com: 'in',
  '1': 'out 1', out1: 'out 1',
  '2': 'out 2', out2: 'out 2',
} as const;

/** 共通の端だけが中心線。行き先 2 つは上下に振り分けられている。 */
export const SPDT_SIDE = { in: 'left' } as const;

/** その行き先 2 つの出どころ。右の辺に上から 1・2 の順。 */
export const SPDT_ROW = { 'out 1': 'right', 'out 2': 'right' } as const;

/** ポテンショメータの 3 本目。2 端子の記号にアンカーが 1 つ生えている。 */
export const WIPER_PINS = { w: 'wiper', wiper: 'wiper' } as const;

/** サイリスタ・トライアックの引き金。こちらも 2 端子 + アンカー 1 つ。 */
export const GATE_PINS = { g: 'gate', gate: 'gate' } as const;

/** トランスは 1 次が A、2 次が B。 */
export const TRANSFORMER_PINS = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2' } as const;

/** 巻線の端の出どころ。1 次が左の辺、2 次が右の辺。どちらも上から 1・2 の順。 */
export const TRANSFORMER_ROW = { A1: 'left', A2: 'left', B1: 'right', B2: 'right' } as const;

/**
 * 中点タップ付きのトランス。ピンは巻線の端 1・(中点)・端 2 の順で、1 次が左の辺、2 次が右の辺。
 * `transformer-ct` は 2 次だけ、`transformer-ct2` は両側に中点がある。
 */
export const TAPPED_PINS_SECONDARY = { a1: 'A1', a2: 'A2', b1: 'B1', ct: 'CT', b2: 'B2' } as const;
export const TAPPED_ROW_SECONDARY = { A1: 'left', A2: 'left', B1: 'right', CT: 'right', B2: 'right' } as const;
export const TAPPED_PINS_BOTH = { a1: 'A1', act: 'ACT', a2: 'A2', b1: 'B1', bct: 'BCT', b2: 'B2' } as const;
export const TAPPED_ROW_BOTH = {
  A1: 'left', ACT: 'left', A2: 'left', B1: 'right', BCT: 'right', B2: 'right',
} as const;
