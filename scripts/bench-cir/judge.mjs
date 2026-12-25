// 図から書き出した回路と、人の書いた `.cir` をくらべて点を付ける (純関数)。

export const FULL = { values: 20, nets: 40, volts: 40 };

/** 値が同じと見る差 (教科書は 4.7k と 4700 のように書き方が違うだけ)。 */
const SAME = 1e-3;
/** 動作点の差 (電源の電圧に対する割合) と、そのときの点。 */
const STEPS = [[0.001, 40], [0.01, 33], [0.05, 20], [0.1, 7]];

/** ピンが 2 本で向きの無い素子。逆に書いてあっても同じ回路。 */
const isTwoWay = (kind) => 'RCL'.includes(kind);
const PIN_NAMES = { D: ['1', '2'], Q: ['collector', 'base', 'emitter'], J: ['drain', 'gate', 'source'], M: ['drain', 'gate', 'source'], R: ['1', '2'], C: ['1', '2'], L: ['1', '2'] };

/** 電流計の両側を 1 つのネットにする。`.cir` は理想の電流計を書かない (電流は素子から読む)。 */
export function withoutMeters(netlist, source) {
  const meters = [...source.matchAll(/^\s+(\w+):\s+ammeter\s/gm)].map(([, id]) => id);
  return meters.reduce((nets, id) => {
    const [one, two] = ['1', '2'].map((pin) => nets.find(({ refs }) => refs.includes(`${id}.${pin}`)));
    if (one === undefined || two === undefined || one === two) return nets;
    // 名前は GND を残す。
    const [kept, gone] = two.name === 'GND' ? [two, one] : [one, two];
    return nets.flatMap((net) => (net === gone ? [] : net === kept ? [{ ...kept, refs: [...kept.refs, ...gone.refs] }] : [net]));
  }, netlist);
}

/** 図のピン (`Q1.collector`) → ネットの名前。 */
const lookup = (netlist) => new Map(netlist.flatMap(({ name, refs }) => refs.map((ref) => [ref.toUpperCase(), name])));

/**
 * 同じ名前の部品を手がかりに、図のネットと `.cir` の節点を対応させる。
 * 多数決で決めるので、つなぎ違いが 1 つあっても、ほかの対応は崩れない。
 */
export function matchNets(netlist, elements) {
  const netOf = lookup(netlist);
  const votes = new Map();
  const vote = (net, node) => {
    const own = votes.get(net) ?? new Map();
    votes.set(net, own.set(node, (own.get(node) ?? 0) + 1));
  };
  const ends = elements.filter(({ kind }) => PIN_NAMES[kind] !== undefined).flatMap(({ id, kind, nodes }) => {
    const nets = PIN_NAMES[kind].map((pin) => netOf.get(`${id}.${pin}`.toUpperCase()));
    return nets.includes(undefined) ? [] : [{ id, kind, nets, nodes: nodes.slice(0, nets.length) }];
  });
  // 向きの決まった部品から数える。向きの無い部品は両方のピンに 1 票ずつ入れ、後でどちらかを選ぶ。
  for (const { kind, nets, nodes } of ends) nets.forEach((net, at) => (isTwoWay(kind) ? nodes : [nodes[at]]).forEach((node) => vote(net, node)));
  if (netOf.has('GND') || netlist.some(({ name }) => name === 'GND')) for (let count = 0; count < 3; count += 1) vote('GND', '0');
  const chosen = new Map();
  const ranked = [...votes].flatMap(([net, own]) => [...own].map(([node, count]) => ({ net, node, count }))).sort((a, b) => b.count - a.count || (a.net + a.node < b.net + b.node ? -1 : 1));
  const taken = new Set();
  for (const { net, node } of ranked) {
    if (chosen.has(net) || taken.has(node)) continue;
    chosen.set(net, node);
    taken.add(node);
  }
  const wrong = ends.filter(({ kind, nets, nodes }) => {
    const want = nets.map((net) => chosen.get(net));
    const isStraight = want.every((node, at) => node === nodes[at]);
    return !isStraight && !(isTwoWay(kind) && want[0] === nodes[1] && want[1] === nodes[0]);
  }).map(({ id }) => id);
  return { nodeOf: chosen, compared: ends.map(({ id }) => id), wrong };
}

/** 同じ名前の抵抗・コンデンサー・コイルの、値の違う物。`valueOf` は図の値。 */
export const wrongValues = (elements, valueOf) => elements.filter(({ kind, value }) => isTwoWay(kind) && value !== null).flatMap(({ id, value }) => {
  const drawn = valueOf(id);
  return drawn === null || Math.abs(drawn - value) <= SAME * Math.abs(value) ? [] : [`${id} ${drawn} (.cir は ${value})`];
});

/**
 * オペアンプの入力だけにつながる信号源は、手がかりの部品が無く、ネットの対応が決まらない。
 * 片側が GND の電源のうち、どちらの側にも 1 つずつ残ったときだけ、同じ物と見る (図の信号源は `DC 0` と書き出される。直流の電源は数えない)。
 */
export function pairLoneInput(deck, { nodes, nodeOf, elements }) {
  const netOf = new Map([...nodes].map(([net, node]) => [node, net]));
  const taken = new Set(nodeOf.values());
  const mine = [...new Set([...deck.matchAll(/^V\S*\s+(\S+)\s+0\s+DC\s+0\s*$/gim)].map(([, node]) => netOf.get(node)))].filter((net) => net !== undefined && !nodeOf.has(net));
  const theirs = [...new Set(elements.filter(({ isDriven, nodes: [, low] }) => isDriven && low === '0').map(({ nodes: [high] }) => high))].filter((node) => !taken.has(node));
  return mine.length === 1 && theirs.length === 1 ? new Map([...nodeOf, [mine[0], theirs[0]]]) : nodeOf;
}

/**
 * 図の信号源のうち、`.cir` が振っている (波形・`.step`・`.dc`) 電源と同じ所にある物を、同じ電圧にする。
 * 図の信号源は、動作点では 0 V と書き出される。入力が違うまま出口をくらべても、読み取りの正しさは分からない。
 * 図に電圧の書いてある直流の電源は、`.cir` が振っていても直さない (電圧の読み違いを隠さない)。
 */
export function sameInputs(deck, { nodes, nodeOf, elements, volt }) {
  const changed = [];
  const netOf = new Map([...nodes].map(([net, node]) => [node, net]));
  const made = deck.replaceAll(/^(V\S*)\s+(\S+)\s+(\S+)\s+DC\s+0(?=\s*$)/gim, (line, id, plus, minus) => {
    const ends = [plus, minus].map((node) => nodeOf.get(netOf.get(node)));
    const isDriven = elements.some((one) => one.isDriven && one.nodes.every((node) => ends.includes(node)) && one.nodes[0] !== one.nodes[1]);
    const [high, low] = ends.map((node) => (node === undefined ? null : volt(node)));
    if (!isDriven || high === null || low === null) return line;
    changed.push(id);
    return `${id} ${plus} ${minus} DC ${high - low}`;
  });
  return { deck: made, changed };
}

/** 図のオペアンプのうち、電源の電圧 (`vp=`) の書いていない物の ID。 */
export const bareAmps = (source) => [...source.matchAll(/^\s+(\w+):\s+opamp\s/gm)].map(([, id]) => id).filter((id) => !new RegExp(`^\\s+${id}:.*\\bvp=`, 'm').test(source));

/** 図の `spice:` の欄に、部品ごとの設定 (`model=…` や `vp=… vn=…`) を書き足す。 */
export function withSettings(source, settings) {
  if (settings.size === 0) return source;
  const rows = [...settings].map(([id, text]) => `  ${id}: ${text}\n`).join('');
  return /^spice:[ \t]*\n/m.test(source) ? source.replace(/^spice:[ \t]*\n/m, (head) => head + rows) : `${source.replace(/\n*$/, '\n')}spice:\n${rows}`;
}

/** 動作点のいちばん大きな差を、電源の電圧に対する割合で。くらべる節点が無ければ null。 */
export function worstOf(pairs) {
  const span = Math.max(...pairs.map(({ cir }) => Math.abs(cir)), 0);
  if (pairs.length === 0 || span < 1e-3) return null;
  return pairs.map((one) => ({ ...one, gap: Math.abs(one.drawn - one.cir) / span })).sort((a, b) => b.gap - a.gap)[0];
}

/**
 * 1 つの回路の点。動作点をくらべられない回路 (直流が 0 V だけなど。`worst` が null) は、残りの 60 点を 100 点に直す。
 * 図から書き出した物が回らなかった回路 (`isBroken`) は直さず、動作点を 0 点にする。
 */
export function scoreOf({ compared, wrong, valued, badValues, worst, isBroken = false }) {
  const share = (all, bad) => (all === 0 ? 1 : (all - bad) / all);
  const points = {
    values: FULL.values * share(valued, badValues), nets: FULL.nets * share(compared, wrong),
    volts: isBroken ? 0 : worst === null ? null : STEPS.find(([most]) => worst.gap <= most)?.[1] ?? 0,
  };
  const sum = points.values + points.nets;
  return { total: points.volts === null ? sum * 100 / (100 - FULL.volts) : sum + points.volts, points };
}
