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

/** 括弧の外のカンマで分ける (`V(a,b)` の中では切らない)。 */
function argumentsOf(text) {
  const [parts, last] = [...text].reduce(([done, now, depth], char) => {
    if (char === ',' && depth === 0) return [[...done, now], '', 0];
    return [done, now + char, depth + (char === '(' ? 1 : char === ')' ? -1 : 0)];
  }, [[], '', 0]);
  return [...parts, last].map((one) => one.trim());
}

/** 開き括弧の次の番地から見た、対になる閉じ括弧の番地。無ければ -1。 */
function closingOf(text, from) {
  let depth = 1;
  for (let at = from; at < text.length; at += 1) {
    depth += text[at] === '(' ? 1 : text[at] === ')' ? -1 : 0;
    if (depth === 0) return at;
  }
  return -1;
}

/** 直流での伝達関数 (`E1 o 0 LAPLACE {入力} = {s の式}`) を、s = 0 の利得のかけ算に直す。動作点だけをくらべるので、これで足りる。 */
const flattened = (line) => line.replace(/^(E\S*\s+\S+\s+\S+)\s+LAPLACE\s+\{([^{}]*)\}\s*=?\s*\{([^{}]*)\}\s*$/i,
  (_, head, input, gain) => `B${head} V = (${input})*(${gain.replaceAll(/\bs\b/gi, '0').replaceAll(/\bpi\b/gi, String(Math.PI))})`);

/**
 * LTspice だけの書き方を、同じ意味の ngspice の字に直す。
 *   - `limit(x, a, b)` は 3 つの真ん中の値。ngspice は同じ名前を別の意味に読み、断らずに違う答えを出す (オペアンプの出力が 0 V になる)
 *   - `if(条件, a, b)` は `ternary_fcn`。そのまま渡すと、返事をせずに止まる
 *   - `E… LAPLACE` は読めない
 */
export const forNgspice = (line) => withoutLimit(flattened(line).replaceAll(/\bif\(/gi, 'ternary_fcn('));

function withoutLimit(line) {
  const found = /\blimit\(/i.exec(line);
  if (found === null) return line;
  const from = found.index + found[0].length;
  const end = closingOf(line, from);
  const given = end < 0 ? [] : argumentsOf(line.slice(from, end));
  if (given.length !== 3) return line;
  const [x, a, b] = given.map((one) => `(${withoutLimit(one)})`);
  return `${line.slice(0, found.index)}(min(max(${x},min(${a},${b})),max(${a},${b})))${withoutLimit(line.slice(end + 1))}`;
}

/** 動作点では要らない行。`.step` は、`.param` の最初の値で回す。 */
const DROPPED = /^\.(step|meas|measure|tran|ac|dc|op|noise|four|save|plot|print|options?|backanno|end|probe|tf|temp)\b/i;

/** 時間・周波数で動く電源の書き方。 */
const WAVES = /\b(?:sine?|pulse|pwl|exp|sffm)\s*\(/i;

/** `{式}` の数。`.param` の名前と四則だけを読む。読めなければ null。 */
function settle(expression, params, depth = 0) {
  if (depth > 8) return null;
  const filled = expression.replaceAll(/(?<![\w.])[a-z_]\w*/gi, (name) => {
    const written = params.get(name.toLowerCase());
    const value = written === undefined ? null : /^\{.*\}$/.test(written) ? settle(written.slice(1, -1), params, depth + 1) : numberOf(written);
    return value === null ? name : `(${value})`;
  });
  if (!/^(?:[\d.]+(?:e[+-]?\d+)?|[-+*/()\s])+$/i.test(filled)) return null;
  try {
    const value = Function(`"use strict"; return (${filled});`)();
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** `.step param 名前 list 値 …` の最初の値。`.param` に無い名前は、これで回す。 */
const firstSteps = (lines) => new Map(lines.flatMap((line) => {
  const found = /^\.step\s+param\s+(\w+)\s+(?:list\s+)?(\S+)/i.exec(line);
  return found === null ? [] : [[found[1].toLowerCase(), found[2]]];
}));

/** `.step` と `.dc` で振っている物の名前 (`.param` と電源)。 */
const sweptIn = (lines) => new Set(lines.flatMap((line) => {
  const found = /^\.step\s+(?:(?:lin|dec|oct)\s+)?(?:param\s+)?(\w+)/i.exec(line) ?? /^\.dc\s+(\w+)/i.exec(line);
  return found === null ? [] : [found[1].toLowerCase()];
}));

/**
 * IC (`X…`) につながっている、振っていない直流の電源のいちばん高い電圧と低い電圧 (GND は 0 V)。
 * オペアンプの電源と見る。1 つも無ければ null (電源を入れていない理想のモデル)。
 */
function supplyIn(elements, chips) {
  const rails = new Map(elements.filter(({ kind, nodes, value, isDriven }) => kind === 'V' && nodes[1] === '0' && value !== null && !isDriven).map(({ nodes, value }) => [nodes[0], value]));
  const volts = chips.flat().flatMap((node) => (rails.has(node) ? [rails.get(node)] : []));
  const [vp, vn] = [Math.max(0, ...volts), Math.min(0, ...volts)];
  return vp > vn ? { vp, vn } : null;
}

export function readCir(text) {
  const lines = linesOf(text);
  const swept = sweptIn(lines);
  const models = [];
  const chips = [];
  const kept = [];
  let inside = false;
  const elements = [];
  const params = new Map();
  for (const line of lines) {
    if (DROPPED.test(line)) continue;
    kept.push(forNgspice(line));
    if (!inside && /^\.model\b/i.test(line)) models.push(line);
    if (/^\.subckt\b/i.test(line)) inside = true;
    for (const [, name, value] of /^\.param\b/i.test(line) ? line.matchAll(/(\w+)\s*=\s*([^\s=]+)(?=\s|$)/g) : []) params.set(name.toLowerCase(), value);
    const words = line.split(/\s+/);
    const count = PINS[line[0].toUpperCase()];
    if (!inside && count !== undefined) elements.push({ id: words[0].toUpperCase(), kind: line[0].toUpperCase(), nodes: words.slice(1, count + 1).map((node) => node.toLowerCase()), value: words[count + 1] ?? null, model: words[count + 1]?.toLowerCase() ?? null, rest: words.slice(count + 1).join(' ') });
    if (!inside && /^X/i.test(line)) chips.push(words.slice(1).map((node) => node.toLowerCase()));
    if (/^\.ends\b/i.test(line)) inside = false;
  }
  const unset = [...firstSteps(lines)].filter(([name]) => !params.has(name));
  for (const [name, value] of unset) params.set(name, value);
  const settled = elements.map(({ rest, ...one }) => {
    const named = /^\{(\w+)\}$/.exec(one.value ?? '')?.[1].toLowerCase();
    // 実験の条件として動かしている電源。図の電源と電圧が違っていても、図の読み違いではない。
    const isDriven = one.kind === 'V' && (WAVES.test(rest) || swept.has(one.id.toLowerCase()) || (/\{(.*)\}/.exec(rest)?.[1].toLowerCase().match(/[a-z_]\w*/g) ?? []).some((name) => swept.has(name)));
    return { ...one, isDriven, value: numberOf(named === undefined ? one.value : params.get(named)) };
  });
  const filled = models.map((line) => line.replaceAll(/\{([^{}]*)\}/g, (whole, inner) => settle(inner, params) ?? whole));
  return { elements: settled, supply: supplyIn(settled, chips), models: new Map(filled.map((line) => [line.split(/[\s(]+/)[1].toLowerCase(), line])), skipsOp: lines.some((line) => /^\.tran\b.*\buic\b/i.test(line)),
    deck: ['* cir', ...unset.map(([name, value]) => `.param ${name}=${value}`), ...kept, '.op', '.end', ''].join('\n') };
}
