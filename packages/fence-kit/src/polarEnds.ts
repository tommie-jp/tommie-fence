/**
 * 2 端子の部品の端を、名前で指す (`R1.1` `D1.A` `BAT1.+`)。**先に書いた番地 (穴) が 1 番で、+ 側・アノード。**
 * 極性の名前は、極性のある部品にだけ通す — 抵抗の `R1.A` は何のことか決まらない。
 */

const DIODES = new Set(['led', 'diode', 'zener', 'schottky', 'photodiode', 'varicap']);
const SOURCES = new Set([
  'battery', 'solar', 'vsource', 'sine', 'square', 'triangle', 'ecap', 'capacitor/electrolytic', 'capacitor/tantalum',
]);

/** 書ける端の名前。1 番の側、2 番の側の順。 */
const namesOf = (type: string): readonly [readonly string[], readonly string[]] => {
  const [head = ''] = type.split('/');
  if (DIODES.has(head)) return [['1', 'A', '+'], ['2', 'K', '-']];
  if (SOURCES.has(head) || SOURCES.has(type)) return [['1', '+'], ['2', '-']];
  return [['1'], ['2']];
};

/** 端の名前 → 0 (先に書いた側) か 1。読めなければ null。`type` は姿つきの綴り (`capacitor/electrolytic`)。 */
export function twoLeadEnd(type: string, pin: string): 0 | 1 | null {
  const [first, second] = namesOf(type);
  if (first.includes(pin)) return 0;
  return second.includes(pin) ? 1 : null;
}

/** エラー文に並べる名前 (`1 / 2 / A / K`)。 */
export const twoLeadEndNames = (type: string): string => {
  const [first, second] = namesOf(type);
  return first.flatMap((name, index) => [name, second[index] ?? '']).join(' / ');
};
