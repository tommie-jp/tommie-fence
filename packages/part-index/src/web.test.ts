import { afterEach, beforeEach, expect, test } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { indexDirectory, indexPath, openIndex } from './node.ts';
import { openWebIndex } from './web.ts';

/** Node で作った索引を、ブラウザ用の SQLite で引いて同じ結果になるか (52 の docs/197 の段 C5)。 */

const symbol = (name: string, said: string): string => `(symbol "${name}" (property "Description" "${said}") (symbol "${name}_1_1" (pin input line (at 0 0 0) (length 2.54) (name "SDA") (number "1"))))`;
let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'part-index-web-'));
  writeFileSync(join(root, 'My.kicad_sym'), `(kicad_symbol_lib ${symbol('TMP1', 'Temperature Sensor')} ${symbol('LM555', 'Timer 100%')})`);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('node:sqlite と同じ結果を返す', async () => {
  indexDirectory(root, root);
  const node = openIndex(root);
  const web = openWebIndex(await sqlite3InitModule(), readFileSync(indexPath(root)));
  expect(web.symbols).toBe(2);
  for (const query of ['温度センサ', '555', '0%', 'SDA', 'zzz', 'ほげ', '']) expect(web.search(query), query).toEqual(node?.search(query));
  node?.close();
  web.close();
});

test('索引でない字は断る', async () => {
  const sqlite3 = await sqlite3InitModule();
  expect(() => openWebIndex(sqlite3, new TextEncoder().encode('こわれた'.repeat(200)))).toThrow();
});
