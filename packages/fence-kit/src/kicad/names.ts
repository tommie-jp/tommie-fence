import { kicadPlainName } from './symbol.ts';
import type { KicadPin } from './symbol.ts';

/**
 * KiCad のピンの名前を、図の本文に書ける呼び名にする (52 の docs/197 の段 B2、数えた事実は docs/194)。
 *
 * **番号ではいつでも指せる**ので、ここで決めるのは「名前でも指せるか」だけ。規則で 1 つに決まる分だけを直し、
 * 決まらない分 (名前が空・使えない字・数字だけ) は番号に任せる。当てた結果は `check` のお知らせが言う。
 */

/** 書ける字 (部品カードの `pinNames.ts` と同じ)。 */
const TYPEABLE = /^[A-Za-z0-9_+\-/.'*]+$/;
/** 何本にあってもよい名前 (同じ電源・GND・どこにも結ばない)。番号を付けて分けない。 */
const SHARED = /^(NC|N\.C\.|GND|AGND|DGND|PGND|GNDA|GNDD|GROUND|VSS|VSSA|VCC|VDD|VDDA|VDDIO|VEE|V\+|V-|EP|PAD)$/i;

const isBarred = (raw: string): boolean => raw.startsWith('~{') && raw.indexOf('}') === raw.length - 1;

/** 1 本に束ねられる番号の上限 (公式ライブラリの最大は 50)。`[1-999999999]` を開かせない。 */
const MAX_STACKED = 256;
/** 束ねた番号の範囲 (`3-5` `A1-A4`)。 */
const NUMBER_RANGE = /^([A-Za-z]*)(\d+)-([A-Za-z]*)(\d+)$/;

/**
 * ピンの番号を 1 つずつに開く。KiCad 10 は、中でつながった同じ働きのピンを 1 本に束ねて書く
 * (`[1,15,38-39]` → 1・15・38・39)。先頭が代表。束ねていない番号と、開けない書き方は書かれたままの 1 つ。
 */
export function kicadPinNumbers(number: string): readonly [string, ...string[]] {
  const stacked = /^\[(.+)\]$/.exec(number)?.[1];
  if (stacked === undefined) return [number];
  const numbers: string[] = [];
  for (const one of stacked.split(',').map((piece) => piece.trim())) {
    const range = NUMBER_RANGE.exec(one);
    const [, head = '', from = '', tail = '', to = ''] = range ?? [];
    const count = range === null ? 1 : Number(to) - Number(from) + 1;
    if (one === '' || head !== tail || count < 1 || numbers.length + count > MAX_STACKED) return [number];
    for (let index = 0; index < count; index += 1) numbers.push(range === null ? one : `${head}${Number(from) + index}`);
  }
  const [first, ...rest] = numbers;
  return first === undefined ? [number] : [first, ...rest];
}

type Named = { readonly pin: KicadPin; readonly name: string };

/** 上線・下付きの飾りと `,` を落とす。上線を落とすと別のピンと同じになる名前だけ、`/` を前に付ける (`Q` と `~{Q}` → `/Q`)。 */
function foldNames(pins: readonly KicadPin[], given: (pin: KicadPin) => string | undefined): readonly Named[] {
  const plain = pins.map((pin) => given(pin) ?? kicadPlainName(pin.name).replaceAll(',', ''));
  const unbarred = new Set(plain.filter((_name, index) => !isBarred(pins[index]?.name ?? '')).map((name) => name.toLowerCase()));
  return pins.map((pin, index) => {
    const name = plain[index] ?? '';
    const clashes = given(pin) === undefined && isBarred(pin.name) && unbarred.has(name.toLowerCase());
    return { pin, name: clashes ? `/${name}` : name };
  });
}

/**
 * 1 つのユニットのピンの呼び名 (ピン → 名前)。名前で指せないピンは入らない。
 * **番号でなくピンで引く** — 同じ番号のピンが離れて 2 本ある記号があり、番号で引くと片方の名前がもう片方に付く。
 *
 * - 同じ場所に重ねたピン (KiCad は電源をよく重ねる) は、見えている 1 本が名前を持つ
 * - 同じ名前が離れて並ぶときは番号を付ける (`IN` の 1 番と 4 番 → `IN1` `IN4`)。電源・GND・NC は付けない (番号で指す)
 * - 束ねた番号のピンに番号を付けるときは先頭の番号 (`[1,2]` の `IN` → `IN1`)
 * - `given` は確かめてある名前 (部品カードや `*.pins.yaml`)。KiCad の名前より先に使う
 */
export function kicadPinIds(pins: readonly KicadPin[], given: (pin: KicadPin) => string | undefined = () => undefined): ReadonlyMap<KicadPin, string> {
  const named = foldNames(pins, given);
  const numbers = new Set(pins.flatMap((pin) => kicadPinNumbers(pin.number)).map((number) => number.toLowerCase()));
  const groups = new Map<string, KicadPin[]>();
  for (const { pin, name } of named) {
    const group = groups.get(name.toLowerCase());
    if (group === undefined) groups.set(name.toLowerCase(), [pin]);
    else group.push(pin);
  }
  /** 名前ごとに 1 度だけ数える: 全部が同じ場所に重なっているか、見えている 1 本はどれか。 */
  const stacks = new Map([...groups].map(([name, [first, ...rest]]) => [name, {
    isStacked: rest.every((pin) => pin.x === first?.x && pin.y === first.y),
    front: [first, ...rest].find((pin) => pin?.hidden === false) ?? first,
  }]));
  const isUsable = (name: string): boolean => TYPEABLE.test(name) && !/^\d+$/.test(name) && !numbers.has(name.toLowerCase());

  const ids = new Map<KicadPin, string>();
  const taken = new Set<string>();
  // 番号を付けた名前は見えているピンから配る (番号で指すピンの決め方と同じ)。
  for (const { pin, name } of [...named.filter((one) => !one.pin.hidden), ...named.filter((one) => one.pin.hidden)]) {
    if (!isUsable(name)) continue;
    const stack = stacks.get(name.toLowerCase());
    if (stack?.isStacked === true) {
      if (stack.front === pin) ids.set(pin, name);
      continue;
    }
    if (SHARED.test(name)) continue;
    const numbered = `${name}${kicadPinNumbers(pin.number)[0]}`;
    const key = numbered.toLowerCase();
    if (!isUsable(numbered) || groups.has(key) || taken.has(key)) continue;
    taken.add(key);
    ids.set(pin, numbered);
  }
  return ids;
}

const ALPHABET = 26;

/** 何番目かのユニット → KiCad の字 (1 → `A`、26 → `Z`、27 → `AA`)。 */
export function kicadUnitLetters(unit: number): string {
  const last = String.fromCharCode(65 + ((unit - 1) % ALPHABET));
  return unit <= ALPHABET ? last : `${kicadUnitLetters(Math.floor((unit - 1) / ALPHABET))}${last}`;
}

/** 部品の ID (`U1AA`) → 字を除いた名前と、何番目のユニットか。末尾の大文字が 2 つまでで、直前が数字のときだけ。違えば null。 */
export function kicadUnitId(id: string): { readonly base: string; readonly letters: string; readonly unit: number } | null {
  const [, base, letters] = /^(.*\d)([A-Z]{1,2})$/.exec(id) ?? [];
  if (base === undefined || letters === undefined) return null;
  return { base, letters, unit: [...letters].reduce((sum, letter) => sum * ALPHABET + letter.charCodeAt(0) - 64, 0) };
}
