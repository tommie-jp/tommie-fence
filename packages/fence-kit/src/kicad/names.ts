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
 * 1 つのユニットのピンの呼び名 (番号 → 名前)。名前で指せないピンは入らない。
 *
 * - 同じ場所に重ねたピン (KiCad は電源をよく重ねる) は、見えている 1 本が名前を持つ
 * - 同じ名前が離れて並ぶときは番号を付ける (`IN` の 1 番と 4 番 → `IN1` `IN4`)。電源・GND・NC は付けない (番号で指す)
 * - `given` は確かめてある名前 (部品カードや `*.pins.yaml`)。KiCad の名前より先に使う
 */
export function kicadPinIds(pins: readonly KicadPin[], given: (pin: KicadPin) => string | undefined = () => undefined): ReadonlyMap<string, string> {
  const named = foldNames(pins, given);
  const numbers = new Set(pins.map((pin) => pin.number.toLowerCase()));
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

  const ids = new Map<string, string>();
  for (const { pin, name } of named) {
    if (!isUsable(name)) continue;
    const stack = stacks.get(name.toLowerCase());
    if (stack?.isStacked === true) {
      if (stack.front === pin) ids.set(pin.number, name);
      continue;
    }
    if (SHARED.test(name)) continue;
    const numbered = `${name}${pin.number}`;
    if (isUsable(numbered) && !groups.has(numbered.toLowerCase())) ids.set(pin.number, numbered);
  }
  return ids;
}
