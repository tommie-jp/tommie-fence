import type { Need } from './neededPins.ts';

/**
 * **IC の、空けてはいけない入力。** CMOS の入力は、空けると値が決まらない。型番は見ず、ピンの名前の並びで決める
 * (手元の部品カードにも効く)。使っていない回路の入力までは言わない。
 */

/** オペアンプの入力と出力。型番ごとに綴りが違う (`IN1+` `1IN+` `VINA+` `AIN+`)。
 * LM386 の `+INPUT` `-INPUT` は中で GND へ引いてあり、片方を空けてもよいので見ない。 */
function amplifierPin(name: string): { readonly unit: string; readonly isInput: boolean } | null {
  const lead = /^([1-4A-D])(IN[+-]|OUT)$/i.exec(name);
  if (lead !== null) return { unit: lead[1]!, isInput: /^IN/i.test(lead[2]!) };
  const tail = /^V?(?:IN([1-4A-D]?)[+-]|OUT([1-4A-D]?))$/i.exec(name);
  return tail === null ? null : { unit: tail[1] ?? tail[2] ?? '', isInput: tail[1] !== undefined };
}

function amplifierNeeds(names: readonly string[]): Need[] {
  const pins = names.flatMap((name) => {
    const pin = amplifierPin(name);
    return pin === null ? [] : [{ name, ...pin }];
  });
  return [...new Set(pins.map(({ unit }) => unit))].flatMap((unit) => {
    const own = pins.filter((pin) => pin.unit === unit);
    const need = own.filter(({ isInput }) => isInput).map(({ name }) => name);
    // + と − の 2 本がそろう物だけ (`IN` `OUT` の電源 IC などは別)。
    return need.length === 2 ? [{ when: own.map(({ name }) => name), need }] : [];
  });
}

/** 出力ごとに、要る入力。 */
const perOutput = (names: readonly string[], inputsOf: (output: string) => readonly string[]): Need[] => names.flatMap((output) => {
  const need = inputsOf(output).filter((name) => names.includes(name));
  return need.length === 0 ? [] : [{ when: [output, ...need], need, output }];
});

/** CD40xx のゲートの出力と入力 (2 入力 × 4 と、NOT × 6)。 */
const PAIRS: Readonly<Record<string, readonly string[]>> = { J: ['A', 'B'], K: ['C', 'D'], L: ['E', 'F'], M: ['G', 'H'] };
const SINGLES: Readonly<Record<string, readonly string[]>> = { G: ['A'], H: ['B'], I: ['C'], J: ['D'], K: ['E'], L: ['F'] };

function gateNeeds(names: readonly string[]): Need[] {
  const has = (...all: readonly string[]): boolean => all.every((name) => names.includes(name));
  if (has('A', 'B', 'J', 'K', 'L', 'M', 'VSS')) return perOutput(names, (output) => PAIRS[output] ?? []);
  if (has('A', 'G', 'H', 'I', 'J', 'K', 'L', 'VSS')) return perOutput(names, (output) => SINGLES[output] ?? []);
  // トランジスタアレイ (ULN2003 の `1B` → `1C`)。
  if (has('1B', '1C') && !has('1Y')) return perOutput(names, (output) => (/^\dC$/.test(output) ? [`${output[0]}B`] : []));
  // デコーダー (74HC138)。選ぶ入力と許可の入力は全部要る。
  if (has('G2A', 'G2B', 'G1')) return [{ when: names.filter((name) => /^Y\d$/.test(name)), need: ['A', 'B', 'C', 'G2A', 'G2B', 'G1'] }];
  // `1A` `1B` → `1Y`。
  return perOutput(names, (output) => (/^\dY$/.test(output) ? names.filter((name) => name[0] === output[0] && /^\d(A|B|C|D|OE)$/.test(name)) : []));
}

const OUTPUT = /^\/?(\d?)Q([A-L]|\d+)?'?$/;
const CONTROL = /^\/?(\d?)(CLK[AB]?|CLOCK|CLR|PRE|SET|RESET|CP|MR|SRCLR|SRCLK|RCLK|OE|SER|LOAD|ENP|ENT|INH|CLKINH|SH\/LD)(\d?)$/;
const DATA = /^(\d?)[DJK](\d?)$/;

/** フリップフロップ・カウンター・シフトレジスター。クロックやリセットを空けると、勝手に進んだり止まったりする。 */
function registerNeeds(names: readonly string[]): Need[] {
  const outputs = names.filter((name) => OUTPUT.test(name));
  if (outputs.length === 0) return [];
  const inputs = names.flatMap((name) => {
    const found = CONTROL.exec(name);
    if (found !== null) return [{ name, unit: found[1]! || found[3]! }];
    const data = DATA.exec(name);
    const unit = data === null ? '' : data[1]! || data[2]!;
    return unit === '' ? (name === 'R' && names.includes('CLOCK') ? [{ name, unit }] : []) : [{ name, unit }];
  });
  // CD4013 の `Q1` は 1 番の回路の出力、CD4017 の `Q1` はカウンターの 1 番の出力。
  const unitOf = (output: string): string => OUTPUT.exec(output)![1]! || (names.includes('CLOCK1') ? OUTPUT.exec(output)![2] ?? '' : '');
  return [...new Set(inputs.map(({ unit }) => unit))].map((unit) => {
    const need = inputs.filter((input) => input.unit === unit).map(({ name }) => name);
    return { when: [...outputs.filter((output) => unit === '' || unitOf(output) === unit), ...need], need };
  });
}

/** 型番ごとに決まった組。 */
function specialNeeds(names: readonly string[]): Need[] {
  const has = (...all: readonly string[]): boolean => all.every((name) => names.includes(name));
  const outputs = names.filter((name) => /^(V?OUT|VO)$/.test(name));
  const inputs = names.filter((name) => /^([+-]INPUT|V?IN[+-]?|TRIG|THRES)$/.test(name));
  return [
    // メモリー。
    ...(has('OE', 'CE', 'WE') ? [{ when: names, need: ['OE', 'CE', 'WE'] }] : []),
    // 7 セグメントのデコーダー (CD4511)。
    ...(has('INA', 'INB', 'INC', 'IND', 'LT') ? [{ when: names, need: names.filter((name) => /^(IN[A-D]|LT|BL|BI|LE(\/STROBE)?)$/.test(name)) }] : []),
    // 出力が 1 本だけの増幅器やタイマー。入力をつないだなら、出力も使う。
    ...(outputs.length === 1 && inputs.length > 0 ? [{ when: inputs, need: outputs }] : []),
  ];
}

/** 555 の、必ず使う 3 つの入力。 */
const timerNeeds = (names: readonly string[]): Need[] =>
  (['TRIG', 'THRES', 'DISCH'].every((name) => names.includes(name)) ? [{ when: ['TRIG', 'THRES', 'DISCH', 'OUT'], need: ['TRIG', 'THRES', 'RESET'] }] : []);

export const chipNeeds = (names: readonly string[]): Need[] =>
  [...amplifierNeeds(names), ...gateNeeds(names), ...registerNeeds(names), ...timerNeeds(names), ...specialNeeds(names)];
