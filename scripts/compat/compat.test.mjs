// 互換の試験: 控えたフェンスと言葉が今も同じか、と、比べ方そのもの。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { FENCES, ROOT, differencesOf, isPromised, readFence, readFrozen } from './fences.mjs';
import { problems } from './main.mjs';
import { brokenPromises } from './surface.mjs';

const LED = 'parts:\n  R1: resistor 1,1 3,1 330\n  D1: led 3,1 3,3 red\n';

test('控えたフェンスは今も読めて、つながりも同じ。言葉・設定・MCP の引数も減っていない', () => {
  assert.deepEqual(problems(), []);
});

test('控えは空でない', () => {
  for (const pkg of Object.keys(FENCES)) assert.ok(readFrozen(pkg).length > 50, pkg);
});

test('つながりが変われば、消えた物と増えた物を言う', () => {
  const before = readFence('circuit-fence', LED);
  const after = readFence('circuit-fence', LED.replace('led 3,1 3,3', 'led 5,1 5,3'));
  assert.deepEqual(differencesOf(before, before), []);
  assert.ok(differencesOf(before, after).length >= 2);
});

test('読めなくなれば言う', () => {
  const before = readFence('circuit-fence', LED);
  const after = readFence('circuit-fence', LED.replace('led', 'nothing'));
  assert.ok(differencesOf(before, after).some((line) => line.startsWith('読めない')));
});

test('試験中の物 (KiCad の記号と spice:) は控えない', () => {
  assert.equal(isPromised(LED), true);
  assert.equal(isPromised(`${LED}  U1: kicad 5,4 Timer/NE555P\n`), false);
  assert.equal(isPromised(`${LED}spice:\n  analysis: op\n`), false);
});

const SURFACE = {
  words: { 'circuit-fence': { 部品: ['led'] } },
  settings: { a: { type: 'string', default: 'x', enum: ['x', 'y'] } },
  tools: { t: { required: [], args: { kind: { type: 'string', enum: ['circuit'] }, name: { type: 'string' } } } },
};
const changed = (edit) => {
  const now = structuredClone(SURFACE);
  edit(now);
  return brokenPromises(SURFACE, now).length;
};

test('足すのは約束を破らない', () => {
  assert.equal(changed((now) => {
    now.words['circuit-fence'].部品.push('motor');
    now.settings.a.enum.push('z');
    now.tools.t.args.kind.enum.push('perf');
    now.tools.t.args.extra = { type: 'string' };
    now.tools.u = { required: ['x'], args: {} };
  }), 0);
});

test('消す・狭める・既定値や必須を変えるのは約束を破る', () => {
  assert.equal(changed((now) => { now.words['circuit-fence'].部品 = []; }), 1);
  assert.equal(changed((now) => { now.settings = {}; }), 1);
  assert.equal(changed((now) => { now.settings.a.default = 'y'; }), 1);
  assert.equal(changed((now) => { now.settings.a.enum = ['x']; }), 1);
  assert.equal(changed((now) => { now.tools = {}; }), 1);
  assert.equal(changed((now) => { delete now.tools.t.args.name; }), 1);
  assert.equal(changed((now) => { now.tools.t.args.name = { type: 'string', enum: ['a'] }; }), 1);
  assert.equal(changed((now) => { now.tools.t.required = ['name']; }), 1);
});

const CLI_CASES = [
  ['circuit-fence', 'circuit', LED],
  ['breadboard-fence', 'bread', 'parts:\n  R1: resistor a5 a10 330\n'],
  ['breadboard-fence', 'breadboard', 'parts:\n  R1: resistor a5 a10 330\n'],
  ['perfboard-fence', 'perf', 'board: 5x7cm\nparts:\n  R1: resistor b2 b6 330\n'],
  ['perfboard-fence', 'perfboard', 'board: 5x7cm\nparts:\n  R1: resistor b2 b6 330\n'],
];
const cli = (pkg, ...args) => spawnSync(process.execPath, [
  '--experimental-transform-types', '--disable-warning=ExperimentalWarning', `packages/${pkg}/src/cli/main.ts`, ...args,
], { cwd: ROOT, encoding: 'utf8' });

for (const [pkg, name, source] of CLI_CASES) {
  test(`${pkg} の CLI: \`\`\`${name} を render と check で読み、読めない行があれば 0 以外で終わる`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'compat-'));
    try {
      const good = join(dir, 'good.md');
      const bad = join(dir, 'bad.md');
      writeFileSync(good, `\`\`\`${name}\n${source}\`\`\`\n`);
      writeFileSync(bad, `\`\`\`${name}\n${source}  X1: nothing-like-this a1\n\`\`\`\n`);
      const checked = cli(pkg, 'check', good);
      assert.equal(checked.status, 0, checked.stdout + checked.stderr);
      assert.match(checked.stdout, /R1\.1/);
      assert.equal(cli(pkg, 'render', good, '--out', dir).status, 0);
      assert.notEqual(cli(pkg, 'check', bad).status, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
