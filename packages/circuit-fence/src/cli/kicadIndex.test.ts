import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { indexDirectory } from 'part-index/node';

/**
 * CLI は、内蔵にも手元の写しにも無い KiCad の記号を、利用者の索引の元のライブラリから読む (52 の docs/197 の段 C4)。
 * 入口 (`main.ts`) をそのまま起こして確かめる。S 式は手で書く。
 */
const MAIN = fileURLToPath(new URL('./main.ts', import.meta.url));
const pin = '(pin input line (at 0 0 0) (length 2.54) (name "SDA") (number "1"))';
const LIB = `(kicad_symbol_lib (symbol "TMP1" (property "Description" "Sensor") (symbol "TMP1_1_1" ${pin})))`;

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'circuit-cli-kicad-'));
  mkdirSync(join(root, 'symbols'));
  writeFileSync(join(root, 'symbols', 'My.kicad_sym'), LIB);
  mkdirSync(join(root, 'doc'));
  writeFileSync(join(root, 'doc', 'a.md'), '```circuit\nparts:\n  U1: kicad 5,4 My/TMP1\n```\n');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const check = (...flags: string[]) => spawnSync(process.execPath, [
  '--experimental-transform-types', '--disable-warning=ExperimentalWarning', MAIN, 'check', join(root, 'doc', 'a.md'), ...flags,
], { encoding: 'utf8', env: { ...process.env, TOMMIE_FENCE_CACHE: join(root, 'cache') } });

test('索引が無ければ、今までどおり断る', () => {
  const ran = check();
  expect(ran.status).toBe(1);
  expect(ran.stderr).toContain('My/TMP1 は内蔵にも手元の写しにもありません');
});

test('索引があれば、元のライブラリから読んで描き、読んだ記号を言う', () => {
  indexDirectory(join(root, 'symbols'), join(root, 'cache'));
  const ran = check();
  expect(ran.stderr).toContain('My/TMP1 は、この機械の KiCad のライブラリから読みました');
  expect(ran.stderr).toContain('part-card vendor-kicad');
  expect(ran.stderr).not.toContain('ありません');
  expect(ran.status).toBe(0);
});

test.each(['--no-cards', '--strict-cards'])('%s のときは読まない', (flag) => {
  indexDirectory(join(root, 'symbols'), join(root, 'cache'));
  const ran = check(flag);
  expect(ran.status).toBe(1);
  expect(ran.stderr).toContain('My/TMP1 は内蔵にも手元の写しにもありません');
  expect(ran.stderr).not.toContain('読みました');
});
