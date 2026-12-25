// `fence_compare` の問題作り: 同じ回路を描いた 2 枚の組を選び、片方を 1 か所だけ壊す (純関数)。
// **道具の答えを使わずに選ぶ。** 道具が「同じ」と言う組だけを選ぶと、言い過ぎが点に出ない。
import { breakagesOf, coreOf, spread } from '../bench-misses/breakages.mjs';

const FENCE = /^```(circuit|bread(?:board)?|perf(?:board)?|copper|vna|scope|spectrum|graph|logic)\b.*\n([\s\S]*?)^```/gm;
export const KIND = { circuit: 'circuit', bread: 'breadboard', perf: 'perfboard' };

/** 図の外から電気を入れる物・測る物・名札。2 枚で描き方が違うのが普通なので、同じ回路かを決めるのに使わない。 */
const OUTSIDE = /^(vcc|vee|ground|port|node|label|device|battery|solar|vsource|isource|sine|square|triangle|voltmeter|ammeter|detector|scope|antenna)$/;

/** 文書の中の図。`{ index, name, source, at }` (index は道具に渡す番号、at は本文の始まる所)。 */
export const figuresOf = (markdown) => [...markdown.matchAll(FENCE)].map((found, index) => ({
  index: index + 1, name: found[1].replace(/board$/, ''), source: found[2], at: found.index + found[0].indexOf('\n') + 1,
}));

/** `parts:` の部品。1 行の形と、`type:` を下に書く形の両方を読む。 */
export function partsOf(source) {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => /^parts:\s*$/.test(line));
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^[^\s#]/.test(line));
  const body = end < 0 ? rest : rest.slice(0, end);
  return body.flatMap((line, row) => {
    const [, id, inline] = /^\s{1,4}([\w$]+):\s*(\S.*)?$/.exec(line) ?? [];
    if (id === undefined || /^(type|at|pins|model|label|value|size)$/.test(id)) return [];
    const type = inline?.split(/\s+/)[0] ?? body.slice(row + 1, row + 8).map((next) => /^\s+type:\s*(\S+)/.exec(next)?.[1]).find((one) => one !== undefined) ?? '';
    return [{ id, type, text: inline ?? '' }];
  });
}

const plainPartsOf = (source) => partsOf(source).filter(({ type }) => !OUTSIDE.test(type));

/** 同じ回路を描いた組か。基板の部品のほとんどが、同じ名前で回路図にもある。 */
export function isSameCircuit(circuit, board) {
  const [drawn, placed] = [plainPartsOf(circuit), plainPartsOf(board)].map((parts) => new Set(parts.map(({ id }) => id)));
  const common = [...placed].filter((id) => drawn.has(id)).length;
  return common >= 2 && common >= 0.8 * placed.size && common >= 0.8 * drawn.size;
}

/** 同じ名前で、数の値も同じ字で書いてある部品の数。 */
function sameValues(circuit, board) {
  const valueOf = ({ text }) => /\s(\d[\d.]*[a-zA-Zµ]*)\s*$/.exec(text.replace(/\s+[a-z]+=\S+/g, ''))?.[1];
  const drawn = new Map(partsOf(circuit).map((part) => [part.id, valueOf(part)]));
  return partsOf(board).filter((part) => valueOf(part) !== undefined && drawn.get(part.id) === valueOf(part)).length;
}

/** 文書の中の、回路図と基板図の組。部品の名前がそろう回路図が 2 枚以上あれば、基板図のすぐ前の 1 枚と組む (版の違う回路を続けて描く本がある)。 */
export function pairsOf(markdown) {
  const figures = figuresOf(markdown);
  const circuits = figures.filter(({ name }) => name === 'circuit');
  return figures.filter(({ name }) => name === 'bread' || name === 'perf').flatMap((here) => {
    const names = circuits.filter((base) => isSameCircuit(base.source, here.source));
    // 名前が同じで値の違う回路図が並ぶ文書 (設計を 2 通り見せる題) では、書いた値の合う方が相手。
    const most = Math.max(0, ...names.map((base) => sameValues(base.source, here.source)));
    const same = names.filter((base) => sameValues(base.source, here.source) === most);
    const base = same.findLast(({ index }) => index < here.index) ?? same[0];
    return base === undefined ? [] : [{ base, here }];
  });
}

/** 部品と線が同じ組は 1 つに数える。同じ図を使い回す本で、点が 1 つの回路に引っぱられないようにする。 */
export const pairKey = ({ base, here }) => `${coreOf(base.source)}\n==\n${coreOf(here.source)}`;

/**
 * 図を読んで、**2 枚が本当に違う**と確かめた組 (2026-12-25)。「同じ」と言わないのが正しいので、正解の組から外す。
 * 道具が「違う」と言ったことを理由に足さない。図の線を 1 本ずつたどって、違いを書けたときだけ足す。
 */
const DIFFERENT = [
  { file: '05-etc/02-radio-clock/02-radio.md', here: 3, why: '2SC1815 のピンは E C B の順なのに、基板図は真ん中をベースとしてつないでいる' },
  { file: '01-circuits/14-iq/07-iq-mw-radio.md', here: 6, why: 'LM386 の + と - の入力が、回路図と基板図で逆' },
  { file: '06-fpga/07-serial/18-spi-master-pico.md', here: 2, why: '直列の LED と抵抗の順が、回路図と基板図で逆' },
];
export const isKnownDifferent = (file, { here }) => DIFFERENT.some((one) => file.endsWith(one.file) && one.here === here.index);

const VALUE = /^\d+(\.\d+)?[pnumkMGR]?\d*$/;

/** 両方の図に同じ値で書いてある抵抗・コンデンサーなど。 */
function sharedValues(base, here) {
  const known = new Map(plainPartsOf(base).map((part) => [part.id, part.text.split(/\s+/)]));
  return plainPartsOf(here).flatMap(({ id, type, text }) => {
    if (!/^(resistor|capacitor|ecap|inductor)/.test(type)) return [];
    const value = text.split(/\s+/).slice(1).find((word) => VALUE.test(word) && known.get(id)?.includes(word));
    return value === undefined ? [] : [{ id, value }];
  });
}

const escaped = (text) => text.replaceAll(/[^\w]/g, '\\$&');

/** 基板の側の値を、1 桁違いにする (330 → 3300)。**2 枚あるので、意図を知らなくても誤りと言える。** */
const wrongValues = (base, here) => sharedValues(base, here).map(({ id, value }) => {
  const now = value.replace(/^\d+(\.\d+)?/, (number) => String(Number(number) * 10));
  return { how: 'value', marks: [id], what: `${id} の値 ${value} → ${now}`, source: here.replace(new RegExp(`^(\\s+${id}:.*\\s)${escaped(value)}(?=\\s|$)`, 'm'), `$1${now}`) };
});

/** 基板の側から部品を 1 個抜く。線はそのまま残す。 */
const dropped = (base, here) => {
  const known = new Set(plainPartsOf(base).map(({ id }) => id));
  return plainPartsOf(here).filter(({ id, text }) => known.has(id) && text !== '').map(({ id }) => ({
    how: 'drop', marks: [id], what: `${id} を抜く`, source: here.replace(new RegExp(`^\\s+${id}:.*\\n`, 'm'), ''),
  }));
};

const SWAPPED = /^(\s+)(\w+)(:\s+(?:transistor|npn|pnp|regulator)\b.*?)([a-j]\d+)\s+([a-j]\d+)\s+([a-j]\d+)(.*)$/gm;

/** トランジスターの両端のピンを入れ替える (左右を逆に挿す)。 */
const reversed = (here) => [...here.matchAll(SWAPPED)].filter((found) => !/\(\w+\)/.test(found[0])).map((found) => {
  const [line, space, id, head, one, two, three, tail] = found;
  return { how: 'turn', marks: [id], what: `${id} を裏返しに挿す`, source: here.replace(line, `${space}${id}${head}${three} ${two} ${one}${tail}`) };
});

/** 基板の側を 1 か所だけ壊した物。`most` は壊し方ごとの数。 */
export function brokenPairs({ base, here }, most = 3) {
  const common = breakagesOf(KIND[here.name], here.source, most).filter(({ how }) => how !== 'value');
  return [...common, ...spread(wrongValues(base.source, here.source), most), ...spread(dropped(base.source, here.source), most), ...spread(reversed(here.source), most)]
    .filter(({ source }) => source !== here.source);
}

/** 図 1 枚の中身を差し替えた文書。 */
export const replaced = (markdown, { at, source }, changed) =>
  `${markdown.slice(0, at)}${changed.endsWith('\n') ? changed : `${changed}\n`}${markdown.slice(at + source.length)}`;
