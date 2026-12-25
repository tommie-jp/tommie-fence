// 正しい図の本文を、わざと 1 か所だけ壊す (純関数)。見るのは字だけで、壊れたかどうかは judge.mjs がネットリストで決める。

/** 番地の形。回路図は `3,1`・`1.5,2`、基板は `c10`・`+t5`・`A3`。 */
const CELL = {
  circuit: String.raw`-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?`,
  breadboard: String.raw`[+-][tb]\d+|[a-j]\d+`,
  perfboard: String.raw`[a-z]{1,2}\d+`,
};

const lineBreak = (lines, at, ...put) => [...lines.slice(0, at), ...put, ...lines.slice(at + 1)].join('\n');

/** `parts:` などの見出しの下の行。`{ at, text }` の並び。 */
function under(lines, heading) {
  const start = lines.findIndex((line) => new RegExp(`^${heading}:\\s*$`).test(line));
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^\S/.test(line) && !line.startsWith('#') && !line.startsWith('- '));
  return (end < 0 ? rest : rest.slice(0, end)).map((text, index) => ({ at: start + 1 + index, text }))
    .filter(({ text }) => /^\s*\S/.test(text) && !/^\s*#/.test(text));
}

/** 番地を右 (回路図は x、基板は列の数) へ 1 つずらす。レールの穴は同じネットなので、ずらしても変わらない。 */
export const nudged = (kind, cell) => (kind === 'circuit'
  ? cell.replace(/^(-?\d+(?:\.\d+)?)/, (x) => String(Math.round((Number(x) + 1) * 100) / 100))
  : cell.replace(/\d+$/, (column) => String(Number(column) + 1)));

const partOf = (kind, { at, text }) => {
  const found = new RegExp(String.raw`^(\s*(\w+):\s+([a-z][\w-]*)\s+)(${CELL[kind]})(\(\w\))?\s+(${CELL[kind]})(\(\w\))?(?=\s|$)(.*)$`).exec(text);
  if (found === null) return null;
  const [, head, id, type, from, fromPin = '', to, toPin = '', tail] = found;
  return { at, head, id, type, from, fromPin, to, toPin, tail };
};

/** 線 1 本を抜く。最後の 1 本なら見出しも消す (空の `wires:` は、つなぎ間違いでなく書き方の誤りとして言われる)。 */
const cuts = (kind, lines, wires) => wires.map(({ at, text }) => {
  const left = lineBreak(lines, at).split('\n');
  return { how: 'cut', marks: [], what: text.trim(), source: (wires.length > 1 ? left : left.filter((line) => !/^wires:\s*$/.test(line))).join('\n') };
});

/** 線の終わりの番地を 1 つずらす (穴や升目の数え間違い)。 */
const nudges = (kind, lines, wires) => wires.flatMap(({ at, text }) => {
  const last = [...text.matchAll(new RegExp(String.raw`(?<=\s)(?:${CELL[kind]})(?=\s|$)`, 'g'))].at(-1);
  if (last === undefined) return [];
  const moved = nudged(kind, last[0]);
  return [{ how: 'nudge', marks: [last[0], moved], what: `${text.trim()} の ${last[0]} → ${moved}`, source: lineBreak(lines, at, text.slice(0, last.index) + moved + text.slice(last.index + last[0].length)) }];
});

/** LED の 2 つのピンを入れ替える。 */
const flips = (kind, lines, parts) => parts.filter(({ type }) => type === 'led').map((part) => ({
  how: 'flip', marks: [part.id], what: `${part.id} を逆向きに`,
  source: lineBreak(lines, part.at, `${part.head}${part.to}${part.fromPin} ${part.from}${part.toPin}${part.tail}`),
}));

/** 線を 1 本足す。`wires:` が無い図には足さない。 */
const joined = (lines, wires, from, to) => lineBreak(lines, wires.at(-1).at, wires.at(-1).text, `${/^\s*/.exec(wires.at(-1).text)[0]}- ${from} -- ${to}`);

/** 抵抗・コンデンサーなどの両端を線でつなぐ。 */
const shorts = (kind, lines, parts, wires) => parts.filter(({ type }) => /^(resistor|capacitor|inductor|led)/.test(type))
  .map(({ id, from, to }) => ({ how: 'short', marks: [id], what: `${id} の両端 ${from} と ${to} をつなぐ`, source: joined(lines, wires, from, to) }));

const SUPPLY = /^\s*(\w+):\s+vcc\s+(\S+)/;
const GROUND = /^\s*(\w+):\s+ground\s+(\S+)/;

/** ブレッドボードの、線の来ている + のレールと、同じ側の − のレールをつなぐ。 */
function rails(lines, wires) {
  const holes = wires.flatMap(({ text }) => [...text.matchAll(/(?<=\s)([+-])([tb])\d+(?=\s|$)/g)]);
  const plus = holes.find(([, sign, side]) => sign === '+' && holes.some(([, other, at]) => other === '-' && at === side));
  if (plus === undefined) return [];
  const minus = holes.find(([, sign, side]) => sign === '-' && side === plus[2]);
  return [{ how: 'supply', marks: [plus[0], minus[0]], what: `レールの ${plus[0]} と ${minus[0]} をつなぐ`, source: joined(lines, wires, plus[0], minus[0]) }];
}

/** 電源の + と GND を線でつなぐ。 */
function supplies(kind, lines, entries, parts, wires) {
  const battery = parts.find(({ type }) => type === 'battery' || type === 'vsource');
  const symbolOf = (pattern) => entries.map(({ text }) => pattern.exec(text)).find((found) => found !== null)?.slice(1) ?? [];
  const [[vcc, up], [ground, down]] = [symbolOf(SUPPLY), symbolOf(GROUND)];
  const [plus, minus, names] = battery !== undefined ? [battery.from, battery.to, [battery.id]] : [up, down, [vcc, ground]];
  if (kind === 'breadboard') return rails(lines, wires);
  return plus === undefined || minus === undefined ? [] : [{ how: 'supply', marks: [plus, minus, ...names], what: `電源の ${plus} と ${minus} をつなぐ`, source: joined(lines, wires, plus, minus) }];
}

/** 抵抗の値を 100 倍にする。**意図を知らないと誤りと言えない** ので、見逃しに数えない。 */
const values = (kind, lines, parts) => parts.filter(({ type, tail }) => type === 'resistor' && /^\s+\d+(\.\d+)?k?(?=\s|$)/.test(tail)).map((part) => {
  const was = /^\s+(\S+)/.exec(part.tail)[1];
  const now = was.endsWith('k') ? `${Math.round(Number(was.slice(0, -1)) * 1000) / 10000}M` : `${Math.round(Number(was) * 100) / 1000}k`;
  return { how: 'value', marks: [part.id], what: `${part.id} の値 ${was} → ${now}`, source: lineBreak(lines, part.at, `${lines[part.at].slice(0, -part.tail.length)}${part.tail.replace(was, now)}`) };
});

/** 壊し方ごとに、多くて `most` 個。図の中でまんべんなく取る (同じ図なら、いつも同じ所)。 */
export const spread = (items, most) => (items.length <= most ? items
  : Array.from({ length: most }, (_, index) => items[Math.floor((index * items.length) / most)]));

/** 部品と線だけの字。題や見た目 (`style:` `board:`) だけが違う図を、同じ図と見分けるのに使う。 */
export const coreOf = (source) => ['parts', 'wires'].map((heading) => under(source.split('\n'), heading).map(({ text }) => text.trimEnd()).join('\n')).join('\n--\n');

export function breakagesOf(kind, source, most = 3) {
  const lines = source.split('\n');
  const entries = under(lines, 'parts');
  const parts = entries.map((entry) => partOf(kind, entry)).filter((part) => part !== null);
  const wires = under(lines, 'wires').filter(({ text }) => /^\s*- \S/.test(text));
  // 線の無い図は、記号の見本。`check: off` の図は、書いた人が検査を外している。どちらも壊さない。
  if (wires.length === 0 || /^\s+check:\s*off\s*$/m.test(source)) return [];
  return [
    cuts(kind, lines, wires), nudges(kind, lines, wires), flips(kind, lines, parts), shorts(kind, lines, parts, wires),
    supplies(kind, lines, entries, parts, wires), values(kind, lines, parts),
  ].flatMap((made) => spread(made, most));
}
