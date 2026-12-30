// ベンチマークの種類の表と、引数から「何をどの順に動かすか」を決める所 (純関数)。動かすのは main.mjs。
// **種類を足すときは KINDS に 1 行足す。** 測る中身は、それぞれの道具が持つ。
import { parseArgs } from 'node:util';

export const FENCES = ['breadboard', 'perfboard', 'circuit', 'copper', 'vna', 'scope', 'spectrum', 'graph', 'logic'].map((name) => `${name}-fence`);
export const AI_FOLDER = 'packages/fence-mcp/benchmark';
/** 場所を書かなかったときに測る図。 */
const EXAMPLES = FENCES.map((name) => `packages/${name}/examples`);
/** ページにしない組 (sheet.py の PAGES に無い)。 */
const PAGELESS = ['simulate', 'all'];

const GROUPS = {
  ai: 'AI に描かせて採点する',
  after: 'AI の結果を見る (AI は呼ばない)',
  mcp: 'MCP サーバーの速さ',
  draw: '図を描く時間・メモリ・大きさ (場所を書かなければ例の図)',
  check: '検査の質 (100 点満点。pin-names は不合格の数)',
  kicad: 'KiCad の記号',
};

/**
 * - `script`: package.json の命令。`workspace` があれば、そのパッケージの物
 * - `python`: AI のベンチマークの道具
 * - `figures`: 場所を取る物。書かなければ例の図
 * - `inAll`: `all` で回す物。**AI の利用枠・ほかのサーバー・Docker が要る物には付けない**
 */
export const KINDS = [
  { name: 'ai', group: 'ai', about: '組み立てる → AI に流す → 減点の理由、までを 1 回で (--help で指定の一覧)' },
  { name: 'hundred', group: 'ai', python: 'hundred.py', about: '100 点満点の題 (hundred --set asks・edits・copies --ai copilot)' },
  { name: 'why', group: 'after', python: 'why.py', about: 'ある版の回を、減点の理由と並べる (why 0.23.1 --below)' },
  { name: 'rank', group: 'after', python: 'rank.py', about: 'AI ごとの点数の表 (rank --set boards --detail)' },
  { name: 'compare', group: 'after', python: 'compare.py', about: 'MCP の 2 つの版を比べる (compare 0.17.1 0.18.0 --prompts 15,16)' },
  { name: 'sheet', group: 'after', python: 'sheet.py', about: '図を並べたページを reports/ に作る (sheet --set new)' },
  { name: 'vote', group: 'after', python: 'vote.py', about: '人が図を見て、良い・惜しい・だめを付ける' },
  { name: 'speed', group: 'mcp', script: 'speed', workspace: 'fence-mcp', inAll: true, about: '27 枚を描く時間 (--public で公開版)' },
  { name: 'load', group: 'mcp', script: 'load', workspace: 'fence-mcp', about: '同時に何人まで使えるか (--url で、試験用のサーバーに)' },
  { name: 'render', group: 'draw', script: 'profile:render', figures: true, inAll: true, about: '1 枚を描く時間と、時間の掛かる関数' },
  { name: 'memory', group: 'draw', script: 'profile:memory', figures: true, inAll: true, about: '描くときのメモリ' },
  { name: 'editor', group: 'draw', script: 'profile:editor', figures: true, inAll: true, about: 'マップのエディタの 1 回の時間' },
  { name: 'cli', group: 'draw', script: 'profile:cli', figures: true, needsBuild: true, inAll: true, about: 'CLI で検める時間とメモリ (先に CLI を組み立てる)' },
  { name: 'bundle', group: 'draw', script: 'profile:bundle', inAll: true, about: '束の大きさと内訳' },
  { name: 'build', group: 'draw', script: 'profile:build', about: 'ビルドの段ごとの時間とメモリ (全パッケージの試験も回すので長い)' },
  { name: 'misses', group: 'check', script: 'bench:misses', inAll: true, about: '正しい図をわざと 1 か所壊し、fence_check が気づくかを数える' },
  { name: 'erc', group: 'check', script: 'bench:erc', about: '壊した図に KiCad の ERC が言うことを正解にして、fence_check を採点する (Docker が要る)' },
  { name: 'tools', group: 'check', script: 'bench:tools', inAll: true, about: 'MCP の道具を 1 つずつ採点する (--only=compare で選ぶ)' },
  { name: 'pin-names', group: 'check', script: 'pin-names', inAll: true, about: '部品カードの全部を書ける姿の全部で描き、ピンの名前が図に出るかを確かめる (不合格の数。型番を書けばその部品だけ)' },
  { name: 'cir', group: 'check', script: 'bench:cir', about: '図から書き出した計算を、人の書いた LTspice の .cir とくらべる (教科書の場所を書く)' },
  { name: 'kicad', group: 'kicad', script: 'kicad:sweep', inAll: true, about: '約 23,000 個を全部描いて、崩れを探す' },
  { name: 'kicad-nets', group: 'kicad', script: 'kicad:nets', inAll: true, about: '全部のピンに線を引いて、ネットリストを確かめる' },
  { name: 'kicad-pads', group: 'kicad', script: 'kicad:pads', inAll: true, about: 'ピンの番号を、フットプリントのパッドと突き合わせる' },
  { name: 'kicad-circuits', group: 'kicad', script: 'kicad:circuits', inAll: true, about: '資料で確かめた部品を回路の中で使い、つながりと計算の数を確かめる' },
  { name: 'kicad-find', group: 'kicad', script: 'kicad:find', inAll: true, about: '公式ライブラリの部品を言葉で探し、回路図と実体図に描けるかを 100 点満点で採点する' },
  { name: 'kicad-reach', group: 'kicad', script: 'kicad:reach', inAll: true, about: '全部の記号を名前だけで道具に頼み、公開版の置き場から引いて描けるかを確かめる' },
  { name: 'kicad-image', group: 'kicad', script: 'kicad:image', inAll: false, about: '公開版のイメージを配備と同じ形で起こし、HTTP で全部の記号を頼んで、メモリの最大も見る (Docker が要る)' },
  { name: 'kicad-every', group: 'kicad', script: 'kicad:every', about: '記号の全部を回路に入れて、全部のピンがつながるかを確かめる (KiCad 込みで 6 分ほど)' },
  { name: 'kicad-compare', group: 'kicad', script: 'kicad:compare', about: 'KiCad の描いた図と比べる (Docker が要る)' },
  { name: 'kicad-roundtrip', group: 'kicad', script: 'kicad:roundtrip', about: '図を KiCad の回路図に書き、KiCad のネットリストと比べて 100 点満点で採点する (Docker が要る)' },
  { name: 'kicad-all', group: 'kicad', script: 'kicad:all', about: 'KiCad の試験だけを全部、順に' },
];

export function listOf() {
  const width = Math.max(...KINDS.map(({ name }) => name.length)) + 2;
  return [
    '使い方: npm run bench -- [--dry-run] <種類> [その種類の指定 …]',
    '',
    `  ${'all'.padEnd(width)}AI の利用枠を使わない物を、続けて全部 (${KINDS.filter(({ inAll }) => inAll).map(({ name }) => name).join('・')})`,
    ...Object.entries(GROUPS).flatMap(([group, title]) => [
      '', title, ...KINDS.filter((kind) => kind.group === group).map(({ name, about }) => `  ${name.padEnd(width)}${about}`),
    ]),
    '',
    '--dry-run は、動かすコマンドを並べるだけ。種類ごとの指定は、中の道具の --help か README にある。',
  ].join('\n');
}

export const AI_USAGE = [
  '使い方: npm run bench -- ai --ai <AI> [--set circuit] [--sets 2] [--tag <札>] [--page]',
  '',
  '  --ai       claude・claude-opus・claude-fable・claude-haiku・copilot・codex・gemini・grok (カンマ区切り)。',
  '             **各アカウントの利用枠を使う** (Claude Code は有料)。呼ぶ回数 = 題 × AI × 組',
  '  --set      題の組: circuit (既定)・boards・figures・new・hard・simulate・all',
  '  --prompts  組の代わりに題の番号 (15,16)',
  '  --sets     同じ題を何組流すか (既定 2。答えは毎回変わるので、2 組以上で見る)',
  '  --tag      MCP に付ける札。残してある札なら、組み立て直さずそれを使う。省くと版と日時から付ける',
  '  --page     終わったら、図を並べたページを reports/ に作る',
].join('\n');

const python = (file, args) => ({ command: 'python3', args: [`${AI_FOLDER}/${file}`, ...args] });

function tagOf(version, now) {
  const digits = [now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()].map((one) => String(one).padStart(2, '0'));
  return `${version}-b${digits.join('')}`;
}

function aiSteps(argv, { version, now, hasTag }) {
  const { values } = parseArgs({
    args: argv,
    options: {
      ai: { type: 'string' }, set: { type: 'string' }, prompts: { type: 'string' }, sets: { type: 'string', default: '2' },
      tag: { type: 'string' }, page: { type: 'boolean', default: false },
    },
  });
  if (values.ai === undefined) throw new Error('--ai で AI を名指しします (各アカウントの利用枠を使うため、既定はありません)。例: ai --ai copilot,codex --set boards');
  if (values.set !== undefined && values.prompts !== undefined) throw new Error('--set と --prompts は、どちらか 1 つを書きます');
  const set = values.set ?? 'circuit';
  const which = values.prompts === undefined ? ['--set', set] : ['--prompts', values.prompts];
  if (values.page && (values.prompts !== undefined || PAGELESS.includes(set))) throw new Error(`--page は、ページにできる組 1 つと使います (--prompts と ${PAGELESS.join('・')} は不可)`);
  const tag = values.tag ?? tagOf(version, now);
  return [
    ...(hasTag(tag) ? [] : [{ title: `MCP を組み立てて、札 ${tag} を付ける`, needed: true, ...python('snapshot.py', [tag]) }]),
    { title: 'AI に流す', needed: true, ...python('many.py', ['--server', tag, '--ai', values.ai, ...which, '--sets', values.sets]) },
    { title: '点と減点の理由', onOne: '目標に届かない回がある', ...python('why.py', [tag, ...which]) },
    ...(values.page ? [{ title: 'ページを作る', ...python('sheet.py', ['--set', set, '--version', tag]) }] : []),
  ];
}

function stepsOf(kind, argv) {
  const { name, about, script, workspace, figures, needsBuild } = kind;
  if (kind.python !== undefined) return [{ title: `${name}: ${about}`, ...python(kind.python, argv) }];
  const isBare = figures === true && argv.every((arg) => arg.startsWith('-'));
  const run = ['run', '--silent', script, ...(workspace === undefined ? [] : [`--workspace=${workspace}`]), '--', ...(isBare ? EXAMPLES : []), ...argv];
  return [
    ...(needsBuild ? [{ title: 'CLI を組み立てる', command: 'npm', args: ['run', '--silent', 'build', ...FENCES.map((fence) => `--workspace=${fence}`)] }] : []),
    { title: `${name}: ${about}`, command: 'npm', args: run },
  ];
}

/** 引数を読む。`text` があれば出して終わる。`needed` の段が落ちたら、続きは動かさない。`onOne` は終了コード 1 の意味。 */
export function planOf(argv, { version, now, hasTag }) {
  const isDryRun = argv[0] === '--dry-run' || argv[0] === '-n';
  const [name, ...rest] = isDryRun ? argv.slice(1) : argv;
  if (name === undefined || name === '--help' || name === '-h') return { isDryRun, steps: [], text: listOf() };
  if (name.startsWith('-')) throw new Error(`先に種類を書きます。描く速さなら npm run bench -- speed ${argv.join(' ')}`);
  if (name === 'all') {
    if (rest.length > 0) throw new Error('all に引数は付きません。細かく指定するときは、種類を 1 つずつ動かします');
    return { isDryRun, steps: KINDS.filter(({ inAll }) => inAll).flatMap((kind) => stepsOf(kind, [])) };
  }
  if (name === 'ai') {
    if (rest.includes('--help') || rest.includes('-h')) return { isDryRun, steps: [], text: AI_USAGE };
    return { isDryRun, steps: aiSteps(rest, { version, now, hasTag }) };
  }
  const kind = KINDS.find((one) => one.name === name);
  if (kind === undefined) throw new Error(`「${name}」という種類はありません (書けるのは all, ${KINDS.map((one) => one.name).join(', ')})`);
  return { isDryRun, steps: stepsOf(kind, rest) };
}
