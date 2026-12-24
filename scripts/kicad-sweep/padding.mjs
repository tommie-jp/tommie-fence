// 記号のピンの番号と、その記号が指すフットプリントのパッドの番号を突き合わせる (kicad:pads の中身。純関数)。
import { kicadPinNumbers } from '../../packages/fence-kit/src/index.ts';

export const PADDING = {
  lost: '記号の指すフットプリントが、公式ライブラリに無い',
  pin: '番号に合うパッドの無いピンがある',
  pad: '番号に合うピンの無いパッドがある (放熱用のパッドや、記号に描かれていない空きピン)',
  filter: 'フットプリントの絞り込み (ki_fp_filters) が、自分のフットプリントに合わない',
};

/** 詳しく書く番号の数。 */
const SHOWN = 12;
const listed = (numbers) => `${numbers.slice(0, SHOWN).join(',')}${numbers.length > SHOWN ? ` ほか ${numbers.length - SHOWN}` : ''}`;

/** KiCad の絞り込みの 1 語 (`*` と `?`。`:` があれば冊の名前から比べる)。 */
export function isMatch(filter, footprint) {
  const pattern = filter.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.');
  return new RegExp(`^${pattern}$`, 'i').test(filter.includes(':') ? footprint : footprint.slice(footprint.indexOf(':') + 1));
}

/** 記号 1 つ。フットプリントを書いていない記号は null (比べる相手が無い)。`footprints` は `冊:名前` → パッドの番号。 */
export function matchPads(ref, symbol, footprints) {
  const footprint = symbol.properties.Footprint ?? '';
  if (footprint === '') return null;
  const pads = footprints.get(footprint);
  if (pads === undefined) return { ref, footprint, findings: [{ check: 'lost', count: 1, detail: footprint }] };
  const numbers = new Set(symbol.pins.flatMap(({ number }) => kicadPinNumbers(number)));
  const [pins, spare] = [[...numbers].filter((one) => !pads.has(one)), [...pads].filter((one) => !numbers.has(one))];
  const filters = (symbol.properties.ki_fp_filters ?? '').split(/\s+/).filter((one) => one !== '');
  return {
    ref, footprint,
    findings: [
      ...(pins.length > 0 ? [{ check: 'pin', count: pins.length, detail: `${footprint} に無い番号 ${listed(pins)}` }] : []),
      ...(spare.length > 0 ? [{ check: 'pad', count: spare.length, detail: `${footprint} の余る番号 ${listed(spare)}` }] : []),
      ...(filters.length > 0 && !filters.some((one) => isMatch(one, footprint)) ? [{ check: 'filter', count: 1, detail: `${footprint} が ${filters.join(' ')} に合わない` }] : []),
    ],
  };
}
