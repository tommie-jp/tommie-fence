import { splitValue } from 'fence-kit';
import { PART_NAMES, coilMateOf, lookupPartType } from './parts.ts';
import type { PartTypeName } from './parts.ts';
import { SI_OHM } from './texUnits.ts';

/**
 * 値の数の読み方 (直下の CLAUDE.md の文法の方針 1「黙って別の意味に読まない」)。
 *
 * **素の数を受けるのは単位が 1 つに決まる所だけ** — 抵抗の仲間・スピーカー・イヤホンの Ω、電圧源の V。
 * 容量・インダクタンス・周波数・電流は接頭辞 (`47p` `10m` `16M`) か単位 (`1F`) が要る。
 * 以前は `capacitor a1 a3 47` を 47 F と黙って描いていた (ブレッドボードとユニバーサル基板は 47 pF と読んでいた)。
 *
 * 単位まで書いた綴り (`47pF` `16MHz` `5V`) は、単位を落とした綴りと同じ値に読む。
 */
type Quantity = {
  /** 値の後ろに書いてよい単位の綴り。Ω はフェンスで書けない字なので持たない。 */
  readonly symbol: string | null;
  /** 素の数を受けるか。 */
  readonly bare: boolean;
  /** 断るときの言い方 (`容量は 100n / 47p / 10u のように…`)。 */
  readonly hint: string;
};

const QUANTITIES: Readonly<Record<string, Quantity>> = {
  '\\ohm': { symbol: null, bare: true, hint: '抵抗値は 330 / 10k / 4.7k / 1M のように書きます' },
  '\\volt': { symbol: 'V', bare: true, hint: '電圧は 5 / 3.3 / 5V / 100m のように書きます' },
  '\\farad': { symbol: 'F', bare: false, hint: '容量は 100n / 47p / 10u のように接頭辞を付けます。1 F なら 1F' },
  '\\henry': { symbol: 'H', bare: false, hint: 'インダクタンスは 100u / 10m / 1H のように接頭辞か単位を付けます' },
  '\\hertz': { symbol: 'Hz', bare: false, hint: '周波数は 16M / 32.768k / 16MHz のように接頭辞か単位を付けます' },
  '\\ampere': { symbol: 'A', bare: false, hint: '電流は 1m / 10u / 1A のように接頭辞か単位を付けます' },
};

const quantityOf = (type: string): Quantity | null => {
  const unit = lookupPartType(type)?.unitSi ?? null;
  return unit === null ? null : QUANTITIES[unit] ?? null;
};

const NUMBER = '(\\d+(?:\\.\\d+)?)';
const BARE = /^\d+(?:\.\d+)?$/;

/** 数 + SI 接頭辞 (+ 単位)。種類から単位を補えるのは、これに当てはまる値だけ。 */
export type ScaledValue = {
  readonly digits: string;
  readonly prefix: string;
  /** 数の後ろに空白を置いて書いた字 (`"100k 1%"` の `1%`)。無ければ空。 */
  readonly rest: string;
};

/** 許容差や定格の頭。素の数の後ろにこれが続くときだけ、数を量と読む (`3 x AA` や `5 VDC` は字のまま出す)。 */
const RATING = /^[±\d]/u;

/** 値の頭の量と残り。頭を量と読めない書き方なら null。 */
function quantityHead(value: string): { readonly head: string; readonly rest: string } | null {
  const split = splitValue(value);
  return BARE.test(split.head) && split.rest !== '' && !RATING.test(split.rest) ? null : split;
}

export function readScaled(type: string, value: string): ScaledValue | null {
  const quantity = quantityOf(type);
  const split = quantityHead(value);
  if (quantity === null || split === null) return null;
  const symbol = quantity.symbol === null ? '' : `(?:${quantity.symbol})?`;
  const found = new RegExp(`^${NUMBER}([kMGmunp]?)${symbol}$`).exec(split.head);
  const read = found !== null ? { digits: found[1] ?? '', prefix: found[2] ?? '' } : isOhms(type) ? readInfixOhms(split.head) : null;
  return read === null ? null : { ...read, rest: split.rest };
}

/**
 * 抵抗値の `4k7` `8k2` `1M5` `2R2` (IEC 60062。接頭辞の字が小数点を兼ねる)。`4.7k` と同じ値に読み、同じ形で組む。
 * **抵抗の仲間だけ** — ほかの量 (`4n7` の容量など) は今までどおり字のまま出す。
 * 小数部の無い `2R` は読まない (R-2R のはしご形で記号として書く)。
 */
const INFIX_OHMS = /^(\d+)([kMGR])(\d+)$/;

const isOhms = (type: string): boolean => lookupPartType(type)?.unitSi === SI_OHM;

function readInfixOhms(value: string): Omit<ScaledValue, 'rest'> | null {
  const found = INFIX_OHMS.exec(value);
  if (found === null) return null;
  const [, whole, letter, fraction] = found;
  return { digits: `${whole ?? ''}.${fraction ?? ''}`, prefix: letter === 'R' ? '' : letter ?? '' };
}

/**
 * 抵抗値に使う字 (数字・小数点・接頭辞の字と SPICE の `meg`) だけでできた値。
 * 型番 (`GL5528`)・記号 (`R` `Z0`)・単位や定格を書いた値 (`10kΩ` `1/2W` `1%`) は当てはまらない。
 */
const OHMS_LIKE = /^\d[\d.kKMGRrmunpeg]*$/;

/**
 * 抵抗の仲間の値を断る理由。**抵抗値の字だけでできているのに読めない値**だけを見る (`8.2kk` `1meg`)。
 * 以前は字のまま描いていた (ブレッドボードとユニバーサル基板は同じ値を断る。52 の docs/178)。
 */
function ohmsProblem(type: string, value: string, quantity: Quantity): string | null {
  if (!isOhms(type) || !OHMS_LIKE.test(value)) return null;
  const capital = /^(\d+)K(\d+)$/.exec(value);
  if (capital !== null) return `値 ${value} の K は小文字の k で書きます (${capital[1] ?? ''}k${capital[2] ?? ''})`;
  if (readScaled(type, value) !== null || /^\d+R$/.test(value)) return null;
  return `値 ${value} を抵抗値として読めません (${quantity.hint})`;
}

/**
 * 値を断る理由 (無ければ null)。
 *
 * - 単位の決まらない種類の素の数 (`capacitor … 47`)
 * - 大きい `K` (`100K`) — SI の接頭辞は小文字の k。読めずに字のまま図に出ていた
 *
 * 型番や定格 (`1N4148` `4k7`) のような、数として読んでいない値は見ない。
 */
export function unitValueProblem(type: string, written: string): string | null {
  const quantity = quantityOf(type);
  const split = quantityHead(written);
  if (quantity === null || split === null) return null;
  const value = split.head;
  const mate = coilMateOf(type);
  if (mate !== null && BARE.test(value)) {
    return `値 ${value} に単位がありません (${PART_NAMES[type as PartTypeName]}の値は静電容量 20n か型番です。${value} Ω の${mate === 'speaker' ? 'ダイナミックスピーカー' : 'イヤホン'}なら ${mate} と書きます)`;
  }
  if (BARE.test(value)) return quantity.bare ? null : `値 ${value} に接頭辞がありません (${quantity.hint})`;
  const symbol = quantity.symbol === null ? '' : `(?:${quantity.symbol})?`;
  const capital = new RegExp(`^${NUMBER}K${symbol}$`).exec(value);
  if (capital !== null) return `値 ${value} の K は小文字の k で書きます (${capital[1] ?? ''}k)`;
  return ohmsProblem(type, value, quantity);
}
