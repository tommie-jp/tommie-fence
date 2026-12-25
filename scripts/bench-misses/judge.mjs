// 壊した図と元の図の `fence_check` の答えを比べ、「気づいたか」を決める (純関数)。

/** 壊し方。`isTold: false` は、意図を知らないと誤りと言えない物 (見逃しに数えない)。 */
export const HOWS = {
  'cut-loose': { isTold: true, about: '線を抜いて、ピンの相手が無くなった' },
  'cut-other': { isTold: false, about: '線を抜いたが、相手の無いピンは無い' },
  'nudge-loose': { isTold: true, about: '線の端を 1 つずらして、ピンの相手が無くなった' },
  'nudge-other': { isTold: false, about: '線の端を 1 つずらして、別の回路になった' },
  flip: { isTold: true, about: 'LED を逆向きにした' },
  short: { isTold: true, about: '部品の両端を線でつないだ' },
  supply: { isTold: true, about: '電源の + と GND を線でつないだ' },
  value: { isTold: false, about: '抵抗の値を 100 倍にした' },
};

/** ネットの中身。名前の付いた点やレール (`GND` `-t`) も、ピンの相手に数える。番号だけの名前 (`N1`) は、図を直すと変わるので見ない。 */
const membersOf = ({ name, refs }) => (/^N\d+$/.test(name) ? refs : [...refs, `@${name}`]);

/** 番号の名前を外した、ピンの分かれ方。 */
const groupsOf = (netlist) => netlist.map((net) => membersOf(net).sort().join(' ')).sort().join('\n');

/** 相手のいるピンの一覧。1 本だけのネットと、どのネットにも居ないピンは入らない。 */
const heldOf = (netlist) => new Set(netlist.filter((net) => membersOf(net).length > 1).flatMap(({ refs }) => refs));

/**
 * 組んでも動かない・読めないと言う欄。見た目の `tips` と字の重なり `labels` は、つなぎ間違いに気づいたことにしない。
 * 相手の無いピンの一覧 `lone` も入れない。「使わないピンなら、このままで構いません」と並べるだけで、誤りとは言っていない。
 */
const FIELDS = ['errors', 'notices', 'erc', 'doubts'];

/** 欄は `notices` でも、見た目だけの話。 */
const LOOKS = /斜めに入ります/;

/** 行番号と、番号だけのネットの名前 (`N3`) は、線を抜くとずれるので外す。 */
const plain = (entry) => entry.replaceAll(/\d+ ?行目?|行 ?\d+|:\d+(?=[: ])/g, '#').replaceAll(/ネット N\d+/g, 'ネット N#');

export const saidOf = (figure) => FIELDS.flatMap((field) => figure[field].filter((entry) => !LOOKS.test(entry)).map((entry) => `${field}: ${plain(entry)}`));

/** 元の図では言わなかったこと。同じ文面は、増えた分だけを数える。 */
export function newlySaid(base, broken) {
  const left = saidOf(base);
  return saidOf(broken).filter((entry) => {
    const at = left.indexOf(entry);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
}

/** 相手の居なくなったピンの一覧。 */
const loosenedOf = (base, broken) => {
  const held = heldOf(broken.netlist);
  return [...heldOf(base.netlist)].filter((ref) => !held.has(ref));
};

const word = (name) => new RegExp(`(?<![\\w.])${name.replaceAll(/[^\w]/g, '\\$&')}(?![\\w])`);

/**
 * 壊した 1 枚の答え。元と同じ回路のまま (並んだ線の片方を抜いたなど) なら null。
 * - `isCaught`: 元の図では言わなかったことを言ったか
 * - `isPlaced`: 言ったことに、壊した部品の名前か番地 (`marks`) が出てくるか
 */
export function judge(base, broken, how, marks = []) {
  const isSame = groupsOf(base.netlist) === groupsOf(broken.netlist);
  if (isSame && how !== 'value' && broken.errors.length === 0) return null;
  const said = newlySaid(base, broken);
  const loosened = loosenedOf(base, broken);
  const kind = how === 'cut' || how === 'nudge' ? `${how}-${broken.errors.length > 0 || loosened.length > 0 ? 'loose' : 'other'}` : how;
  const names = [...marks, ...loosened.map((ref) => ref.split('.')[0])];
  return { kind, isCaught: said.length > 0, isPlaced: said.some((entry) => names.some((name) => word(name).test(entry))), said };
}

/** 壊し方ごとの数。 */
export const tallyOf = (results) => Object.fromEntries(Object.keys(HOWS).map((kind) => {
  const own = results.filter((one) => one.kind === kind);
  return [kind, { all: own.length, caught: own.filter(({ isCaught }) => isCaught).length, placed: own.filter(({ isPlaced }) => isPlaced).length }];
}));

/** 満点の内訳。 */
export const FULL = { found: 70, quiet: 20, placed: 10 };

/** この数より少ない壊し方は、1 枚の当たり外れで点が動くので、点に入れない。 */
export const LEAST = 5;

/**
 * 100 点満点の点。
 * - 気づく (70): **壊し方ごとの割合の平均**。数の多い壊し方だけで点が決まらないようにする
 * - 黙っている (20): 正しい図のうち、文句を言わなかった割合
 * - 場所を言う (10): 気づいた物のうち、壊した部品か番地を言った割合
 */
export function scoreOf({ figures, warned, tally }) {
  const told = Object.entries(tally).filter(([kind, { all }]) => HOWS[kind].isTold && all >= LEAST).map(([, count]) => count);
  if (figures === 0 || told.length === 0) return null;
  const caught = told.reduce((sum, one) => sum + one.caught, 0);
  const found = FULL.found * told.reduce((sum, one) => sum + one.caught / one.all, 0) / told.length;
  const quiet = FULL.quiet * (figures - warned) / figures;
  const placed = caught === 0 ? 0 : FULL.placed * told.reduce((sum, one) => sum + one.placed, 0) / caught;
  return { found, quiet, placed, total: found + quiet + placed };
}
