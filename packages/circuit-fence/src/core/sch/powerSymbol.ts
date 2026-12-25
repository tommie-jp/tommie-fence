/**
 * 電源の印の記号 (52 の docs/215)。**自前の絵** — KiCad の `power` ライブラリは内蔵しておらず、
 * 電源の名前は値の欄で決まるので、向きの違う 3 つと旗 1 つで足りる。
 */
export const POWER_LIBRARY = 'tommie-fence';
export type PowerShape = 'GND' | 'VCC' | 'VEE' | 'PWR_FLAG';

const line = (...points: readonly (readonly [number, number])[]): string =>
  `(polyline (pts ${points.map(([x, y]) => `(xy ${x} ${y})`).join(' ')}) (stroke (width 0) (type default)) (fill (type none)))`;

const LOOKS: Readonly<Record<PowerShape, { readonly lines: string; readonly pin: number; readonly electrical: string }>> = {
  GND: { lines: line([0, 0], [0, -1.27], [1.27, -1.27], [0, -2.54], [-1.27, -1.27], [0, -1.27]), pin: 270, electrical: 'power_in' },
  VCC: { lines: [line([0, 0], [0, 2.54]), line([-0.762, 1.27], [0, 2.54], [0.762, 1.27])].join(' '), pin: 90, electrical: 'power_in' },
  VEE: { lines: [line([0, 0], [0, -2.54]), line([-0.762, -1.27], [0, -2.54], [0.762, -1.27])].join(' '), pin: 270, electrical: 'power_in' },
  PWR_FLAG: { lines: line([0, 0], [0, 1.27], [-1.016, 1.905], [0, 2.54], [1.016, 1.905], [0, 1.27]), pin: 90, electrical: 'power_out' },
};

const field = (name: string, value: string, isHidden: boolean): string =>
  `(property "${name}" "${value}" (at 0 0 0) (effects (font (size 1.27 1.27))${isHidden ? ' (hide yes)' : ''}))`;

/** 図面に埋める字。`(power)` の印があると、KiCad は値の欄の名前のネットにつなぐ。 */
export function powerSymbolText(shape: PowerShape): string {
  const { lines, pin, electrical } = LOOKS[shape];
  return `(symbol "${POWER_LIBRARY}:${shape}" (power) (pin_numbers (hide yes)) (pin_names (offset 0) (hide yes)) (exclude_from_sim no) (in_bom yes) (on_board yes)`
    + ` ${field('Reference', shape === 'PWR_FLAG' ? '#FLG' : '#PWR', true)} ${field('Value', shape, false)} ${field('Footprint', '', true)} ${field('Datasheet', '', true)}`
    + ` (symbol "${shape}_0_1" ${lines})`
    + ` (symbol "${shape}_1_1" (pin ${electrical} line (at 0 0 ${pin}) (length 0) (name "${shape}" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))))`;
}
