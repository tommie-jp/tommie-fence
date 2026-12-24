import { parseOhms, parsePicofarads } from 'fence-kit';

/**
 * 555 をくり返し発振させる回路の、**値から計算した周期**。つなぎ方が正しくても、値の計算を間違えた図は検査に掛からない
 * (ベンチマークで、1 Hz のつもりの値が 2 Hz だった AI がいた)。形が定番どおり (電源 → R → DISCH → R → THRES・TRIG → C → GND) で、
 * 3 つの値が読めるときだけ言う。
 */
type Nets = readonly { readonly refs: readonly string[] }[];

const LN2 = Math.log(2);
const PICO = 1e-12;

const idOf = (ref: string): string => ref.split('.', 1)[0]!;

/** 部品の行に書いた値。番地や種類の語は、値として読めないので残らない。 */
function valueOf(source: string, id: string, parse: (text: string) => number | null): { readonly text: string; readonly value: number } | null {
  const line = source.split('\n').find((candidate) => candidate.trimStart().startsWith(`${id}:`));
  const words = line?.replace(/\s#.*$/, '').trim().split(/\s+/).slice(2) ?? [];
  const read = words.flatMap((text) => {
    const value = /^-?[a-z]\d+(\(.*\))?$|,/i.test(text) ? null : parse(text);
    return value === null || value <= 0 ? [] : [{ text, value }];
  });
  return read.at(-1) ?? null;
}

const short = (value: number): string => String(Number(value.toPrecision(2)));

export function timerNotes(source: string, nets: Nets): string[] {
  const netOf = (ref: string): Nets[number] | undefined => nets.find(({ refs }) => refs.includes(ref));
  const chips = nets.flatMap(({ refs }) => refs).filter((ref) => /\.DISCH$/.test(ref)).map(idOf);
  return chips.flatMap((chip) => {
    const [vcc, disch, thres, gnd] = ['VCC', 'DISCH', 'THRES', 'GND'].map((pin) => netOf(`${chip}.${pin}`));
    if (vcc === undefined || disch === undefined || thres === undefined || gnd === undefined || !thres.refs.includes(`${chip}.TRIG`)) return [];
    const between = (one: Nets[number], other: Nets[number]): string[] => [...new Set(one.refs.map(idOf))]
      .filter((id) => id !== chip && one !== other && other.refs.some((ref) => idOf(ref) === id));
    const [upper, lower, timing] = [between(vcc, disch), between(disch, thres), between(thres, gnd)];
    if (upper.length !== 1 || lower.length !== 1 || timing.length !== 1) return [];
    const [first, second, capacitor] = [valueOf(source, upper[0]!, parseOhms), valueOf(source, lower[0]!, parseOhms), valueOf(source, timing[0]!, parsePicofarads)];
    if (first === null || second === null || capacitor === null) return [];
    const period = LN2 * (first.value + 2 * second.value) * capacitor.value * PICO;
    return [`${chip} の点滅は、いまの値で周期 約 ${short(period)} 秒 (約 ${short(1 / period)} Hz) です。`
      + `周期 = 0.693 × (${upper[0]} ${first.text} + 2 × ${lower[0]} ${second.text}) × ${timing[0]} ${capacitor.text}。頼まれた周期と違えば、値を直します`];
  });
}
