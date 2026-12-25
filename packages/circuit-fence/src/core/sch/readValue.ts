/** KiCad の「値」の欄の字を、フェンスの値の字に直す純関数 (52 の docs/215)。 */

/** これより長い字は、数でも型番でもない。 */
const LONGEST = 200;
const NUMBER = /^([+-]?[\d.]+)(Meg|[TGMkKmunpf]?)([\d]*)(F|f|H|Ohm|Ω|V)?$/;

/**
 * KiCad の値 (`750 pf` `4.7K` `1Meg` `6k8`) → フェンスの値。数でなければ空白を詰めた字のまま、空なら null。
 * `kind` は記号の名前の頭 (`R` `C` `L`)。`f` を容量の単位と読むかだけに使う。
 */
export function valueOf(text: string, kind = ''): string | null {
  const packed = text.trim().replace(/\s+ic=.*$/, '').replace(/\s+/g, '').replace(/µ/g, 'u');
  const match = packed.length > LONGEST ? null : NUMBER.exec(packed);
  if (match === null) return packed === '' || packed === '~' ? null : packed;
  const [, whole = '', prefix = '', rest = ''] = match;
  // KiCad の M はメガ。抵抗の K は k、容量の数の後ろの f は単位の F。
  const written = prefix === 'Meg' ? 'M' : prefix === 'K' ? 'k' : prefix === 'f' && kind === 'C' ? '' : prefix;
  return `${whole.replace(/^\+/, '')}${rest === '' ? '' : `.${rest}`}${written}`;
}

/** 部品の行の 1 語として書ける字か。書けない値 (`100k 1%` `10k,5%`) は、写さずに言う。 */
export const isWritable = (value: string): boolean => value.length <= LONGEST && /^[^\s"$,=]+$/.test(value) && !value.startsWith('#') && !value.endsWith(':');
