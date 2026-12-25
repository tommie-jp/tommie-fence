// 人の書いた LTspice の `.cir` を読む (純関数)。回路の部分だけを取り、動作点 (直流) で回せる字に直す。

const SCALES = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, µ: 1e-6, μ: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };

/** SPICE の数。`1Meg` は 10^6、`1M` は 10^-3。読めなければ null。 */
export function numberOf(text) {
  const found = /^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)(meg|[tgkmunpfµμ])?[a-zΩ]*$/i.exec(text ?? '');
  return found === null ? null : Number(found[1]) * (SCALES[found[2]?.toLowerCase()] ?? 1);
}

/** 素子の種類ごとの、節点の数。 */
const PINS = { R: 2, C: 2, L: 2, D: 2, V: 2, I: 2, B: 2, Q: 3, J: 3, M: 4 };

/** 続きの行 (`+`) をつなぎ、注と空の行を落とす。1 行目は SPICE の決まりで題。 */
const linesOf = (text) => text.replaceAll('\r', '').replaceAll(/\n\+/g, ' ').split('\n').slice(1)
  .map((line) => line.replace(/\s;.*$/, '').trim()).filter((line) => line !== '' && !line.startsWith('*'));

/** 動作点では要らない行。`.step` は、`.param` の最初の値で回す。 */
const DROPPED = /^\.(step|meas|measure|tran|ac|dc|op|noise|four|save|plot|print|options?|backanno|end|probe|tf|temp)\b/i;

export function readCir(text) {
  const kept = [];
  let inside = false;
  const elements = [];
  const params = new Map();
  for (const line of linesOf(text)) {
    if (DROPPED.test(line)) continue;
    kept.push(line);
    if (/^\.subckt\b/i.test(line)) inside = true;
    for (const [, name, value] of /^\.param\b/i.test(line) ? line.matchAll(/(\w+)\s*=\s*([^\s=]+)(?=\s|$)/g) : []) params.set(name.toLowerCase(), value);
    const words = line.split(/\s+/);
    const count = PINS[line[0].toUpperCase()];
    if (!inside && count !== undefined) elements.push({ id: words[0].toUpperCase(), kind: line[0].toUpperCase(), nodes: words.slice(1, count + 1).map((node) => node.toLowerCase()), value: words[count + 1] ?? null });
    if (/^\.ends\b/i.test(line)) inside = false;
  }
  const settled = elements.map((one) => {
    const named = /^\{(\w+)\}$/.exec(one.value ?? '')?.[1].toLowerCase();
    return { ...one, value: numberOf(named === undefined ? one.value : params.get(named)) };
  });
  return { elements: settled, deck: ['* cir', ...kept, '.op', '.end', ''].join('\n') };
}
