import type { BoardPart, Connector, NamedChip } from 'fence-kit';
import { boardPartNames, boardSpellingFor, connectorNames, lookupBoardPart, lookupConnector, lookupNamedChip, namedChipTypes } from 'fence-kit';
import { aliasNames } from '../parts/aliases.ts';
import { safeToken } from '../errors.ts';

/** 部品の形。ここに無い種類は描けないので配置時にエラーにする。 */
export type Footprint =
  | { readonly kind: 'two-lead' }
  | { readonly kind: 'three-lead' }
  /**
   * 巻線の端が出ている部品 (変圧器)。**書かれた穴がそのままピン**。足の数は種類で決まる
   * (`transformer` 4・`transformer-ct` 5・`transformer-ct2` 6)。
   */
  | { readonly kind: 'wound'; readonly leads: number }
  /** 溝をまたぐ 4 ピンのスイッチ (6mm 角のタクトスイッチ)。 */
  | { readonly kind: 'switch' }
  | { readonly kind: 'dip'; readonly pins: number }
  /**
   * ピンに名前のある DIP 型 (リレー・フォトカプラ・7 セグ)。**表は fence-kit** で、
   * DIP の位置のうちピンのある所に名前が付く。列の間の穴数は表が決める (52 の docs/66)。
   */
  | { readonly kind: 'named'; readonly chip: NamedChip }
  | { readonly kind: 'sip'; readonly pins: number }
  | { readonly kind: 'board'; readonly board: BoardPart }
  /**
   * USB コネクタ。**書いた穴がそのままピン**で、数は 2 から表の長さまで。
   * ピンの名前は書いた順に表から当てる (表は fence-kit。perfboard と同じもの)。
   */
  | { readonly kind: 'connector'; readonly connector: Connector }
  | { readonly kind: 'device' };

/**
 * 2 ピンの部品。名前は circuit-fence と揃えてある (同じノートで両方のフェンスを
 * 書くときに、頭の中の語彙を 1 つで済ませるため)。
 */
const TWO_LEAD_TYPES = new Set([
  'resistor', 'capacitor', 'led', 'diode', 'buzzer', 'crystal', 'inductor',
  // 抵抗体を円板に固めた部品。値は抵抗なので、キャプションの読み方も抵抗と同じ。
  'photoresistor', 'thermistor', 'thermistor-ntc', 'thermistor-ptc', 'varistor',
  // ダイオードの仲間。実物はどれも同じ形の胴で、カソード帯の位置が意味を持つ。
  'zener', 'schottky', 'photodiode', 'varicap', 'diac',
  // 砲弾型の受光素子。2 ピン (C E) で、先に書いた穴が C (52 の docs/66)。
  'phototransistor',
  // ガラス管・玉に封じた部品。
  'reed', 'fuse', 'lamp',
  // リード付きのフェライトビーズ (perfboard と同じ綴り)。
  'ferrite-bead',
  // 回路図にあって基板に無かった実物 (52 の docs/21 の手順 7)。**電池は
  // ホルダーで数える** — 基板に載るのはホルダーで、電池は差し替えるもの。
  // トグルスイッチは a 接点 (`switch`) と b 接点 (`switch-nc`) で別の品。
  'battery', 'solar', 'speaker', 'mic', 'switch', 'switch-nc',
  // 同軸コネクタ。**ピンは中心導体と GND の 2 本**で書く (実物は GND が 4 本だが、
  // 図とネットリストで意味を持つのは「どこが中心でどこが GND か」の 2 つ)。
  // **基板の縁に載せる横置きは perfboard だけ** — ブレッドボードに縁は無い。
  'sma',
]);
const THREE_LEAD_TYPES = new Set([
  'transistor', 'potentiometer', 'slide-switch', 'thyristor', 'triac',
  // 三端子レギュレータ。**perfboard と同じ綴り**で置けるようにしてある
  // (同じ回路を 2 つのフェンスで書くときに語彙を 1 つで済ませるため)。
  'regulator',
  // 3 ピンの IC (ホール素子・LM35・UM66T など)。ピンの名前は品ごとに違うので
  // 穴に書く (`h9(Vout)`)。姿はトランジスタと同じ (52 の docs/66)。
  'ic3',
]);
/**
 * 巻き物 (変圧器)。**書かれた穴がそのままピン** — 2 ピン・3 ピンと同じ考え方で、
 * 巻線の端が出ている変圧器を、どの穴に挿したかそのまま書く
 * (実物のピンの並びは品によって違い、決め打てない)。
 *
 * 足の数は種類で決まる: `transformer` は 4 本 (1 次 2・2 次 2)、`transformer-ct` は 5 本
 * (2 次に中点)、`transformer-ct2` は 6 本 (両側に中点)。中点タップ付きは**穴を書く順が
 * ピンの名前の順** (`A1 A2 B1 CT B2` / `A1 ACT A2 B1 BCT B2`。回路図と同じ綴り)。
 */
const WOUND_LEADS: Readonly<Record<string, number>> = { transformer: 4, 'transformer-ct': 5, 'transformer-ct2': 6 };
const FOUR_LEAD_TYPES = new Set(Object.keys(WOUND_LEADS));

/**
 * タクトスイッチ。v0.2.0 の `pushbutton` は略記として `button` に畳んでから来る。
 *
 * **a 接点 (`button`) と b 接点 (`button-nc`) は同じ形**。実物も外から見て
 * 見分けが付かず (印字で分かるだけ)、図で描き分けると実物に無い情報になる。
 */
const SWITCH_TYPES = new Set(['button', 'button-nc']);

const DIP_PATTERN = /^dip(\d+)$/;
const DIP_MIN_PINS = 4;
const DIP_MAX_PINS = 40;

const SIP_PATTERN = /^sip(\d+)$/;
// 1 本のヘッダは部品として意味を持たない。上限は dip に合わせる。
const SIP_MIN_PINS = 2;
const SIP_MAX_PINS = 40;

export function lookupFootprint(type: string): Footprint | null {
  if (TWO_LEAD_TYPES.has(type)) return { kind: 'two-lead' };
  if (THREE_LEAD_TYPES.has(type)) return { kind: 'three-lead' };
  if (FOUR_LEAD_TYPES.has(type)) return { kind: 'wound', leads: WOUND_LEADS[type] ?? 4 };
  if (SWITCH_TYPES.has(type)) return { kind: 'switch' };
  if (type === 'device') return { kind: 'device' };

  const board = lookupBoardPart(type);
  if (board) return { kind: 'board', board };

  const connector = lookupConnector(type);
  if (connector) return { kind: 'connector', connector };

  const named = lookupNamedChip(type, null);
  if (named) return { kind: 'named', chip: named };

  const dip = DIP_PATTERN.exec(type);
  if (dip) {
    const pins = Number(dip[1]);
    if (pins >= DIP_MIN_PINS && pins <= DIP_MAX_PINS && pins % 2 === 0) return { kind: 'dip', pins };
  }

  const sip = SIP_PATTERN.exec(type);
  if (sip) {
    const pins = Number(sip[1]);
    // 片側だけの列なので、dip と違って奇数でよい。
    if (pins >= SIP_MIN_PINS && pins <= SIP_MAX_PINS) return { kind: 'sip', pins };
  }

  return null;
}

/**
 * ピンの数が決まっていて、そのまま置ける種類。**`dipN` / `sipN` / ボード / 機器は
 * 入らない** (ピン数や名前を選ばないと置けない)。マップのパレットが引く。
 */
/**
 * パレットに出す**パッケージ物**。`dipN` / `sipN` は数を選べるが、一覧に全部
 * (4〜40) 並べても選べないので、**実物として売られている数**だけ出す。
 * ここに無い数も種類の欄に打てば置ける (文法は今までどおり全部読む)。
 */
const DIP_SIZES: readonly number[] = [4, 6, 8, 14, 16, 18, 20, 24, 28, 40];
const SIP_SIZES: readonly number[] = [2, 3, 4, 5, 6, 8, 10, 20, 40];

/** アンカー 1 つで置く形 (`種類 穴` と書く)。マップからは 1 クリックで置ける。 */
export const packageTypes = (): readonly string[] => [
  ...DIP_SIZES.map((pins) => `dip${pins}`),
  ...SIP_SIZES.map((pins) => `sip${pins}`),
  ...boardPartNames(),
  ...namedChipTypes(),
];

export const placeableTypes = (): readonly string[] => [
  ...TWO_LEAD_TYPES, ...THREE_LEAD_TYPES, ...FOUR_LEAD_TYPES, ...SWITCH_TYPES, ...connectorNames(), ...packageTypes(),
];

export const knownPartTypes = (): readonly string[] => [
  ...TWO_LEAD_TYPES,
  ...THREE_LEAD_TYPES,
  ...FOUR_LEAD_TYPES,
  ...SWITCH_TYPES,
  ...connectorNames(),
  'dipN',
  'sipN',
  ...boardPartNames(),
  ...namedChipTypes(),
  'device',
];

/**
 * 知らない種類だったときの案内。**種類が 30 を超えたので全部並べても読めない**ので、
 * 書き間違いに見えるものは候補を 1 つだけ返す (circuit-fence と同じ手口)。
 *
 * ピン数だけが範囲外の `dip9` に「dipN のことですか」と返しても直す手がかりに
 * ならないので、そこは範囲そのものを言う。
 */
export function describeUnknownType(type: string): string {
  // 回路図の種類なら、一覧より先に基板の図での書き方を言う。
  const other = boardSpellingFor(type);
  if (other !== null) return other;

  // `capacitor/` や `/ceramic` は書きかけ。パーサは姿に割らずに丸ごと渡してくるので、
  // 全部の種類を並べるより、書き方そのものを見せたほうが直る。
  if (type.includes('/')) return '姿は「種類/姿」の形で書きます (例: capacitor/ceramic)';

  const dip = DIP_PATTERN.exec(type);
  if (dip) return `dip のピン数は ${DIP_MIN_PINS}〜${DIP_MAX_PINS} の偶数です`;

  const sip = SIP_PATTERN.exec(type);
  if (sip) return `sip のピン数は ${SIP_MIN_PINS}〜${SIP_MAX_PINS} です`;

  const near = closestPartType(type);
  if (near) return `${near} のことですか?`;
  return `使えるのは ${knownPartTypes().join(', ')}`;
}

/**
 * 書き間違いの候補。**略記も候補に入れる**: 打てば通る綴りなので、
 * `pushbuton` には `pushbutton` を返すのが一番近い直し方になる。
 */
export function closestPartType(wanted: string): string | null {
  const budget = editBudget(wanted);
  if (budget === 0) return null;

  let best: string | null = null;
  let bestDistance = budget + 1;
  for (const candidate of [...knownPartTypes(), ...aliasNames()]) {
    const distance = editDistance(wanted.toLowerCase(), candidate.toLowerCase(), bestDistance);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best === null ? null : safeToken(best);
}

/**
 * 何文字までの違いを「書き間違い」と見なすか。短い綴りに広い許容を与えると、
 * 無関係な名前 (`x` → `r`) を自信たっぷりに勧めてしまう。
 */
function editBudget(wanted: string): number {
  if (wanted.length <= 3) return 0;
  return wanted.length <= 6 ? 1 : 2;
}

/** レーベンシュタイン距離。`limit` を超えると分かった時点で打ち切る。 */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) >= limit) return limit;

  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        (previous[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      row.push(value);
      best = Math.min(best, value);
    }
    if (best >= limit) return limit;
    previous = row;
  }
  return previous[b.length] ?? limit;
}
