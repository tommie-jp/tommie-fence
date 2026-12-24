// 負荷の試験 (load.mjs) のうち、サーバーと話さない所。試験は load.test.mjs。
import { parseArgs } from 'node:util';
import { PUBLIC_URL } from './bench-lib.mjs';

const DEFAULT_USERS = [1, 2, 4, 8, 16, 32];
const MAX_USERS = 256;
const DEFAULT_DURATION_S = 180;
const MAX_DURATION_S = 3_600;
const DEFAULT_THINK_S = { min: 2, max: 10 };
const DEFAULT_P95_MS = 3_000;
const DEFAULT_ERROR_PERCENT = 1;
/** 回路図の題の長さの幅 (題は 60 字まで)。サーバーは同じ図を覚えて返すので、題の長さと中身を変えて、人ごとに違う図を描く様子をまねる。 */
const TITLE_LENGTHS = { from: 10, to: 60 };

/** `random` の 1 つの値から、長さも中身も違う題を作る。 */
export function titleOf(value) {
  const length = TITLE_LENGTHS.from + Math.floor(value * (TITLE_LENGTHS.to - TITLE_LENGTHS.from + 1));
  return `t${Math.floor(value * 1e12).toString(36)}`.padEnd(length, 'x').slice(0, length);
}

export const USAGE = [
  '使い方: npm run bench -- load --url <MCP のアドレス> [--users 1,2,4,8,16,32] [--duration 180] [--think 2-10]',
  '                        [--p95 3000] [--error-rate 1] [--keep-going] [--json]',
  '',
  '人が AI と図を描く使い方 (手引き → 例 → 確かめ → 描く) をまねた呼び出しを、同時の人数を増やしながら続ける。',
  'p95 の待ち時間か失敗の割合が限界を越えたら、その段で止める。',
  '',
  '  --url         測るサーバー (公開版と同じ作りの HTTP 版)。キーが要るなら環境変数 FENCE_MCP_KEY に入れる',
  '  --users       同時の人数。カンマ区切りで、小さい順に回す (既定 1,2,4,8,16,32)',
  `  --duration    1 段の長さ (秒。既定 ${DEFAULT_DURATION_S})`,
  `  --think       呼び出しの間に考える時間 (秒)。「2-10」で範囲、「0」で休まず呼ぶ (既定 ${DEFAULT_THINK_S.min}-${DEFAULT_THINK_S.max})`,
  `  --p95         限界とみる p95 の待ち時間 (ms。既定 ${DEFAULT_P95_MS})`,
  `  --error-rate  限界とみる失敗の割合 (%。既定 ${DEFAULT_ERROR_PERCENT})`,
  '  --keep-going  限界を越えても次の段へ進む',
  '  --production  公開版の本番 (使っている人がいる) に掛けることを許す。ふつうは付けない',
  '  --json        表の代わりに JSON を出す',
].join('\n');

const seconds = (name, raw, min, max) => {
  const value = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(value) || value < min || value > max) throw new Error(`${name}: ${min} から ${max} の数を書きます (書かれていたのは「${raw}」)`);
  return value;
};

function usersOf(raw) {
  if (raw === undefined) return DEFAULT_USERS;
  const users = raw.split(',').map((part) => Number(part.trim()));
  const bad = users.find((count) => !Number.isInteger(count) || count < 1 || count > MAX_USERS);
  if (bad !== undefined) throw new Error(`--users: 1 から ${MAX_USERS} の整数をカンマで区切って書きます`);
  return [...new Set(users)].sort((a, b) => a - b);
}

function thinkOf(raw) {
  const { min, max } = raw === undefined
    ? DEFAULT_THINK_S
    : (() => {
      const [low, high = low] = raw.split('-').map((part) => seconds('--think', part, 0, 600));
      if (high < low) throw new Error('--think: 「短い-長い」の順に書きます (例: 2-10)');
      return { min: low, max: high };
    })();
  return { min: min * 1_000, max: max * 1_000 };
}

/** 引数と環境変数を読む。読めなければ、直し方を書いた Error を投げる。 */
export function optionsOf(argv, env) {
  const { values } = parseArgs({
    args: argv,
    options: {
      url: { type: 'string' }, users: { type: 'string' }, duration: { type: 'string' }, think: { type: 'string' },
      p95: { type: 'string' }, 'error-rate': { type: 'string' }, 'keep-going': { type: 'boolean', default: false },
      production: { type: 'boolean', default: false }, json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) return { help: true };
  const url = values.url;
  if (url === undefined || !(URL.canParse(url) && /^https?:$/.test(new URL(url).protocol))) {
    throw new Error('--url: 測るサーバーの http:// か https:// のアドレスを書きます (例: http://127.0.0.1:8788/mcp)');
  }
  if (new URL(url).host === new URL(PUBLIC_URL).host && !values.production) {
    throw new Error('--url: 公開版の本番は、使っている人を止めます。試験用のコンテナに掛けてください (どうしてもなら --production)');
  }
  const key = env.FENCE_MCP_KEY?.trim();
  return {
    help: false,
    url,
    users: usersOf(values.users),
    durationMs: seconds('--duration', values.duration ?? String(DEFAULT_DURATION_S), 1, MAX_DURATION_S) * 1_000,
    thinkMs: thinkOf(values.think),
    limits: {
      p95Ms: seconds('--p95', values.p95 ?? String(DEFAULT_P95_MS), 1, 600_000),
      errorRate: seconds('--error-rate', values['error-rate'] ?? String(DEFAULT_ERROR_PERCENT), 0, 100) / 100,
    },
    keepGoing: values['keep-going'],
    json: values.json,
    headers: key ? { Authorization: `Bearer ${key}` } : {},
  };
}

/** 小さいほうから数えて p % の所の値 (nearest-rank)。数が無ければ null。 */
export function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

/** 呼び出しの間に考える時間 (ms)。`random` は 0 以上 1 未満を返す。 */
export const thinkMs = (random, { min, max }) => min + random() * (max - min);

/**
 * 1 人が図を 1 枚描くまでの呼び出し。AI はおよそ 手引き → (描き方の流儀) → 例 → 確かめ 2〜4 回 → 描く 1〜2 回 の順に呼ぶ。
 * `cases` は bench-lib の `casesOf` の図。`random` は 0 以上 1 未満を返す。
 */
export function sessionOf(random, cases) {
  const { kind, name, source: original } = cases[Math.floor(random() * cases.length)];
  const withDrawing = random() < 0.5;
  const moreExamples = random() < 0.3;
  const checks = 2 + Math.floor(random() * 3);
  const title = `title: ${titleOf(random())}`;
  const source = kind !== 'circuit' ? original : /^title:.*$/m.test(original) ? original.replace(/^title:.*$/m, title) : `${title}\n${original}`;
  const renders = random() < 0.3 ? 2 : 1;
  const call = (tool, args) => ({ name: tool, arguments: args });
  return [
    call('fence_guide', { kind }),
    ...(withDrawing ? [call('fence_guide', { kind, doc: 'drawing' })] : []),
    call('fence_examples', { kind }),
    ...(moreExamples ? [call('fence_examples', { kind, name })] : []),
    ...Array.from({ length: checks }, () => call('fence_check', { kind, source })),
    ...Array.from({ length: renders }, () => call('fence_render', { kind, source })),
  ];
}

/** 失敗の種類。`kind` を持つ Error (道具が断った・図が描けなかった) はそれに従う。 */
export function errorKindOf(error) {
  if (typeof error?.kind === 'string') return error.kind;
  const message = String(error?.message ?? error);
  if (error?.code === 429 || /HTTP 429/.test(message)) return '429';
  if (error?.code === 503 || /HTTP 503/.test(message)) return '503';
  if (/HTTP 5\d\d/.test(message)) return '5xx';
  if (error?.code === -32001 || /timed? ?out/i.test(message)) return 'timeout';
  if (/混んで|busy/i.test(message)) return 'busy';
  return 'other';
}

const round = (value) => (value === null ? null : Math.round(value));

/** 失敗の文面を残す長さ。 */
const SAMPLE_CHARS = 200;

/** 1 段の記録のまとめ。`records` は呼び出し 1 回 1 件 ({ name, ms, error, message? })。失敗は種類ごとに最初の文面を `samples` に残す。失敗した呼び出しは待ち時間に数えない。 */
export function summaryOf(records, durationMs) {
  const succeeded = records.filter(({ error }) => error === null);
  const errors = {};
  const samples = {};
  for (const { error, message } of records) {
    if (error === null) continue;
    errors[error] = (errors[error] ?? 0) + 1;
    if (samples[error] === undefined && message) samples[error] = message.slice(0, SAMPLE_CHARS);
  }
  const tools = {};
  for (const name of [...new Set(records.map((record) => record.name))].sort()) {
    const times = succeeded.filter((record) => record.name === name).map(({ ms }) => ms);
    tools[name] = {
      count: records.filter((record) => record.name === name).length,
      p50: round(percentile(times, 50)), p95: round(percentile(times, 95)), max: round(times.length === 0 ? null : Math.max(...times)),
    };
  }
  return {
    calls: records.length,
    perSecond: Math.round((records.length / (durationMs / 1_000)) * 10) / 10,
    p95: round(percentile(succeeded.map(({ ms }) => ms), 95)),
    errorRate: records.length === 0 ? 0 : (records.length - succeeded.length) / records.length,
    errors,
    samples,
    tools,
  };
}

const percent = (rate) => `${(rate * 100).toFixed(1)}%`;

/** 1 段が限界の内か。越えたら理由を並べる。 */
export function verdictOf({ calls, p95, errorRate }, { p95Ms, errorRate: maxErrorRate }) {
  const reasons = [
    ...(calls === 0 ? ['1 回も呼べなかった'] : []),
    ...(p95 !== null && p95 > p95Ms ? [`p95 ${p95} ms > ${p95Ms} ms`] : []),
    ...(errorRate > maxErrorRate ? [`失敗 ${percent(errorRate)} > ${percent(maxErrorRate)}`] : []),
  ];
  return { ok: reasons.length === 0, reasons };
}

const cell = (value) => (value === null || value === undefined ? '—' : String(value));

/** 段ごとの結果の表 (Markdown)。 */
export function stepTableOf(steps) {
  return [
    '| 人数 | 呼んだ数 | 1 秒あたり | p95 (全体, ms) | 描く p50 | 描く p95 | 失敗 | 失敗の内訳 | 判定 |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |',
    ...steps.map(({ users, summary, verdict }) => {
      const render = summary.tools.fence_render ?? {};
      const errors = Object.entries(summary.errors).map(([kind, count]) => `${kind}: ${count}`).join(', ');
      const judged = verdict.ok ? '可' : `否 (${verdict.reasons.join('、')})`;
      return `| ${[users, summary.calls, summary.perSecond, cell(summary.p95), cell(render.p50), cell(render.p95), percent(summary.errorRate), errors || '—', judged].join(' | ')} |`;
    }),
  ].join('\n');
}
