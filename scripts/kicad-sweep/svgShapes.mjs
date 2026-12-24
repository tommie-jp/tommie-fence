// SVG (KiCad の書き出しと、自前の図) を、線と字の座標に開く。どれも純関数。
//
// 画素では比べない: 線の太さ・字の大きさ・色はわざと変えてある。比べるのは線の通る点と、字の置き場。

/** 弧と曲線を折れ線にするときの分け方 (1 本あたり)。 */
const STEPS = 48;

const numbers = (text) => (text.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);

/** SVG の円弧 (半径は 1 つ、傾き無し) の点。 */
export function arcPoints([x1, y1], radius, isLarge, isSweep, [x2, y2]) {
  const [hx, hy] = [(x1 - x2) / 2, (y1 - y2) / 2];
  const half = Math.hypot(hx, hy);
  if (half === 0) return [[x2, y2]];
  const r = Math.max(radius, half);
  const k = Math.sqrt(Math.max(0, r * r - half * half)) / half * (isLarge === isSweep ? -1 : 1);
  const [cx, cy] = [(x1 + x2) / 2 + k * hy, (y1 + y2) / 2 - k * hx];
  const from = Math.atan2(y1 - cy, x1 - cx);
  const full = 2 * Math.PI;
  const turn = (((Math.atan2(y2 - cy, x2 - cx) - from) * (isSweep ? 1 : -1)) % full + full) % full;
  return Array.from({ length: STEPS }, (_, index) => {
    const angle = from + (isSweep ? 1 : -1) * turn * ((index + 1) / STEPS);
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  });
}

const cubicPoints = (a, b, c, d) => Array.from({ length: STEPS }, (_, index) => {
  const t = (index + 1) / STEPS;
  const u = 1 - t;
  return [0, 1].map((axis) => u ** 3 * a[axis] + 3 * u * u * t * b[axis] + 3 * u * t * t * c[axis] + t ** 3 * d[axis]);
});

/** `d` を折れ線に開く。使う命令は大文字の M L A C Z だけ (知らない命令は投げる — 黙って落とすと「無い線」に見えない)。 */
export function pathLines(d) {
  const lines = [];
  for (const [, command, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const values = numbers(rest);
    const line = lines.at(-1);
    if (command === 'M') {
      lines.push([[values[0], values[1]]]);
      for (let index = 2; index < values.length; index += 2) lines.at(-1).push([values[index], values[index + 1]]);
    } else if (command === 'L') {
      for (let index = 0; index < values.length; index += 2) line.push([values[index], values[index + 1]]);
    } else if (command === 'A') {
      for (let index = 0; index < values.length; index += 7) {
        const [radius, , , large, sweep, x, y] = values.slice(index, index + 7);
        line.push(...arcPoints(line.at(-1), radius, large === 1, sweep === 1, [x, y]));
      }
    } else if (command === 'C') {
      for (let index = 0; index < values.length; index += 6) {
        const [bx, by, cx, cy, dx, dy] = values.slice(index, index + 6);
        line.push(...cubicPoints(line.at(-1), [bx, by], [cx, cy], [dx, dy]));
      }
    } else if (command === 'Z') line.push(line[0]);
    else throw new Error(`知らないパスの命令です: ${command}`);
  }
  return lines;
}

const attributesOf = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));

const unescapeXml = (text) => text.replace(/&#x([0-9a-f]+);/gi, (_all, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_all, digits) => String.fromCodePoint(Number(digits)))
  .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&amp;', '&');

const circleLine = (cx, cy, r) => Array.from({ length: STEPS + 1 }, (_, index) => [cx + r * Math.cos((2 * Math.PI * index) / STEPS), cy + r * Math.sin((2 * Math.PI * index) / STEPS)]);

/** `style="fill:none; stroke:none;"` の値。属性 (`fill="none"`) で書いた物も読む。 */
const styleOf = (look, name) => new RegExp(`(?:^|[;\\s])${name}:\\s*([^;]+)`).exec(look.style ?? '')?.[1].trim() ?? look[name];

/** 線と図形の折れ線 (字は除く)。線も塗りも無い図形 (KiCad は枠なしの四角をこう書く) は、見えないので数えない。 */
export function linesOf(svg) {
  // KiCad は字の形も線で描く。字は `<text>` のほうで見る。
  const drawn = svg.replace(/<g class="stroked-text">[\s\S]*?<\/g>/g, '');
  const groups = [{}];
  return [...drawn.matchAll(/<(\/g|g|path|rect|circle|line)\b([^>]*)>/g)].flatMap(([, kind, tag]) => {
    if (kind === '/g') {
      groups.pop();
      return [];
    }
    const look = attributesOf(tag);
    const seen = { fill: styleOf(look, 'fill') ?? groups.at(-1)?.fill, stroke: styleOf(look, 'stroke') ?? groups.at(-1)?.stroke };
    if (kind === 'g') {
      groups.push(seen);
      return [];
    }
    if (seen.fill === 'none' && seen.stroke === 'none') return [];
    const at = (name) => Number(look[name]);
    if (kind === 'path') return pathLines(look.d ?? '');
    if (kind === 'circle') return [circleLine(at('cx'), at('cy'), at('r'))];
    if (kind === 'line') return [[[at('x1'), at('y1')], [at('x2'), at('y2')]]];
    const [x, y, right, bottom] = [at('x'), at('y'), at('x') + at('width'), at('y') + at('height')];
    return [[[x, y], [right, y], [right, bottom], [x, bottom], [x, y]]];
  });
}

/**
 * 字と置き場: 合わせる点 (`anchor` の端) を、字の高さの真ん中に直した座標で。`isUpright` は縦に寝かせた字。
 * `capOf` は字の大きさ → 大文字の高さ。
 */
export function textsOf(svg, capOf) {
  // KiCad は回転を外の `<g>` に、自前の図は `<text>` 自身に書く。
  return [...svg.matchAll(/(?:<g transform="(rotate\([^"]*\))">\s*)?<text\b([^>]*)>([\s\S]*?)<\/text>/g)].flatMap(([, outer, tag, inner]) => {
    const look = attributesOf(tag);
    const text = unescapeXml(inner.replace(/<[^>]*>/g, '')).trim();
    if (look.fill === 'gray' || text === '') return [];
    const [x, y, size] = [Number(look.x), Number(look.y), Number(look['font-size'])];
    const middle = look.dy === undefined ? y - capOf(size) / 2 : y;
    const [angle = 0, cx = 0, cy = 0] = numbers(outer ?? look.transform ?? '');
    const radians = (angle * Math.PI) / 180;
    const [dx, dy] = [x - cx, middle - cy];
    return [{
      text,
      x: cx + dx * Math.cos(radians) - dy * Math.sin(radians), y: cy + dx * Math.sin(radians) + dy * Math.cos(radians),
      anchor: look['text-anchor'] ?? 'start', isUpright: Math.abs(Math.sin(radians)) > 0.5,
    }];
  });
}

const CELL = 2;
const cellOf = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;

const distance = ([x, y], [[ax, ay], [bx, by]]) => {
  const [dx, dy] = [bx - ax, by - ay];
  const size = dx * dx + dy * dy;
  const t = size === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / size));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

const segmentsOf = (lines) => lines.flatMap((line) => (line.length === 1 ? [[line[0], line[0]]] : line.slice(1).map((point, index) => [line[index], point])));

/** 線に沿って `gap` ごとに取った点。 */
const samplesOf = (segments, gap) => segments.flatMap(([a, b]) => {
  const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap));
  return Array.from({ length: count + 1 }, (_, index) => [a[0] + ((b[0] - a[0]) * index) / count, a[1] + ((b[1] - a[1]) * index) / count]);
});

/** `lines` の点のうち、`others` のどの線からも `slack` より離れている点。 */
export function strayPoints(lines, others, slack, gap = 0.4) {
  const grid = new Map();
  for (const segment of segmentsOf(others)) {
    // 点の間に角だけ掠る升があるので、隣の升にも入れておく。
    const cells = new Set(samplesOf([segment], CELL / 2).flatMap(([x, y]) => [-CELL, 0, CELL].flatMap((dx) => [-CELL, 0, CELL].map((dy) => cellOf(x + dx, y + dy)))));
    for (const cell of cells) {
      const known = grid.get(cell);
      if (known === undefined) grid.set(cell, [segment]);
      else known.push(segment);
    }
  }
  return samplesOf(segmentsOf(lines), gap).filter(([x, y]) => !(grid.get(cellOf(x, y)) ?? []).some((segment) => distance([x, y], segment) <= slack));
}

/** `lines` を `others` に重ねるずらし方。角の点の組から、多くが一致する差を上から `count` 個。 */
export function offsetsOf(lines, others, count = 4, limit = 80) {
  const corners = (all) => [...new Map(all.flatMap((line) => [line[0], line.at(-1)]).map((point) => [point.map((value) => value.toFixed(2)).join(), point])).values()].slice(0, limit);
  const votes = new Map();
  for (const [x, y] of corners(lines)) {
    for (const [a, b] of corners(others)) {
      const key = `${Math.round((a - x) * 20)},${Math.round((b - y) * 20)}`;
      const vote = votes.get(key) ?? { count: 0, dx: 0, dy: 0 };
      votes.set(key, { count: vote.count + 1, dx: vote.dx + a - x, dy: vote.dy + b - y });
    }
  }
  const best = [...votes.values()].sort((a, b) => b.count - a.count).slice(0, count);
  return best.length === 0 ? [[0, 0]] : best.map((vote) => [vote.dx / vote.count, vote.dy / vote.count]);
}
