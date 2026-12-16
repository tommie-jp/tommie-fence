#!/usr/bin/env node
// デスクトップ拡張 (.mcpb) を開いた中身だけで動かして、起動・回路図と基板図の PNG・読める範囲を確かめる。
//
//   node packages/fence-mcp/scripts/mcpb-smoke.mjs <開いたフォルダ> <PNG を置くフォルダ> [見本の PNG]
//
// 見本 (Linux で焼いた同じ回路図) を渡すと、抵抗の値「330 Ω」の所を見比べる。TeX のフォントが見つからないと、
// 図は出るのに記号だけが化ける (Ω が ¬ になる) ので、「PNG が返った」だけでは足りない。
//
// CI が macOS と Windows で回す (.github/workflows/mcpb.yml)。**依存を入れない機械で回す**ので、Node に入っている物だけで書く。
// 起こし方 (コマンド・引数・環境変数) は manifest.json から読む。Claude Desktop と同じ道を通すため。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const [openedArg, outArg, sampleArg] = process.argv.slice(2);
if (openedArg === undefined || outArg === undefined) {
  console.error('使い方: mcpb-smoke.mjs <開いたフォルダ> <PNG を置くフォルダ> [見本の PNG]');
  process.exit(2);
}
const opened = resolve(openedArg);
const out = resolve(outArg);
mkdirSync(out, { recursive: true });

const CIRCUIT = [
  'title: 回路図01 LED を点ける', 'parts:', '  V1: vsource 1,1 1,3 5', '  R1: resistor 1,1 3,1 330', '  D1: led 3,1 3,3 red',
  '  G1: ground 1,3', 'wires:', '  - 1,3 -- 3,3',
].join('\n');
const PERF = ['title: 図01 抵抗', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330'].join('\n');

// 読んでよいフォルダと、その外。
const home = mkdtempSync(join(tmpdir(), 'fence-mcpb-smoke-'));
const root = join(home, '書類');
mkdirSync(root);
const inside = join(root, '中.md');
const outside = join(home, 'outside.md');
for (const file of [inside, outside]) writeFileSync(file, ['```perf', PERF, '```', ''].join('\n'));

const manifest = JSON.parse(readFileSync(join(opened, 'manifest.json'), 'utf8'));
const settings = { __dirname: opened, 'user_config.lang': 'ja', 'user_config.root': root };
const filled = (text) => text.replace(/\$\{([^}]+)\}/g, (whole, name) => {
  assert.ok(name in settings, `manifest.json の ${whole} に入れる値がありません`);
  return settings[name];
});
const { command, args, env } = manifest.server.mcp_config;
assert.equal(command, 'node');

const server = spawn(process.execPath, args.map(filled), {
  cwd: home, // 開いた場所でもリポジトリでもない所から起こす。
  env: { ...process.env, ...Object.fromEntries(Object.entries(env).map(([name, value]) => [name, filled(value)])) },
  stdio: ['pipe', 'pipe', 'inherit'],
});
const waiting = new Map();
createInterface({ input: server.stdout }).on('line', (line) => {
  const message = JSON.parse(line); // JSON でない行が混ざれば、ここで落ちる (標準出力は MCP の通り道)。
  waiting.get(message.id)?.(message);
  waiting.delete(message.id);
});
server.on('exit', (code) => {
  if (waiting.size === 0) return;
  console.error(`サーバーが途中で終わりました (${code})`);
  process.exit(1);
});
const TIMEOUT_MS = 120_000;
const timer = setTimeout(() => {
  console.error(`${TIMEOUT_MS / 1000} 秒待っても終わりませんでした`);
  server.kill();
  process.exit(1);
}, TIMEOUT_MS);

let lastId = 0;
const send = (message) => server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const ask = (method, params) => new Promise((settle) => {
  lastId += 1;
  waiting.set(lastId, settle);
  send({ id: lastId, method, params });
});
const call = async (name, argumentsOf) => {
  const { result, error } = await ask('tools/call', { name, arguments: argumentsOf });
  assert.equal(error, undefined, `${name}: ${JSON.stringify(error)}`);
  return result;
};
const said = (result) => result.content.filter(({ type }) => type === 'text').map(({ text }) => text).join('\n');

async function draw(name, argumentsOf) {
  const started = Date.now();
  const result = await call('fence_render', argumentsOf);
  const image = result.content.find(({ type }) => type === 'image');
  assert.ok(image !== undefined, `${name}: 画像が返りませんでした\n${said(result)}`);
  const png = Buffer.from(image.data, 'base64');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  assert.ok(width > 200 && height > 100, `${name}: 小さすぎます (${width}×${height})`);
  writeFileSync(join(out, `${name}-${process.platform}-${process.arch}.png`), png);
  console.log(`  ${name}: PNG ${width}×${height}、${Date.now() - started} ms`);
  return png;
}

/** 「330 Ω」の字がある所 (回路図の左上から)。 */
const VALUE_BOX = { left: 182, top: 78, width: 74, height: 28 };
/** 明るさの差の平均。同じフォントなら縁のにじみの差だけ、別のフォントなら字の形ごと違う。 */
const MAX_DIFFERENCE = 12;

async function sameLetters(png, sample) {
  const sharp = createRequire(join(opened, 'server', 'server.cjs'))('sharp');
  const read = (input) => sharp(input).extract(VALUE_BOX).greyscale().raw().toBuffer();
  const [mine, theirs] = [await read(png), await read(sample)];
  const dark = theirs.filter((value) => value < 128).length;
  assert.ok(dark > 50, '見本の、比べる所に字がありません (VALUE_BOX を直します)');
  const difference = mine.reduce((sum, value, index) => sum + Math.abs(value - theirs[index]), 0) / mine.length;
  console.log(`  字の見本との差: ${difference.toFixed(1)} (${MAX_DIFFERENCE} まで)`);
  assert.ok(difference <= MAX_DIFFERENCE, '回路図の字が見本と違います。TeX のフォントが使われていません (Ω などが化けます)');
}

const { result: hello } = await ask('initialize', {
  protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcpb-smoke', version: '0' },
});
assert.equal(hello.serverInfo.version, manifest.version);
send({ method: 'notifications/initialized' });
const { result: listed } = await ask('tools/list', {});
assert.deepEqual(listed.tools.map(({ name }) => name).sort(), manifest.tools.map(({ name }) => name).sort());
console.log(`  起動: ${process.platform} ${process.arch} Node ${process.version}、fence-mcp ${hello.serverInfo.version}、道具 ${listed.tools.length} 個`);

// 描き方の流儀も束に入っているか (別のリポジトリから取り込む物なので、欠けても起動はする)。
assert.match(said(await call('fence_guide', { kind: 'circuit', doc: 'drawing' })), /点検表/);
console.log('  手引き: 描き方の流儀が入っている');

const circuit = await draw('circuit', { kind: 'circuit', source: CIRCUIT });
if (sampleArg !== undefined) await sameLetters(circuit, resolve(sampleArg));
await draw('perf', { path: inside });

const refused = await call('fence_check', { path: outside });
assert.equal(refused.isError, true, '範囲の外のファイルを読めてしまいました');
assert.match(said(refused), /の下のファイルだけです/);
console.log('  読める範囲: 中は読め、外は断る');

clearTimeout(timer);
server.stdin.end();
server.kill();
