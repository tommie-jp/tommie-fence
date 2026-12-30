#!/usr/bin/env node
// MCP Inspector の CLI で、道具の一覧と主な呼び出しを順に通す。画面を開かずに、Inspector から見える姿を確かめる。
//
//   npm run inspector                        手元版 (束ね直してから起こす)
//   npm run inspector -- --url <アドレス>    公開版や、自分で動かしている公開版
//   npm run inspector -- --strict            スキーマの指摘が警告でも 1 件あれば落とす
//
// Inspector は npx で取ってくる (版は INSPECTOR に決めてある)。手元に入れた物を使うときは、環境変数
// FENCE_MCP_INSPECTOR に mcp-inspector の場所を書く。Inspector 2 は Node 22.23.4 以上が要る。
// 呼び出し 1 つごとに Inspector を起こし直す (手元版はサーバーも起こし直す) ので、npx 経由で 40 秒ほどかかる。
// **CI には入れていない** (Inspector を毎回取ってくるのと、公開版はアクセスキーが要るため)。
// Windows のコマンドプロンプトでは試していない (WSL・macOS・Linux で回す)。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** 確かめた Inspector の版。上げるときは、下の「Inspector の決まり」が変わっていないかを見る。 */
const INSPECTOR = '@modelcontextprotocol/inspector@2.20.0';
/** Inspector の決まり: 画面 (MCP Apps) の無い道具に --app-info は 2、道具が isError を返したら 5、スキーマに誤りがあれば 6 で終わる。 */
const EXIT = { noApp: 2, toolError: 5, schema: 6 };
const TIMEOUT_MS = 120_000;

const USAGE = [
  '使い方: npm run inspector -- [--url <MCP のアドレス>] [--strict]',
  '',
  '  (なし)     手元版 (dist/server.cjs) を Inspector の CLI から起こして確かめる',
  '  --url      公開版や、自分で動かしている公開版を確かめる (キーはアドレスに入れる: …/mcp/<キー>)',
  '  --strict   道具のスキーマの移植性の指摘が、警告でも 1 件あれば落とす (既定は誤りだけで落とす)',
].join('\n');

const home = fileURLToPath(new URL('..', import.meta.url));
const { values } = parseArgs({
  options: { url: { type: 'string' }, strict: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h', default: false } },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
if (values.url !== undefined && !(URL.canParse(values.url) && /^https?:$/.test(new URL(values.url).protocol))) {
  console.error(`--url: http:// か https:// で始まるアドレスを書きます\n\n${USAGE}`);
  process.exit(2);
}
const server = fileURLToPath(new URL('../dist/server.cjs', import.meta.url));
if (values.url === undefined && !existsSync(server)) {
  console.error('dist/server.cjs がありません。npm run inspector で回すと、束ね直してから確かめます');
  process.exit(2);
}
/** Inspector に渡す相手。手元版はコマンド、公開版はアドレス (道の終わりが /mcp でなくても HTTP だと教える)。 */
const target = values.url === undefined ? [process.execPath, server] : ['--transport', 'http', '--server-url', values.url];
const local = process.env.FENCE_MCP_INSPECTOR;
const [command, head] = local === undefined ? ['npx', ['-y', INSPECTOR]] : [local, []];

/** Inspector の CLI を 1 回起こす (--quiet を付けるかは呼ぶ側が決める)。アドレスにキーが入るので、こちらからアドレスは出さない。 */
function run(args) {
  const ran = spawnSync(command, [...head, '--cli', ...target, ...args, '--format', 'json'], {
    cwd: home, encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024,
  });
  if (ran.error !== undefined) throw new Error(`Inspector を起こせませんでした (${command}): ${ran.error.message}`);
  return ran;
}

/** 静かに 1 回起こす。返すのは終了コード・標準出力の JSON (1 行)・その中の result・標準エラー。 */
function inspect(args) {
  const ran = run([...args, '--quiet']);
  const line = ran.stdout.trim();
  const out = line === '' ? undefined : JSON.parse(line);
  return { status: ran.status, out, result: out?.result, stderr: ran.stderr.trim() };
}

/** 道具を 1 回呼ぶ。`fails` が true なら、道具がエラーを返すのが正しい。 */
function call(name, args, { fails = false } = {}) {
  const { status, result, stderr } = inspect(['--method', 'tools/call', '--tool-name', name, '--tool-args-json', JSON.stringify(args)]);
  assert.ok(result !== undefined, `${name}: 結果が返りませんでした (終了コード ${status})\n${stderr}`);
  assert.equal(status, fails ? EXIT.toolError : 0, `${name}: 終了コード ${status}\n${stderr}`);
  assert.equal(result.isError === true, fails, `${name}: isError が${fails ? '付いていません' : '付いています'}`);
  return result;
}
const said = (result) => result.content.filter(({ type }) => type === 'text').map(({ text }) => text).join('\n');

let passed = 0;
function step(name, check) {
  const note = check();
  passed += 1;
  console.log(`  ${name}${note === undefined ? '' : `: ${note}`}`);
}

const LED = [
  'title: 回路図01 LED と抵抗', 'parts:', '  V1: vsource 1,1 1,3 5', '  R1: resistor 1,1 3,1 330', '  D1: led 3,1 3,3 red',
  '  G1: ground 1,3', 'wires:', '  - 1,3 -- 3,3',
].join('\n');
const BREAD = [
  'title: 図01 LED と抵抗', 'board: half', 'parts:', '  R1: resistor a5 a10 330', '  D1: led b12(A) b13(K) red',
  '  V1:', '    type: device', '    at: top', '    label: 電源 5V', '    pins: ["+", "-"]',
  'wires:', '  - V1.+ -- +t2 red', '  - V1.- -- -t3 black', '  - +t5 -- a5 red', '  - a10 -- b12', '  - c13 -- -t13 black',
].join('\n');
const fenced = (name, source) => `\`\`\`${name}\n${source}\n\`\`\`\n`;
const one = (source) => `title: 図\nparts:\n  ${source}\n`;
const figureOf = (result) => result.structuredContent.figures[0];

console.log(`Inspector の CLI (${local ?? INSPECTOR}) で、${values.url === undefined ? '手元版' : '--url の相手'}を確かめます`);

step('道具の一覧', () => {
  const { status, result, stderr } = inspect(['--method', 'tools/list']);
  assert.equal(status, 0, stderr);
  const manifest = JSON.parse(readFileSync(new URL('../mcpb/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(result.tools.map(({ name }) => name).sort(), manifest.tools.map(({ name }) => name).sort());
  for (const tool of result.tools) {
    assert.ok(tool.description.length > 0, `${tool.name}: 説明がありません`);
    assert.equal(tool.inputSchema.type, 'object', `${tool.name}: 引数のスキーマがありません`);
  }
  return `${result.tools.length} 個`;
});

step('スキーマの移植性 (--strict)', () => {
  // --strict は指摘を標準エラーに全部書く (--quiet を付けると消えるので付けない)。誤りがあれば 6 で終わる。
  const ran = run(['--method', 'tools/list', '--strict']);
  const summary = ran.stderr.trim().split('\n').findLast((line) => /\d+ errors?, \d+ warnings?/.test(line));
  assert.notEqual(ran.status, EXIT.schema, `スキーマに誤りがあります\n${ran.stderr}`);
  assert.equal(ran.status, 0, ran.stderr);
  if (values.strict) assert.ok(summary === undefined || /\b0 errors?, 0 warnings?/.test(summary), `スキーマに指摘があります\n${ran.stderr}`);
  return summary ?? '指摘なし';
});

step('fence_guide (引数なし)', () => {
  const text = said(call('fence_guide', {}));
  const version = /サーバー \(fence-mcp\) の版: (\S+)(?: \((?:[^()]*、)?git ([\w-]+)\))?/.exec(text);
  assert.ok(version !== null, `版の行がありません\n${text}`);
  if (values.url === undefined) {
    assert.equal(version[1], JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, 'package.json の版と違います (build し直します)');
  }
  return version[0];
});

step('fence_guide (kind: circuit, doc: drawing)', () => {
  const text = said(call('fence_guide', { kind: 'circuit', doc: 'drawing' }));
  assert.match(text, /点検表/);
  return /readable-schematic \S+/.exec(text)?.[0];
});

step('fence_guide (doc だけ) は、書き方を言って断る', () => {
  assert.match(said(call('fence_guide', { doc: 'drawing' }, { fails: true })), /kind も書きます/);
});

step('fence_guide を --tool-arg で呼ぶ (key=value の形)', () => {
  const { status, result, stderr } = inspect(['--method', 'tools/call', '--tool-name', 'fence_guide', '--tool-arg', 'kind=circuit', 'section=注釈']);
  assert.equal(status, 0, stderr);
  assert.match(said(result), /^## 注釈 \(`notes:`\)/m);
});

step('fence_examples (kind: breadboard, name: 01)', () => {
  const text = said(call('fence_examples', { kind: 'breadboard', name: '01' }));
  assert.match(text, /^```bread$/m);
  assert.match(text, /^```circuit$/m);
});

step('fence_parts (query: 2SC1815)', () => {
  const [part] = call('fence_parts', { query: '2SC1815' }).structuredContent.parts;
  assert.equal(part.kind, 'transistor');
  assert.deepEqual(part.pins, ['E', 'C', 'B']);
  return part.pins.join(' ');
});

step('fence_check: 読める回路図', () => {
  const result = call('fence_check', { kind: 'circuit', source: LED });
  const figure = figureOf(result);
  assert.equal(figure.ok, true, said(result));
  const nets = Object.fromEntries(figure.netlist.map(({ name, refs }) => [name, refs.join(' ')]));
  assert.deepEqual(nets, { N1: 'V1.1 R1.1', GND: 'V1.2 D1.2 G1', N2: 'R1.2 D1.1' });
  assert.match(said(result), /ネットリスト/, '文面 (content) にネットリストがありません');
  return 'ネット 3 つ。文面と構造化した結果の両方が届く';
});

step('fence_check: 綴りの間違いを、直し方つきで言う', () => {
  const figure = figureOf(call('fence_check', { kind: 'circuit', source: LED.replace('wires:', 'wirez:') }));
  assert.equal(figure.ok, false);
  assert.match(figure.errors.join('\n'), /知らないキーです: wirez \(.*wires.*が使えます\)/);
});

step('字の範囲: 見えない字と結合文字を断る', () => {
  const refused = (source) => figureOf(call('fence_check', { kind: 'circuit', source: one(source) })).errors.join('\n');
  assert.match(refused('R1: "resistor 1,1 3,1 10k l=a\\u00A0b"'), /\(改行しない空白\)/);
  assert.match(refused('R1: "resistor 1,1 3,1 10\\u200Bk"'), /\(ゼロ幅の空白\)/);
  assert.match(refused('R1: "resistor 1,1 3,1 10k l=cafe\\u0301"'), /使えない文字があります/);
  assert.match(refused('R1: resistor 1,1 3,1 9볼트'), /「볼」「트」/);
});

step('字の範囲: 値は 24 字まで、題は 60 字まで', () => {
  const errors = (source) => figureOf(call('fence_check', { kind: 'circuit', source })).errors;
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVW';
  assert.deepEqual(errors(one(`R1: resistor 1,1 3,1 ${letters}𠮷`)), [], '24 字 (𠮷 は 1 字) が通りません');
  assert.match(errors(one(`R1: resistor 1,1 3,1 ${letters}XY`)).join('\n'), /値が長すぎます \(24 文字まで\)/);
  const title = (length) => `title: "${'1234567890'.repeat(7).slice(0, length)}"\nparts:\n  R1: resistor 1,1 3,1 10k\n`;
  assert.deepEqual(errors(title(60)), []);
  assert.match(errors(title(61)).join('\n'), /title は 60 文字までです/);
});

step('fence_simulate: 動作点と、値の差し替え', () => {
  const divider = 'title: 分圧\nparts:\n  V1: vsource 1,1 1,5 9\n  R1: resistor 1,1 3,1 10k\n  R2: resistor 3,1 3,5 10k\n  out: port 4,1\n  G1: ground 1,5\nwires:\n  - 1,5 -- 3,5\n  - 3,1 -- 4,1\n';
  const result = call('fence_simulate', { source: divider, analysis: 'op', values: { R1: '20k' } }).structuredContent;
  assert.equal(result.ok, true, result.problems.join('\n'));
  const volts = result.operating.find(({ key }) => key === 'v.out')?.value;
  assert.ok(Math.abs(volts - 3) < 0.001, `out が 3 V になりません (${volts})`);
  assert.match(result.source, /R1: resistor 1,1 3,1 20k/);
  return `${result.engine.name}、ngspice ${result.engine.version}`;
});

step('fence_compare: 回路図とブレッドボード図', () => {
  const markdown = `${fenced('circuit', LED)}\n${fenced('bread', BREAD)}`;
  const [same] = call('fence_compare', { markdown }).structuredContent.pairs;
  assert.equal(same.ok, true);
  assert.equal(same.matched, 3);
  const [cut] = call('fence_compare', { markdown: markdown.replace('  - a10 -- b12\n', '') }).structuredContent.pairs;
  assert.equal(cut.ok, false);
  assert.equal(cut.mismatches.length, 1);
  return '合う組は 3 ネット、線を 1 本抜くと合わない';
});

step('fence_render: PNG', () => {
  const result = call('fence_render', { kind: 'circuit', source: LED });
  const image = result.content.find(({ type }) => type === 'image');
  assert.ok(image !== undefined, `画像が返りませんでした\n${said(result)}`);
  assert.equal(image.mimeType, 'image/png');
  const png = Buffer.from(image.data, 'base64');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(figureOf(result).rendered, true);
  return `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`;
});

step('fence_render: 会話の中に図を出す画面 (MCP Apps)', () => {
  const { status, out, stderr } = inspect(['--method', 'tools/call', '--tool-name', 'fence_render', '--app-info']);
  // 手元版は画面を配るのが既定。--url の相手は FENCE_MCP_VIEW=0 で動いていることがあるので、あるかどうかを言うだけ。
  if (values.url !== undefined && status === EXIT.noApp) return '配っていません';
  assert.equal(status, 0, stderr);
  assert.equal(out.appInfo.hasApp, true);
  assert.match(out.appInfo.resourceUri, /^ui:\/\//);
  return out.appInfo.resourceUri;
});

step('fence_render: SVG の字', () => {
  const source = 'title: "図 A<B 𠮷 Tōkyō"\nparts:\n  R1: resistor 1,1 3,1 ㏀±5％ l=髙橋①\n';
  const { svg } = figureOf(call('fence_render', { kind: 'circuit', source, format: 'svg' }));
  assert.match(svg, /^<svg /);
  for (const text of ['図 A&lt;B 𠮷 Tōkyō', '㏀±5％', '髙橋①']) assert.ok(svg.includes(`>${text}</text>`), `SVG に「${text}」がありません`);
});

console.log(`\nInspector の CLI から ${passed} 個の確かめが通りました。`);
