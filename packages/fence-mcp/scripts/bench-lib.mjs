// 速さの計測 (bench.mjs) のうち、サーバーと話さない所。試験は bench.test.mjs。
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

export const PUBLIC_URL = 'https://fence-mcp.tommie.jp/mcp';
export const SIZES = ['small', 'medium', 'large'];
export const MAX_RUNS = 10;
const DEFAULT_RUNS = 3;

/**
 * 例の名前と、その中の何番目のフェンスか。**替えると前の数字と比べられなくなる。**
 * 見本の一覧や誤りの見本ではなく、実際の回路の図を選ぶ (記号を並べただけの図は、普通の図より何倍も遅い)。
 */
const CASES = {
  circuit: { small: ['00-led', 1], medium: ['04-non-inverting-amp', 1], large: ['02-parts', 6] },
  breadboard: { small: ['01-led', 1], medium: ['07-pico', 1], large: ['17-soft-fpga-td4', 2] },
  perfboard: { small: ['00-led', 1], medium: ['10-smd', 1], large: ['07-device', 2] },
  copper: { small: ['00-through', 1], medium: ['05-coupled', 1], large: ['09-sheets', 1] },
  vna: { small: ['05-scale', 2], medium: ['02-parts', 1], large: ['01-traces', 2] },
  scope: { small: ['00-rc-charging', 1], medium: ['03-rectifier', 3], large: ['08-trigger-lc', 2] },
  spectrum: { small: ['02-ad-harmonics', 1], medium: ['00-harmonics', 1], large: ['04-two-paths', 2] },
  graph: { small: ['02-diode', 1], medium: ['03-reactance', 1], large: ['04-solar', 1] },
  logic: { small: ['02-uart', 1], medium: ['00-counter', 1], large: ['04-spi-byte', 1] },
};

export const KINDS = Object.keys(CASES);

/** フェンスの書き出しの名前が、種類の名前と違う物。 */
const FENCE_NAMES = { breadboard: 'bread(?:board)?', perfboard: 'perf(?:board)?' };

/** Markdown の中の、その種類の n 番目 (1 始まり) のフェンスの中身。 */
export function fenceOf(markdown, kind, nth) {
  const fences = [...markdown.matchAll(new RegExp(`^\`\`\`${FENCE_NAMES[kind] ?? kind}[ \\t]*\\r?\\n([\\s\\S]*?)^\`\`\``, 'gm'))];
  const found = fences[nth - 1];
  if (found === undefined) throw new Error(`${kind} のフェンスは ${fences.length} 枚で、${nth} 番目がありません`);
  return found[1];
}

/** 測る図。`packages` はモノレポの packages/ のパス。 */
export function casesOf(packages, sizes) {
  return sizes.flatMap((size) => KINDS.map((kind) => {
    const [name, nth] = CASES[kind][size];
    const folder = join(packages, `${kind}-fence`, 'examples');
    if (!readdirSync(folder).includes(`${name}.md`)) throw new Error(`例がありません: ${join(folder, `${name}.md`)}`);
    return { size, kind, name, nth, source: fenceOf(readFileSync(join(folder, `${name}.md`), 'utf8'), kind, nth) };
  }));
}

/**
 * 回路図の題を、指定の長さの字に替える。サーバーは同じ TeX の図を覚えておいて返すので、初めて描く時間は、
 * TeX が変わらないと測れない。**題は字の幅だけが TeX に入る** — 中身ではなく長さを変える。
 */
export function retitled(source, length) {
  const title = `title: ${'x'.repeat(length)}`;
  return /^title:.*$/m.test(source) ? source.replace(/^title:.*$/m, title) : `${title}\n${source}`;
}

/** 初めて描いたはずの時間が、覚えた図を返す時間と変わらない = 前の誰かが描いた図が返った。 */
export const looksCached = (first, again) => first < again * 2;

export function median(values) {
  if (values.length === 0) throw new Error('数がありません');
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * 次に呼ぶまで待つ時間 (ms)。どの 60 秒にも `perMinute` 回までに収める。公開版は相手 1 人の回数に上限があり、
 * 越えると 429 で断られる。`sent` は今までに呼んだ時刻 (古い順)。
 */
export function waitFor(sent, now, perMinute) {
  if (sent.length < perMinute) return 0;
  return Math.max(0, sent[sent.length - perMinute] + 60_000 - now);
}

export const USAGE = [
  '使い方: npm run bench -- [--public | --url <MCP のアドレス>] [--size small,medium,large] [--runs 3] [--json]',
  '',
  '  (なし)     手元版 (dist/server.cjs) を起こして測る',
  `  --public   公開版 (${PUBLIC_URL}) を測る`,
  '  --url      ほかの場所で動いている公開版を測る',
  '  --size     測る規模。カンマ区切り (既定は 3 つとも)',
  `  --runs     1 枚を何回ずつ測るか (1 から ${MAX_RUNS}。既定 ${DEFAULT_RUNS})`,
  '  --json     表の代わりに JSON を出す',
].join('\n');

/** 引数を読む。読めなければ、直し方を書いた Error を投げる。 */
export function optionsOf(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      public: { type: 'boolean', default: false }, url: { type: 'string' }, size: { type: 'string' },
      runs: { type: 'string' }, json: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.public && values.url !== undefined) throw new Error('--public と --url は、どちらか 1 つを書きます');
  const url = values.public ? PUBLIC_URL : values.url;
  if (url !== undefined && !(URL.canParse(url) && /^https?:$/.test(new URL(url).protocol))) {
    throw new Error(`--url: http:// か https:// で始まるアドレスを書きます (例: ${PUBLIC_URL})`);
  }
  const asked = values.size === undefined ? SIZES : values.size.split(',').map((size) => size.trim());
  const unknown = asked.find((size) => !SIZES.includes(size));
  if (unknown !== undefined) throw new Error(`--size: 「${unknown}」は知りません (書けるのは ${SIZES.join(', ')})`);
  const runs = Number(values.runs ?? DEFAULT_RUNS);
  if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) throw new Error(`--runs: 1 から ${MAX_RUNS} の整数を書きます`);
  return { url, sizes: SIZES.filter((size) => asked.includes(size)), runs, json: values.json, help: values.help };
}

const SIZE_NAMES = { small: '簡単', medium: '中規模', large: '大規模' };

const cellOf = (times) => (times.length === 0
  ? '失敗'
  : `${Math.round(median(times))} (${Math.round(Math.min(...times))}–${Math.round(Math.max(...times))})`);

/** 結果の表 (Markdown)。`rows` は 1 枚 1 件で、`first` が描いた時間、`again` が回路図の 2 回目の時間。 */
export function tableOf(rows, sizes) {
  const line = (name, kind, key) =>
    `| ${[name, ...sizes.map((size) => cellOf(rows.find((row) => row.kind === kind && row.size === size)[key]))].join(' | ')} |`;
  return [
    `| 種類 | ${sizes.map((size) => SIZE_NAMES[size]).join(' | ')} |`,
    `| --- |${' ---: |'.repeat(sizes.length)}`,
    ...KINDS.flatMap((kind) => (kind === 'circuit'
      ? [line('circuit (初めて)', kind, 'first'), line('circuit (2 回目)', kind, 'again')]
      : [line(kind, kind, 'first')])),
  ].join('\n');
}
