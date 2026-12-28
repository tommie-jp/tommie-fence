import { afterEach, beforeEach, expect, test } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { digestOf, readArchive } from 'part-index/node';
import { toolsOf } from '../tools.ts';
import type { Host } from '../tools.ts';
import { kicadSymbolsIn, serverKicad } from './kicad.ts';
import { buildKicadLibrary } from './kicadLibrary.ts';

/** 公開版が引く KiCad の記号の置き場を作る (`dist/kicad-library.cjs` の中身)。S 式と tar はここで手で組む。 */

const pin = '(pin input line (at 0 0 0) (length 2.54) (name "SDA") (number "1"))';
const lib = (body: string): string => `(kicad_symbol_lib (version 1)\n${body}\n)\n`;
const SENSOR = lib(`(symbol "TMP1" (property "Description" "I2C Temperature Sensor") (symbol "TMP1_1_1" ${pin}))`);
const CHILD = lib('(symbol "TMP1B" (extends "TMP1") (property "Description" "I2C Temperature Sensor, better"))');
const LOGO = lib('(symbol "LOGO" (symbol "LOGO_0_0"))');

function entry(path: string, text: string): Buffer {
  const body = Buffer.from(text);
  const head = Buffer.alloc(512);
  head.write(path, 0, 'latin1');
  head.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124, 'latin1');
  head.write('0', 156, 'latin1');
  return Buffer.concat([head, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
}
const at = (library: string, name: string): string => `kicad-symbols-x/${library}.kicad_symdir/${name}.kicad_sym`;
const ARCHIVE = gzipSync(Buffer.concat([
  // 描けない記号 (ピンが無い) が先頭でも、確かめは次の記号で通る。
  entry(at('Graphic', 'LOGO'), LOGO), entry(at('Sensor', 'TMP1'), SENSOR), entry(at('Sensor', 'TMP1B'), CHILD),
  // tar の中の道に、書き先を決めさせない。
  entry('kicad-symbols-x/../../evil.kicad_symdir/X.kicad_sym', SENSOR),
  Buffer.alloc(1024),
]));
const fetched = { get: async () => ARCHIVE, digest: digestOf(readArchive(ARCHIVE)) };

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'mcp-kicad-library-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

test('取って来た公式ライブラリを開いて索引を作り、公開版の口で引ける', async () => {
  const out = join(root, 'out', 'kicad');
  const built = await buildKicadLibrary(out, { ...fetched, cache: join(root, 'cache') });
  expect(built).toEqual({ dir: out, symbols: 2, skipped: 1, libraries: 2 });
  expect(readFileSync(join(out, 'symbols', 'Sensor.kicad_symdir', 'TMP1.kicad_sym'), 'utf8')).toBe(SENSOR);
  expect(readFileSync(join(out, 'NOTICE.md'), 'utf8')).toContain('CC-BY-SA 4.0');
  expect(existsSync(join(root, 'evil.kicad_symdir'))).toBe(false);
  expect(kicadSymbolsIn(out)).toBe(2);

  const empty = { docs: [], examples: [] };
  const host: Host = { library: new Proxy({}, { get: () => empty }) as Host['library'], drawers: { png: async () => { throw new Error('使わない'); } }, kicad: serverKicad(out) };
  const result = await toolsOf(host).find((tool) => tool.name === 'fence_check')?.run({ markdown: '```circuit\nparts:\n  U1: kicad 5,4 Sensor/TMP1B\n```\n' });
  expect(result?.structuredContent).toMatchObject({ ok: true });
});

test('作り直すと、前の版にだけあった記号は残らない', async () => {
  const out = join(root, 'kicad');
  await buildKicadLibrary(out, { ...fetched, cache: join(root, 'cache') });
  const smaller = gzipSync(Buffer.concat([entry(at('Sensor', 'TMP1'), SENSOR), Buffer.alloc(1024)]));
  const built = await buildKicadLibrary(out, { get: async () => smaller, digest: digestOf(readArchive(smaller)), cache: join(root, 'cache2') });
  expect(built.symbols).toBe(1);
  expect(existsSync(join(out, 'symbols', 'Sensor.kicad_symdir', 'TMP1B.kicad_sym'))).toBe(false);
});

test('中身が決めてある版と違えば、作らずに断る', async () => {
  await expect(buildKicadLibrary(join(root, 'kicad'), { get: async () => ARCHIVE, digest: 'ちがう', cache: join(root, 'cache') })).rejects.toThrow('決めてある版と違う');
  expect(existsSync(join(root, 'kicad'))).toBe(false);
});
