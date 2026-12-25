import { haystackOf, hitsAny, soughtOf, squeeze } from './words.ts';
import type { Sought } from './words.ts';

/** 型番か言葉で、部品の表の行を探す。 */
export type Searched<T> = {
  readonly rows: readonly T[];
  /** 型番の頭か末尾の字を落として引いたときの、落とす前と後 (`NE555P…` の `P`)。 */
  readonly near: { readonly asked: string; readonly model: string } | null;
  /** どの行にも無いので、外して探した言葉 (`dual low-cost op amp` の `low-cost`)。型番らしい言葉は外さない。 */
  readonly dropped: readonly string[];
  /** 型番がそのまま当たったか。 */
  readonly exact: boolean;
};

const EMPTY = haystackOf('');

type Row = { readonly models: readonly string[]; readonly table: string };

/** 部品を探すときに、有っても無くても同じ言葉。 */
const NOISE = /^(?:ic|chip|part|parts|component|components|module|pinout|pins?|package|datasheet|data|sheet|dip|to-?92|raspberry|pi|ピン|ピン配置|ピンの並び|配置|データシート|部品|型番|モジュール)$/u;

const LOGIC = /^(?:nand|nor|and|or|xor|xnor|not)$/;

/** 74 シリーズのほかの族。DIP のピンの並びは、番号が同じなら族によらない。 */
const FAMILY = /^74(?:ls|hct|ac|act|als|as|f|s|ahc|ahct|lvc|lv|vhc)?(?=\d{2})/;

/** メーカーの頭の字。74 シリーズの前にだけ付く物と、どこにでも付く物を分けない (型番の表に当たったときだけ使う)。 */
const MAKERS = /^(?:sn|cd|mc|tc|hd|mm|dm|ti|st|on|ua|l|lm|ne|sa|se|m)(?=\d)/;
/** パッケージ・hFE の組・温度の範囲・巻き。字だけ (数が続く物は別の型番)。 */
const TAIL = /^[a-z]{1,4}$/;
/** `L` で始まる末尾は、胴の小さい別の品 (LM317L) で、ピンの並びが違う。 */
const OTHER_BODY = /^l/;

/** 電圧・電流・電力などの値 (`5V regulator` の `5v`)。型番ではないので、表に無ければ外してよい。 */
const RATING = /^[+\-±]?\d+(?:\.\d+)?(?:[munpk]?(?:v|a|w|hz|f|h)|vdc|vac|ohms?|[kmg]hz|[km]?ω|bits?|ビット|%)$/u;

const keysOf = ({ models }: Row): string[] => models.map(squeeze);

/** 表に無い綴りの型番を、頭と末尾の字を落として引く。いちばん長く合う型番を取る。 */
function nearest<T extends Row>(rows: readonly T[], asked: string): { readonly row: T; readonly model: string } | null {
  const key = squeeze(asked);
  if (!/\d/.test(key)) return null;
  const spellings = [key, key.replace(MAKERS, ''), key.replace(MAKERS, '').replace(FAMILY, '74hc'), ...(/^[a-dfjk]\d{2,4}/.test(key) ? [`2s${key}`] : [])];
  const found = rows.flatMap((row) => row.models.flatMap((model) => spellings.flatMap((spelling) => {
    const base = squeeze(model);
    const tail = spelling.slice(base.length);
    const isNear = /\d/.test(base) && base.length >= 4 && spelling.startsWith(base) && (tail === '' || (TAIL.test(tail) && !OTHER_BODY.test(tail)));
    return isNear ? [{ row, model, size: base.length }] : [];
  })));
  return found.reduce<(typeof found)[number] | null>((best, one) => (best === null || one.size > best.size ? one : best), null);
}

const inSomeModel = (row: Row, sought: Sought): boolean => sought.some((word) => /\d/.test(word) && keysOf(row).some((key) => key.includes(squeeze(word))));

/** `NE 555` のように、型番を空白で分けて書いた言葉。隣どうしをつないだ綴りも見る。 */
const joined = (query: string): string[] => {
  const words = query.normalize('NFKC').split(/\s+/).filter((word) => word !== '' && !NOISE.test(word.toLowerCase()));
  return [words.join(''), ...words, ...words.slice(1).map((word, at) => `${words[at]}${word}`)].filter((word) => /\d/.test(word) || words.length === 1);
};

export function searchParts<T extends Row>(rows: readonly T[], query: string, textOf: (row: T) => string): Searched<T> {
  const said = soughtOf(query);
  // 論理ゲートの表には「ゲート」と書いていない (`2 入力 NAND ×4`)。
  const isGate = said.some(([word = '']) => LOGIC.test(word));
  const plain = said.filter(([word = '']) => !NOISE.test(word) && !(isGate && /^(?:gate|ゲート)s?$/.test(word)));
  const words = plain.length === 0 ? said : plain;
  const models = joined(query);
  const isExact = (row: T): boolean => models.some((model) => keysOf(row).includes(squeeze(model)));
  const hays = new Map(rows.map((row) => [row, haystackOf(textOf(row))] as const));
  const has = (row: T, word: Sought): boolean => inSomeModel(row, word) || hitsAny(hays.get(row) ?? EMPTY, word);
  const matching = (wanted: readonly Sought[]): T[] => (wanted.length === 0 ? [] : rows.filter((row) => !exact.includes(row) && wanted.every((word) => has(row, word))));
  // 型番がそのまま当たった行を先に (7805 で L7805CV の行も当たるが、まず 7805 そのものを見せる)。
  const exact = rows.filter(isExact);
  const loose = matching(words);
  if (exact.length + loose.length > 0) return { rows: [...exact, ...loose], near: null, dropped: [], exact: exact.length > 0 };
  for (const model of models) {
    const found = nearest(rows, model);
    if (found !== null) return { rows: [found.row], near: { asked: model, model: found.model }, dropped: [], exact: false };
  }
  const known = words.filter((word) => (/\d/.test(word[0] ?? '') && !RATING.test(word[0] ?? '')) || rows.some((row) => has(row, word)));
  // 値は、ほかの部品の行に出てくることもある (`5V` はレベル変換にある)。それで空振りになるなら、値も外す。
  const kept = [known, known.filter(([word = '']) => !RATING.test(word))].find((some) => matching(some).length > 0);
  if (kept === undefined) return { rows: [], near: null, dropped: [], exact: false };
  return { rows: matching(kept), near: null, dropped: words.filter((word) => !kept.includes(word)).map(([word = '']) => word), exact: false };
}
