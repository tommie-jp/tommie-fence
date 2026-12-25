/**
 * **555 の、放電できないタイミングのコンデンサー。** DISCH を空けた図のうち、OUT からの抵抗で充放電する発振や、
 * 比較器としての使い方は正しい。THRES に GND へのコンデンサーがあるのに、放電する道が無い図だけを言う。
 */
type Net = { readonly refs: readonly string[] };
type Part = { readonly id: string; readonly type: string };

/** 電流の通り道になる部品。 */
const PATH = /^(resistor|diode|schottky|potentiometer|trimmer$|thermistor|photoresistor|inductor|switch|button)/;
/** THRES に直に来ていれば、それで放電できる部品。 */
const DRAIN = /^(transistor|npn|pnp|[np]mos|[np]jfet|switch|button|device|ic|dip|sip|pico)/;

const idOf = (ref: string): string => ref.split('.')[0]!;

/** `nets` は部品の ID とピンの名前の並び、`timers` は 555 の ID。 */
export function timerDoubts(nets: readonly Net[], parts: readonly Part[], timers: readonly string[]): string[] {
  const typeOf = (ref: string): string => parts.find(({ id }) => id === idOf(ref))?.type ?? '';
  return timers.flatMap((id) => {
    const netOf = (pin: string): Net | undefined => nets.find(({ refs }) => refs.includes(`${id}.${pin}`));
    const [timing, out, ground, supply, discharge] = ['THRES', 'OUT', 'GND', 'VCC', 'DISCH'].map(netOf);
    if (timing === undefined || ground === undefined || (discharge?.refs.length ?? 0) > 1) return [];
    const capacitor = timing.refs.map(idOf).find((one) => /^(e?cap|capacitor)/.test(typeOf(one)) && ground.refs.some((ref) => idOf(ref) === one));
    if (capacitor === undefined || timing.refs.some((ref) => idOf(ref) !== id && DRAIN.test(typeOf(ref)))) return [];
    const seen = new Set<Net | undefined>([ground, supply, timing]);
    const queue = [timing];
    for (let net = queue.pop(); net !== undefined; net = queue.pop()) {
      if (net === out) return [];
      const through = net.refs.filter((ref) => PATH.test(typeOf(ref))).map(idOf);
      const next = nets.filter((one) => !seen.has(one) && one.refs.some((ref) => through.includes(idOf(ref))));
      next.forEach((one) => seen.add(one));
      queue.push(...next);
    }
    return [`${id}.DISCH がどこにもつながっていません。${capacitor} の電荷を抜く道が無いので、1 回充電したら止まります。充電する抵抗の間 (単発なら THRES) へ線を引きます`];
  });
}
