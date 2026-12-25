/** 試験の図面を手で書く小道具。**KiCad の公式ライブラリの字 (CC-BY-SA 4.0) は写さない。** */

export const pin = (number: string, x: number, y: number, kind = 'passive', name = '~', more = ''): string =>
  `(pin ${kind} line (at ${x} ${y} ${y > 0 ? 270 : 90}) (length 1.27) ${more} (name "${name}") (number "${number}"))`;
export const symbol = (name: string, units: readonly string[], more = ''): string =>
  `(symbol "Mine:${name}" ${more} (property "Reference" "U" (at 0 0 0)) (property "Value" "${name}" (at 0 0 0)) ${units.map((pins, index) => `(symbol "${name}_${index + 1}_1" ${pins})`).join(' ')})`;
export const LIBRARY = [
  symbol('R', [`${pin('1', 0, 3.81)} ${pin('2', 0, -3.81)}`]),
  symbol('Two', [pin('1', 0, 3.81), pin('2', 0, 3.81)]),
  symbol('Chip', [`${pin('1', 0, 3.81)} ${pin('8', 0, -3.81, 'power_in', 'VCC', '(hide yes)')}`]),
  symbol('Odd', [`${pin("A'", 0, 3.81, 'passive', 'P1')} ${pin('~', 0, -3.81)}`]),
  symbol('GND', ['(pin power_in line (at 0 0 270) (length 0) (name "GND") (number "1"))'], '(power)'),
  symbol('VDD', ['(pin power_in line (at 0 0 90) (length 0) (name "VDD") (number "1"))'], '(power)'),
  symbol('PWR_FLAG', ['(pin power_out line (at 0 0 90) (length 0) (name "pwr") (number "1"))'], '(power)'),
].join('\n');
const property = (name: string, value: string): string => `(property "${name}" "${value}" (at 0 0 0))`;
export const part = (name: string, ref: string, value: string, x: number, y: number, more = '(unit 1)'): string =>
  `(symbol (lib_id "Mine:${name}") (at ${x} ${y} 0) ${more} ${property('Reference', ref)} ${property('Value', value)})`;
export const wire = (a: number, b: number, c: number, d: number, head = 'wire'): string => `(${head} (pts (xy ${a} ${b}) (xy ${c} ${d})))`;
export const label = (text: string, x: number, y: number, head = 'label'): string => `(${head} "${text}" (at ${x} ${y} 0))`;
export const dot = (x: number, y: number): string => `(junction (at ${x} ${y}))`;
export const sheet = (body: string, library = LIBRARY): string => `(kicad_sch (version 20250114) (uuid "root")\n(lib_symbols ${library})\n${body})`;
