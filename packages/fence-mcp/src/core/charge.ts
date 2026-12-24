/**
 * **充電する道の無いコンデンサー。** 555 の仲間 (THRES・TRIG のあるタイマー IC) の入力のネットに、コンデンサーと IC の入力しか
 * いない図。電流を流し込む物が無いので、電圧が変わらず、タイマーは動かない。
 *
 * どのピンにも相手がいるので、つなぎ忘れとしては見つからない (ベンチマークの 555 の題で、2 本の抵抗を直列に DISCH へ
 * つないで完成とした AI がいた)。抵抗でもトランジスタでもスイッチでも、ほかの物が 1 つでもつながっていれば言わない。
 */
const INPUT = /\.(THRES|THR|TRIG)$/;
type Nets = readonly { readonly refs: readonly string[] }[];

/** しきい値を決める CONT (5 番) が、同じ IC の電源か GND と同じネットにある。 */
const controlDoubts = (nets: Nets): string[] => nets.flatMap(({ refs }) => refs.filter((ref) => /\.CONT$/.test(ref)).flatMap((ref) => {
  const chip = ref.split('.', 1)[0]!;
  const power = refs.find((other) => other === `${chip}.VCC` || other === `${chip}.GND`);
  return power === undefined || !nets.some((net) => net.refs.includes(`${chip}.THRES`)) ? [] : [
    `${ref} が ${power} に直につながっています。CONT は IC の中でしきい値 (電源の 2/3) を作っているピンなので、つなぐと点滅の周期が狂います。`
    + `この線を消し、${ref} は 10 nF のコンデンサーで GND へ落とすか、空けておきます`];
}));

export function chargeDoubtsOf(nets: Nets, capacitors: ReadonlySet<string>): string[] {
  return [...controlDoubts(nets), ...uncharged(nets, capacitors)];
}

function uncharged(nets: Nets, capacitors: ReadonlySet<string>): string[] {
  return nets.flatMap(({ refs }) => {
    const inputs = refs.filter((ref) => INPUT.test(ref));
    const others = refs.filter((ref) => !inputs.includes(ref));
    if (inputs.length === 0 || others.length === 0 || !others.every((ref) => capacitors.has(ref.split('.', 1)[0]!))) return [];
    const chip = inputs[0]!.split('.', 1)[0]!;
    return [`${others.join('、')} を充電する道がありません。${inputs.join('、')} のネットにコンデンサーしかつながっていないので、電圧が変わらず ${chip} は動きません。`
      + `時間を決める抵抗の片方を、このネットへつなぎます (くり返し発振させる回路では、電源 → 抵抗 → ${chip}.DISCH → 抵抗 → このネット の順)`];
  });
}
