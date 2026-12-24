// scripts/bench/kinds.mjs の、引数から「何をどの順に動かすか」を決める所。中の道具は動かさない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FENCES, KINDS, listOf, planOf } from './kinds.mjs';

const HERE = { version: '1.2.3', now: new Date(2026, 11, 25, 9, 5, 7), hasTag: () => false };
const plan = (...argv) => planOf(argv, HERE);
const lines = (...argv) => plan(...argv).steps.map(({ command, args }) => [command, ...args].join(' '));

test('種類を書かなければ一覧を出し、何も動かさない', () => {
  assert.deepEqual(plan().steps, []);
  assert.deepEqual(plan('--help').steps, []);
  for (const { name } of KINDS) assert.match(listOf(), new RegExp(`^ +${name} `, 'm'));
});

test('種類のあとの引数は、中の道具へそのまま渡す', () => {
  assert.deepEqual(lines('speed', '--public', '--runs', '1'), ['npm run --silent speed --workspace=fence-mcp -- --public --runs 1']);
  assert.deepEqual(lines('kicad', '--no-turns', 'Timer'), ['npm run --silent kicad:sweep -- --no-turns Timer']);
  assert.match(lines('compare', '0.1.0', '0.2.0')[0], /^python3 .*compare\.py 0\.1\.0 0\.2\.0$/);
});

test('図を描く計測は、場所を書かなければ例の図で測る', () => {
  const [bare] = lines('render', '--runs=5');
  for (const fence of FENCES) assert.ok(bare.includes(`packages/${fence}/examples`), fence);
  assert.deepEqual(lines('render', 'docs', '--runs=5'), ['npm run --silent profile:render -- docs --runs=5']);
});

test('ai は、組み立てる・流す・理由を並べる、の順に 1 回で動かす', () => {
  const steps = lines('ai', '--ai', 'copilot,codex', '--set', 'boards', '--sets', '1');
  assert.equal(steps.length, 3);
  assert.match(steps[0], /snapshot\.py 1\.2\.3-b1225090507$/);
  assert.match(steps[1], /many\.py --server 1\.2\.3-b1225090507 --ai copilot,codex --set boards --sets 1$/);
  assert.match(steps[2], /why\.py 1\.2\.3-b1225090507 --set boards$/);
});

test('ai は、流す前の段が落ちたら止まる。目標に届かないだけなら、ページまで作る', () => {
  const { steps } = plan('ai', '--ai', 'codex', '--page');
  assert.deepEqual(steps.map(({ needed }) => Boolean(needed)), [true, true, false, false]);
  assert.match(steps[2].onOne, /目標/);
  assert.deepEqual(steps[3].args.slice(1), ['--set', 'circuit', '--version', '1.2.3-b1225090507']);
});

test('ai は、残してある札なら組み立て直さない', () => {
  const { steps } = planOf(['ai', '--ai', 'codex', '--tag', 'r1'], { ...HERE, hasTag: (tag) => tag === 'r1' });
  assert.equal(steps.length, 2);
  assert.ok(steps[0].args.includes('r1'));
});

test('ai は利用枠を使うので、AI を名指ししなければ断る', () => {
  assert.throws(() => plan('ai'), /--ai/);
  assert.throws(() => plan('ai', '--set', 'boards'), /利用枠/);
  assert.throws(() => plan('ai', '--ai', 'codex', '--set', 'simulate', '--page'), /simulate/);
});

test('all は、AI の利用枠もほかのサーバーも使わない物だけを回す', () => {
  const { steps } = plan('all');
  const all = steps.map(({ command, args }) => [command, ...args].join(' ')).join('\n');
  assert.doesNotMatch(all, /python3|many\.py|run load|--public|kicad:compare/);
  for (const name of ['speed --workspace=fence-mcp', 'profile:bundle', 'profile:render', 'profile:memory', 'profile:editor', 'profile:cli', 'kicad:sweep']) assert.ok(all.includes(name), name);
  assert.ok(steps.every(({ needed }) => !needed));
  assert.throws(() => plan('all', '--runs', '1'), /引数/);
});

test('知らない種類と、種類の無い前の書き方は、直し方を言って断る', () => {
  assert.throws(() => plan('sped'), /speed/);
  assert.throws(() => plan('--public'), /speed --public/);
});

test('--dry-run は種類の前に書く', () => {
  assert.equal(plan('--dry-run', 'speed').isDryRun, true);
  assert.equal(plan('speed').isDryRun, false);
});

test('package.json の計測の命令は、どれも種類の表から呼べる', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  const measures = Object.keys(scripts).filter((name) => /^(profile|kicad):/.test(name) && !name.endsWith(':check'));
  const known = KINDS.map(({ script }) => script);
  assert.deepEqual(measures.filter((name) => !known.includes(name)), [], 'scripts/bench/kinds.mjs の KINDS に 1 行足してください');
});
