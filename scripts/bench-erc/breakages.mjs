// 図を 1 か所だけ壊す (純関数)。どのピンが入力・出力・電源かは、KiCad の記号に書いてある種類で決める (material.mjs)。
import { spread } from '../bench-misses/breakages.mjs';

/** 壊し方。`about` は表に出す言葉。 */
export const HOWS = {
  input: '入力ピンの線を抜いた',
  output: '出力どうしを線でつないだ',
  power: 'IC の電源ピンの線を抜いた',
  unit: 'ユニットを描き忘れた',
  label: '端子 (port) の線を抜いた',
};

/** 1 枚の図で、同じ壊し方を試す数。大きい図だけで点が決まらないようにする。 */
export const PER_HOW = 2;

/** 項目が 1 つも無くなった見出しを消す (空の見出しは、書き方の誤りになる)。 */
function withoutEmpty(lines, heading) {
  const at = lines.findIndex((text) => new RegExp(`^${heading}:\\s*$`).test(text));
  if (at < 0) return lines;
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((text) => /^[A-Za-z]/.test(text));
  const isEmpty = !(end < 0 ? rest : rest.slice(0, end)).some((text) => /^\s*- /.test(text));
  return isEmpty ? lines.filter((_, index) => index !== at) : lines;
}

/**
 * 当たった端 (`isHit`) を、線の行から外す。`1,1 -- U1.3 -- 5,1` の途中なら 2 つに分かれ、相手の無くなった端は消える。
 * 1 行に 1 本の経路を書いた `- a -- b` の形だけを扱い、ほかの形なら null。
 */
export function withoutEnds({ source, wires }, isHit) {
  const hit = new Set(wires.filter(({ ends }) => ends.some(isHit)).map(({ line }) => line));
  if (hit.size === 0) return null;
  const lines = source.split('\n');
  const put = new Map();
  for (const line of hit) {
    const text = lines[line - 1] ?? '';
    const own = wires.filter((wire) => wire.line === line);
    if (!/^\s*- [^{[]/.test(text)) return null;
    const runs = [[own[0].ends[0]]];
    for (const { ends: [, to], operator } of own) runs.at(-1).push(operator, to);
    const kept = runs[0].reduce((all, one, at, list) => {
      if (at % 2 === 1) return all;
      if (isHit(one)) return [...all, []];
      const last = all.at(-1);
      return [...all.slice(0, -1), last.length === 0 ? [one.text] : [...last, list[at - 1], one.text]];
    }, [[]]).filter((run) => run.length > 1);
    put.set(line, kept.map((run) => `${/^\s*/.exec(text)[0]}- ${run.join(' ')}`));
  }
  const left = lines.flatMap((text, at) => put.get(at + 1) ?? [text]);
  return withoutEmpty(left, 'wires').join('\n');
}

const pinned = (pin) => (end) => end.id === pin.id && end.pin === pin.pin;

const cutPins = (material, how, type) => material.pins.filter((pin) => pin.type === type && pin.net !== null)
  .map((pin) => ({ how, marks: [pin.id], what: `${pin.id}.${pin.name}`, source: withoutEnds(material, pinned(pin)) }));

/** 違うネットの出力 2 本を、線 1 本でつなぐ。 */
function joinOutputs(material) {
  const outputs = material.pins.filter(({ type, net }) => type === 'output' && net !== null);
  const last = Math.max(0, ...material.wires.map(({ line }) => line));
  const lines = material.source.split('\n');
  if (last === 0 || !/^\s*- [^{[]/.test(lines[last - 1] ?? '')) return [];
  const indent = /^\s*/.exec(lines[last - 1])[0];
  return outputs.flatMap((one, at) => {
    const other = outputs.slice(at + 1).find(({ net }) => net !== one.net);
    if (other === undefined) return [];
    const wire = `${one.text} -- ${other.text}`;
    return [{ how: 'output', marks: [one.id, other.id], what: wire, source: [...lines.slice(0, last), `${indent}- ${wire}`, ...lines.slice(last)].join('\n') }];
  });
}

/** ユニットを分けて描いた部品の、1 つを消す。残りのユニットが 1 つも無くなる物は、部品ごと消えるので除く。 */
const dropUnits = (material) => material.units.filter(({ id, base }) => material.units.some((one) => one.base === base && one.id !== id)).map(({ id, base, line }) => {
  const lines = (withoutEnds(material, (end) => end.id === id) ?? material.source).split('\n');
  const at = lines.findIndex((text, index) => index === line - 1 && text.trim().startsWith(`${id}:`));
  const escaped = id.replaceAll(/[^\w]/g, '\\$&');
  // ほかの所でこのユニットを名指す行: 使わない印 (`- U1B.6`) と、注釈 (`- circle U1B`)。
  const isNamed = new RegExp(String.raw`^\s*- (?:${escaped}\.\S+|(?:circle|arrow|text|box|line) .*(?<![\w.])${escaped}(?![\w]).*)\s*$`);
  const rest = lines.filter((text, index) => index !== at && !isNamed.test(text));
  const source = at < 0 ? null : withoutEmpty(withoutEmpty(rest, 'unused'), 'notes').join('\n')
    .replace(/^unused:.*$/m, (list) => list.replaceAll(new RegExp(String.raw`(?<=[[ ,])${escaped}\.[^,\]]+,? ?`, 'g'), '').replace(/, *\]/, ']').replace(/^unused: *\[ *\]$/, ''));
  return { how: 'unit', marks: [id, base], what: id, source };
});

const cutPorts = (material) => material.ports.map(({ id, at }) => ({ how: 'label', marks: [id], what: `${id} (${at})`, source: withoutEnds(material, (end) => end.at === at) }));

/** 壊した図の並び。`{ how, marks, what, source }`。同じ壊し方は `perHow` 個まで。 */
export function breakagesOf(material, perHow = PER_HOW) {
  const all = [...cutPins(material, 'input', 'input'), ...joinOutputs(material), ...cutPins(material, 'power', 'power_in'), ...dropUnits(material), ...cutPorts(material)]
    .filter(({ source }) => source !== null && source !== material.source);
  return Object.keys(HOWS).flatMap((how) => spread(all.filter((one) => one.how === how), perHow));
}
