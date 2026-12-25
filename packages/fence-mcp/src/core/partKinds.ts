import { PART_NAMES, PART_PREFIXES, lookupPartType, resolvePartTypeName } from 'circuit-fence/src/core/parts.ts';
import type { PartTypeName } from 'circuit-fence/src/core/parts.ts';
import { partNoteOf } from 'circuit-fence/src/core/partNotes.ts';
import type { NoteLang } from 'circuit-fence/src/core/partNotes.ts';
import { runFigure } from './cores.ts';
import type { Sought } from './words.ts';

/**
 * 型番の表に載らない部品 (LED・抵抗・スイッチ・ダイオードなど) の書き方。**種類の名前で書く**ので、
 * `fence_parts` で LED を引くと、表に無いと答えるしかなかった。
 */
export type KindRow = {
  /** フェンスに書く種類 (`led`)。 */
  readonly type: string;
  readonly name: string;
  /** 似た種類との選び分け。付けていない種類は null。 */
  readonly note: string | null;
  /** それぞれのフェンスに写せる 1 行。そのフェンスで置けなければ null。 */
  readonly circuit: string;
  readonly breadboard: string | null;
  readonly perfboard: string | null;
};

/** 例に添える値。書かない種類は、値なしで置く。 */
const VALUES: Readonly<Partial<Record<PartTypeName, string>>> = {
  resistor: '10k', 'resistor-var': '10k', potentiometer: '10k', capacitor: '0.1u', ecap: '10u', 'capacitor-var': '100p', inductor: '10u', thermistor: '10k', photoresistor: '10k',
  crystal: '16M', diode: '1N4148', led: 'red', zener: '5.1', schottky: '1N5819', vsource: '5', sine: '1', square: '5', triangle: '1', isource: '1m', battery: '9', solar: '5', fuse: '500m', speaker: '8', 'speaker-piezo': '20n', earphone: '32', 'earphone-crystal': '20n',
};

/** JEDEC の番号で種類が決まるダイオード。 */
const NUMBERED: readonly (readonly [RegExp, PartTypeName])[] = [
  [/^1n47[2-6]\d[a-z]?$/, 'zener'], [/^1n52[2-8]\d[a-z]?$/, 'zener'], [/^1n58(1[789]|2[0-5])$/, 'schottky'], [/^1n(400[1-7]|4148|4448|914|540[0-8]|34a?|60|270)[a-z]?$/, 'diode'], [/^1s(1588|2076a?|s\d+)$/, 'diode'],
];

/** ID がそのままネットの名前になる種類は、番号でなく名前で書く。 */
const NAMED: Readonly<Partial<Record<PartTypeName, string>>> = { port: 'IN', antenna: 'ANT', vcc: 'VCC', vee: 'VEE' };

const reads = (kind: 'circuit' | 'breadboard' | 'perfboard', source: string): boolean => {
  const { errors, notices } = runFigure(kind, source, { label: '', offset: 0 });
  return errors.length + notices.length === 0;
};

/** そのまま写せる 1 行。**お知らせも出ずに読めると確かめた物だけを言う** (表の値が古くなれば、行が消える)。 */
export function kindRowOf(type: PartTypeName, model?: string, lang: NoteLang = 'ja'): KindRow | null {
  const id = NAMED[type] ?? `${PART_PREFIXES[type] ?? 'N'}1`;
  const value = model ?? VALUES[type];
  const tail = value === undefined ? '' : ` ${value}`;
  const line = (kind: 'circuit' | 'breadboard' | 'perfboard', head: string, places: readonly string[]): string | null =>
    places.map((place) => `${id}: ${type} ${place}${tail}`).find((one) => reads(kind, `${head}parts:\n  ${one}`)) ?? null;
  const circuit = line('circuit', '', lookupPartType(type)?.kind === 'two-terminal' ? ['3,1 3,3'] : ['5,4']);
  if (circuit === null) return null;
  return {
    type,
    name: PART_NAMES[type],
    note: partNoteOf(type, lang),
    circuit,
    breadboard: line('breadboard', '', ['e5 e9', 'e5 e7', 'e5 e6', 'e5 e6 e7', 'e5 f5', '@ e12']),
    perfboard: line('perfboard', 'board: 5x7cm\n', ['e5 e9', 'e5 e7', 'e5 e6', 'e5 e6 e7', 'j9']),
  };
}

/** 探す言葉に当たる種類。言葉 1 つに 1 種類で、重なりは 1 度だけ。型番を書いた種類は、型番の付いた行だけ (`diode 1N4007`)。 */
export function kindRowsOf(words: readonly Sought[], lang: NoteLang = 'ja'): KindRow[] {
  const typed = words.flatMap((word): (readonly [PartTypeName, string | undefined])[] => {
    const said = word[0] ?? '';
    const numbered = NUMBERED.find(([pattern]) => pattern.test(said))?.[1];
    if (numbered !== undefined) return [[numbered, said.toUpperCase()]];
    // 1 字の略記 (`r` `c`) は、型番の切れ端とも読めるので種類にしない。
    const type = word.filter((one) => one.length > 1).map(resolvePartTypeName).find((one) => one !== null) ?? null;
    return type === null ? [] : [[type, undefined]];
  });
  const once = typed.filter(([type, model], at) => typed.findIndex(([other, name]) => other === type && name === model) === at
    && (model !== undefined || !typed.some(([other, name]) => other === type && name !== undefined)));
  return once.map(([type, model]) => kindRowOf(type, model, lang)).filter((row) => row !== null);
}

export const kindLines = (rows: readonly KindRow[]): string[] => rows.flatMap(({ type, name, note, circuit, breadboard, perfboard }) => [
  `${type} — ${name} [種類の名前で書く部品]`,
  ...(note === null ? [] : [`  note: ${note}`]),
  `  回路図 (circuit) には、この 1 行で置く: ${circuit}`,
  ...(breadboard === null ? [] : [`  ブレッドボード (bread) には、この 1 行で置く: ${breadboard}`]),
  ...(perfboard === null ? [] : [`  ユニバーサル基板 (perf) には、この 1 行で置く: ${perfboard}`]),
  '',
]);
