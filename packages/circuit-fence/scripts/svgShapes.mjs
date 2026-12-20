// TeX (circuitikz) に描かせた SVG から、記号の形を読み出す道具。symbols.mjs (2 端子) と multipoles.mjs (多端子) が使う。

/** 図の線の太さ (pt)。形はこの太さで取り出す。 */
export const WIRE = 0.8;

export const round = (value) => Math.round(value * 1000) / 1000;

/** パスの d を、絶対座標の命令の並びにする。 */
export function absolute(d) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const out = [];
  let at = 0;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let command = '';
  // 直前の 3 次曲線の 2 つめの制御点。`s` (なめらかにつなぐ曲線) は、これを今の点で折り返した点から始める。
  let handle = null;
  const number = () => Number(tokens[at++]);
  // 弧の 2 つの旗は 1 桁ずつ。「10」と詰めて書かれることがある。
  const flag = () => {
    const token = tokens[at];
    if (token.length > 1 && /^[01]/.test(token)) {
      tokens[at] = token.slice(1);
      return Number(token[0]);
    }
    at += 1;
    return Number(token);
  };
  while (at < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[at])) command = tokens[at++];
    const relative = command === command.toLowerCase();
    const bx = relative ? x : 0;
    const by = relative ? y : 0;
    switch (command.toLowerCase()) {
      case 'm':
        x = bx + number(); y = by + number(); startX = x; startY = y;
        out.push(['M', x, y]);
        command = relative ? 'l' : 'L';
        break;
      case 'l': x = bx + number(); y = by + number(); out.push(['L', x, y]); break;
      case 'h': x = bx + number(); out.push(['L', x, y]); break;
      case 'v': y = by + number(); out.push(['L', x, y]); break;
      case 'c': {
        const [x1, y1, x2, y2] = [bx + number(), by + number(), bx + number(), by + number()];
        x = bx + number(); y = by + number();
        out.push(['C', x1, y1, x2, y2, x, y]);
        handle = [x2, y2];
        continue;
      }
      case 's': {
        const [x1, y1] = handle === null ? [x, y] : [2 * x - handle[0], 2 * y - handle[1]];
        const [x2, y2] = [bx + number(), by + number()];
        x = bx + number(); y = by + number();
        out.push(['C', x1, y1, x2, y2, x, y]);
        handle = [x2, y2];
        continue;
      }
      case 'a': {
        const [rx, ry, turn] = [number(), number(), number()];
        const [large, sweep] = [flag(), flag()];
        x = bx + number(); y = by + number();
        out.push(['A', rx, ry, turn, large, sweep, x, y]);
        break;
      }
      case 'z': x = startX; y = startY; out.push(['Z']); break;
      default: throw new Error(`知らないパスの命令: ${command}`);
    }
    handle = null;
  }
  return out;
}

/** 命令の並びを、原点を (cx, cy) に移す。 */
export const moved = (commands, cx, cy) => commands.map(([name, ...values]) => {
  if (name === 'Z') return [name];
  if (name === 'A') return [name, ...values.slice(0, 5), round(values[5] - cx), round(values[6] - cy)];
  return [name, ...values.map((value, index) => round(value - (index % 2 === 0 ? cx : cy)))];
});

/** SVG を、パスと字の並びにほどく。色と太さは器 (`<g>`) から受け継ぐ。 */
export function elementsOf(svg) {
  const stack = [{}];
  const elements = [];
  const attributesOf = (text) => Object.fromEntries([...text.matchAll(/([a-z-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));
  for (const [, close, tag, body, self, inner] of svg.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>(?:([^<]*)(?=<\/text>))?/g)) {
    if (tag === 'svg') continue;
    if (close === '/') {
      if (tag === 'g') stack.pop();
      continue;
    }
    const look = { ...stack.at(-1), ...attributesOf(body) };
    if (tag === 'g') stack.push(look);
    else if (tag === 'path') elements.push({ kind: 'path', look });
    else if (tag === 'text') elements.push({ kind: 'text', look, text: inner ?? '' });
    void self;
  }
  return elements;
}

export const textAt = ({ look }) => {
  const move = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(look.transform ?? '');
  return { x: Number(look.x) + Number(move?.[1] ?? 0), y: Number(look.y) + Number(move?.[2] ?? 0), size: Number(look['font-size']) };
};

/** パスの見た目。太さは図の線の太さとの比、塗りは 3 通り。 */
export const lookOf = ({ look }) => ({
  width: look.stroke === 'none' ? 0 : round(Number(look['stroke-width'] ?? WIRE) / WIRE),
  fill: look.fill === 'none' ? 'none' : look.fill === '#fff' ? 'paper' : 'ink',
  ...(look['stroke-linejoin'] === undefined ? {} : { join: look['stroke-linejoin'] }),
  ...(look['stroke-linecap'] === undefined ? {} : { cap: look['stroke-linecap'] }),
  // 点線 (リレーの連動の線)。TeX は親の \`<g>\` に模様を書く。
  ...(look['stroke-dasharray'] === undefined ? {} : { dash: look['stroke-dasharray'] }),
});

/** 点の丸の半径 (pt)。線の太さの半分より小さく、外枠を広げない。 */
export const DOT = 0.05;

/** 点の色。形のパスと見分ける (dvisvgm は同じ見た目の塗りを 1 本のパスにまとめるので、色で分ける)。 */
export const DOT_COLOR = 'red';

/**
 * 点のパスから、点ごとの真ん中を打った順に読む。まとめられたパスは `M` ごとに切る。
 * 丸は横の端から始まる弧 2 本なので、終点の左右の真ん中と、その高さが真ん中。
 */
export function dotCentres(paths) {
  const commands = paths.flatMap((path) => absolute(path.look.d));
  const pieces = [];
  for (const command of commands) {
    if (command[0] === 'M') pieces.push([]);
    if (command[0] !== 'Z') pieces.at(-1)?.push(command.slice(-2));
  }
  return pieces.filter((ends) => ends.length > 1).map((ends) => {
    const xs = ends.map(([x]) => x);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, ends[0][1]];
  });
}

/** TeX の記号のフォントは、字を Unicode ではなくフォントの中の番号で持つ。出てくる物だけ字に直す。 */
export const GLYPHS = { 'cmsy10:¡': '−', 'cmsy10:¸': '≥' };

/** TeX の字を Unicode の字にする (フォントの中の番号で持つ字だけ直す)。 */
export const glyphText = (font, text) => GLYPHS[`${font}:${text}`] ?? text;

/** 太さを変えた図で比べる線の太さ (pt)。図の線の太さの 2 倍。 */
export const THICK_WIRE = 1.6;

/**
 * 2 つの形 (パスや字の並び) が、数の差 0.02 pt まで同じか。線の太さを変えて描かせた図と比べ、
 * 形が太さで変わる記号 (矢じり・XOR の 2 本目の弧) を見分ける。
 */
export function sameShape(a, b) {
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((one, index) => sameShape(one, b[index]));
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 0.02;
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => sameShape(a[key], b[key]));
  }
  return a === b;
}

/** 太さ `wire` の図から取り出したパスの幅を、図の線の太さとの比に直す (`lookOf` は 0.8 pt で割っている)。 */
export const widthsAt = (paths, wire) => paths?.map((path) => ({ ...path, width: round((path.width * WIRE) / wire) }));

/** 太さで按分できるかを確かめる線の太さ (pt)。0.8 pt と THICK_WIRE の形から、この太さの形が当たれば按分できる。 */
export const CHECK_WIRES = [0.4, 2.4];

/** 同じ組み立ての 2 つの形を、数だけ `t` で按分する (0 で a、1 で b)。組み立てが違えば null。 */
export function lerpShape(a, b, t) {
  if (typeof a === 'number' && typeof b === 'number') return round(a + (b - a) * t);
  if (Array.isArray(a) !== Array.isArray(b)) return null;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return null;
    const items = a.map((one, index) => lerpShape(one, b[index], t));
    return items.includes(null) ? null : items;
  }
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return null;
    const entries = keys.map((key) => [key, lerpShape(a[key], b[key], t)]);
    return entries.some(([, value]) => value === null) ? null : Object.fromEntries(entries);
  }
  return a === b ? a : null;
}

/**
 * 太さで形の変わる記号の、THICK_WIRE の形のうち 0.8 pt の形と違う欄だけ。どの欄も太さに比例して動く
 * (CHECK_WIRES の太さの形が按分で当たる) ときだけ返し、そうでなければ null (その記号はほかの太さの図で TeX に任せる)。
 * 形はどれも `widthsAt` で線の幅を図の線の太さとの比に直してから渡す。
 */
export function thickOf(base, thick, checks) {
  const keys = Object.keys(base).filter((key) => !sameShape(base[key], thick[key]));
  if (keys.length === 0 || Object.keys(thick).length !== Object.keys(base).length) return null;
  for (const [wire, shape] of checks) {
    const t = (wire - WIRE) / (THICK_WIRE - WIRE);
    const guess = lerpShape(base, thick, t);
    if (guess === null || !sameShape(guess, shape)) return null;
  }
  return Object.fromEntries(keys.map((key) => [key, thick[key]]));
}
