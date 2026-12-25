/** KiCad の「値」の欄の字を、フェンスの値の字に直す純関数 (52 の docs/215)。 */

import { LIMITS } from '../limits.ts';

/** これより長い字は、数を探さない。 */
const LONGEST = 200;
const NUMBER = /^([+-]?[\d.]+)([Mm][Ee][Gg]|[TGMkKmunpf]?)([\d]*)(F|f|H|Ohm|Ω|V|A)?$/;
/** 小数の後ろの R と、0 の r (`5.1R` `0r`)。整数の `47R` はフェンスでもそのまま読める。 */
const OHMS = /^(\d*\.\d+R|\d+r)$/;
const POWERS = /^\d+(?:\.\d+)?[eE][+-]?\d{1,2}$/;
const PREFIXES: Readonly<Record<number, string>> = { [-12]: 'p', [-9]: 'n', [-6]: 'u', [-3]: 'm', 0: '', 3: 'k', 6: 'M', 9: 'G' };

/** `2.7e-11` → `27p`。接頭辞の無い大きさなら null。 */
function prefixed(value: number): string | null {
  if (value === 0) return '0';
  const power = Math.floor(Math.log10(value) / 3 + 1e-9) * 3;
  const prefix = PREFIXES[power];
  return prefix === undefined ? null : `${Number((value / 10 ** power).toPrecision(10))}${prefix}`;
}

/** フェンスの値の字の大きさ。数でなければ null。 */
export function sizeOf(value: string): number | null {
  const [, digits = '', prefix = ''] = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))([TGMkmunpf]?)$/.exec(value) ?? [];
  const power = { '': 0, T: 12, G: 9, M: 6, k: 3, m: -3, u: -6, n: -9, p: -12, f: -15 }[prefix];
  return digits === '' || power === undefined ? null : Number(`${digits}e${power}`);
}

/**
 * KiCad の値 (`750 pf` `4.7K` `1Meg` `6k8`) → フェンスの値。数でなければ字のまま (`100k 1%` は頭の数だけを直す)、空なら null。
 * `kind` は記号の名前の頭 (`R` `C` `L`)。`f` を容量の単位と読むかだけに使う。
 */
export function valueOf(text: string, kind = ''): string | null {
  const packed = text.trim().replace(/\s+ic=.*$/, '').replace(/\s+/g, '').replace(/µ/g, 'u');
  if (kind === 'R' && OHMS.test(packed)) return packed.slice(0, -1);
  if (POWERS.test(packed)) return prefixed(Number(packed)) ?? packed;
  const match = packed.length > LONGEST ? null : NUMBER.exec(packed);
  if (match === null) return packed === '' || packed === '~' ? null : withRest(text, kind);
  const [, whole = '', prefix = '', rest = ''] = match;
  // KiCad の M はメガ。抵抗の K は k、容量の数の後ろの f は単位の F。
  const written = /^meg$/i.test(prefix) ? 'M' : prefix === 'K' ? 'k' : prefix === 'f' && kind === 'C' ? '' : prefix;
  return `${whole.replace(/^\+/, '')}${rest === '' ? '' : `.${rest}`}${written}`;
}

/** 数の後ろに覚え書きのある値 (`100k 1%` `0.1 uF 50V`)。頭の数だけをフェンスの形にする。 */
function withRest(text: string, kind: string): string {
  const words = text.replace(/µ/g, 'u').split(/\s+/).filter((word) => word !== '');
  const plain = words.join(' ');
  if (plain.length > LONGEST) return plain;
  for (const count of [2, 1]) {
    const head = words.slice(0, count).join('');
    if (words.length > count && /^[\d.]/.test(head) && NUMBER.test(head)) return `${valueOf(head, kind)} ${words.slice(count).join(' ')}`;
  }
  return plain;
}

/** 部品の行に書ける字か (空白があれば引用符で囲む)。書けない値 (`10k,5%`) は、写さずに言う。`: ` と ` #` は YAML の印になる。 */
export const isWritable = (value: string): boolean => [...value].length <= LIMITS.kicadValueLength && /^[^\t\r\n"$,=]+$/.test(value) && !/: | #/.test(value) && !value.startsWith('#') && !value.endsWith(':');
