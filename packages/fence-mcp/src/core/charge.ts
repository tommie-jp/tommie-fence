/**
 * **555 の仲間 (THRES・TRIG のあるタイマー IC) の、つなぎ忘れとしては見つからない間違い。**
 *
 * - 時間を決めるコンデンサーを充電する道が無い。どのピンにも相手がいるので、ほかの検査は通る (ベンチマークで、2 本の抵抗を
 *   直列に DISCH へつないだ図と、抵抗の先が溝の向こうで切れた図を、AI が完成とした)
 * - CONT を電源か GND に直につないでいる
 * - TRIG を GND に直につないでいる (出力が High のまま動かない)
 */
const INPUT = /\.(THRES|THR|TRIG)$/;

type Nets = readonly { readonly name?: string; readonly refs: readonly string[] }[];

/** しきい値を決める CONT (5 番) が、同じ IC の電源か GND と同じネットにある。 */
const controlDoubts = (nets: Nets): string[] => nets.flatMap(({ refs }) => refs.filter((ref) => /\.CONT$/.test(ref)).flatMap((ref) => {
  const chip = ref.split('.', 1)[0]!;
  const power = refs.find((other) => other === `${chip}.VCC` || other === `${chip}.GND`);
  return power === undefined || !nets.some((net) => net.refs.includes(`${chip}.THRES`)) ? [] : [
    `${ref} が ${power} に直につながっています。CONT は IC の中でしきい値 (電源の 2/3) を作っているピンなので、つなぐと点滅の周期が狂います。`
    + `この線を消し、${ref} は 10 nF のコンデンサーで GND へ落とすか、空けておきます`];
}));

const triggerDoubts = (nets: Nets): string[] => nets.flatMap(({ refs }) => refs.filter((ref) => /\.TRIG$/.test(ref)).flatMap((ref) => {
  const chip = ref.split('.', 1)[0]!;
  return !refs.includes(`${chip}.GND`) || !nets.some((net) => net.refs.includes(`${chip}.THRES`)) ? [] : [
    `${ref} が GND に直につながっているので、${chip} の出力は High のまま変わりません。${ref} から GND への線を消します。くり返し発振させる回路では、`
    + `${ref} は ${chip}.THRES とつなぎ、そこから GND へは時間を決めるコンデンサーを通します`];
}));

export function chargeDoubtsOf(nets: Nets, capacitors: ReadonlySet<string>): string[] {
  return [...controlDoubts(nets), ...triggerDoubts(nets), ...uncharged(nets, capacitors)];
}

/** 番号か A・K でピンを呼ぶ部品。電池や電源の機器 (`V1.+`) は、電流の出どころとして見るので入れない。 */
const LEAD = /\.([12AK]|C)$/;

/**
 * このネットから、コンデンサーを除く 2 ピンの部品をたどって、電流の出どころ (電源・IC の出力・3 本足の部品・名前のあるネット) に
 * 届くか。抵抗の先が別の抵抗かコンデンサーで行き止まりなら、つないだつもりの溝の向こうや隣の列で切れている。
 */
function isDeadEnd(start: Nets[number], nets: Nets, capacitors: ReadonlySet<string>): boolean {
  const all = nets.flatMap(({ refs }) => refs);
  const idOf = (ref: string): string => ref.split('.', 1)[0]!;
  const isLead = (ref: string): boolean => LEAD.test(ref) && all.filter((other) => idOf(other) === idOf(ref)).length === 2;
  const isPassive = (ref: string): boolean => INPUT.test(ref) || /\.DISCH$/.test(ref) || capacitors.has(idOf(ref)) || isLead(ref);
  const seen = new Set([start]);
  // 見つけたネットを後ろへ足しながら回る (Set は、回っている間に足した物も回る)。
  for (const net of seen) {
    if ((net.name !== undefined && !/^N\d+$/.test(net.name)) || !net.refs.every(isPassive)) return false;
    const through = net.refs.filter((ref) => isLead(ref) && !capacitors.has(idOf(ref))).map(idOf);
    for (const next of nets) if (next.refs.some((ref) => through.includes(idOf(ref)))) seen.add(next);
  }
  return true;
}

function uncharged(nets: Nets, capacitors: ReadonlySet<string>): string[] {
  return nets.flatMap((net) => {
    const inputs = net.refs.filter((ref) => INPUT.test(ref));
    if (inputs.length === 0 || net.refs.length === inputs.length || !isDeadEnd(net, nets, capacitors)) return [];
    const chip = inputs[0]!.split('.', 1)[0]!;
    const others = net.refs.filter((ref) => !inputs.includes(ref));
    return [`${chip} の時間を決めるコンデンサーを充電する道がありません。${inputs.join('、')} のネットには ${others.join('、')} がつながっていますが、`
      + `その先が電源に届いていないので、電圧が変わらず ${chip} は動きません。くり返し発振させる回路では、電源 → 抵抗 → ${chip}.DISCH → 抵抗 → このネット の順につなぎ、`
      + 'コンデンサーをこのネットと GND の間に入れます (同じ列でも、溝の上と下はつながっていません)'];
  });
}
