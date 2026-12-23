import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchMain, indexMain, searchMain } from './library.ts';
import { vendorMain } from './vendor.ts';

/** `part-card kicad-index` → `search` → `vendor-kicad` (52 の docs/197 の期 C)。 */

const symbol = (name: string, said: string): string => `(symbol "${name}" (property "Description" "${said}") (symbol "${name}_1_1" (pin input line (at 0 0 0) (length 2.54) (name "A") (number "1"))))`;
let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'library-'));
  vi.stubEnv('TOMMIE_FENCE_CACHE', join(root, 'cache'));
  mkdirSync(join(root, 'symbols'));
  writeFileSync(join(root, 'symbols', 'My.kicad_sym'), `(kicad_symbol_lib ${symbol('X1', 'Temperature Sensor')} ${symbol('X2', 'Timer')})`);
  writeFileSync(join(root, 'symbols', 'Your.kicad_sym'), `(kicad_symbol_lib ${symbol('X2', 'Timer')})`);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

type Main = (argv: readonly string[], out: (line: string) => void, warn: (line: string) => void, cwd?: string) => number | Promise<number>;
const run = async (main: Main, ...argv: string[]): Promise<{ readonly code: number; readonly said: string }> => {
  const lines: string[] = [];
  const say = (line: string): void => { lines.push(line); };
  return { code: await main(argv, say, say, root), said: lines.join('\n') };
};

test('索引を作り、探し、名前だけで写せる', async () => {
  expect((await run(searchMain, 'X1')).said).toContain('part-card kicad-fetch');
  expect((await run(indexMain, join(root, 'symbols'))).said).toContain('記号 3 個');
  const found = await run(searchMain, '温度センサ', '--pins', '1', '--limit', '5');
  expect(found.code).toBe(0);
  expect(found.said).toContain('My/X1 — ピン 1 本 — Temperature Sensor');
  expect(found.said).toContain('part-card vendor-kicad My/X1');
  expect((await run(vendorMain, 'X1')).code).toBe(0);
  expect(existsSync(join(root, '.tommie-fence', 'kicad', 'My.kicad_symdir', 'X1.kicad_sym'))).toBe(true);
});

test('2 つのライブラリにある名前は、選ばずに並べて断る', async () => {
  await run(indexMain, join(root, 'symbols'));
  const { code, said } = await run(vendorMain, 'X2');
  expect(code).toBe(1);
  expect(said).toContain('My/X2 / Your/X2');
  expect((await run(vendorMain, 'X9')).said).toContain('索引にありません');
});

test('当たらなければ 1、書き方の誤りは 2', async () => {
  await run(indexMain, join(root, 'symbols'));
  expect((await run(searchMain, 'zzz')).code).toBe(1);
  for (const argv of [[], ['ほげ'], ['a', '--pins', 'x'], ['a', '--limit'], ['a', '--what']]) expect((await run(searchMain, ...argv)).code).toBe(2);
  expect((await run(fetchMain, 'x')).code).toBe(2);
  expect((await run(indexMain, 'a', 'b')).code).toBe(2);
  expect((await run(indexMain, join(root, 'none'))).code).toBe(1);
});
