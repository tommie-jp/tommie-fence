import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { indexDirectory } from 'part-index/node';
import { toolsOf } from '../tools.ts';
import type { Host } from '../tools.ts';
import { kicadSymbolsIn, localKicad, serverKicad } from './kicad.ts';

/** 手元版の MCP が KiCad の公式の記号を探し、写していない記号も描く (52 の docs/197 の段 C4)。 */

const symbol = (name: string, said: string, body: string): string => `(symbol "${name}" (property "Description" "${said}") ${body})`;
const BODY = '(symbol "TMP1_1_1" (pin input line (at 0 0 0) (length 2.54) (name "SDA") (number "1")))';
let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'mcp-kicad-'));
  vi.stubEnv('TOMMIE_FENCE_CACHE', join(root, 'cache'));
  mkdirSync(join(root, 'symbols'));
  writeFileSync(join(root, 'symbols', 'My.kicad_sym'), `(kicad_symbol_lib ${symbol('TMP1', 'I2C Temperature Sensor', BODY)} (symbol "TMP2" (extends "TMP1")))`);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const empty = { docs: [], examples: [] };
const library = new Proxy({}, { get: () => empty }) as Host['library'];
const host = (kicad?: Host['kicad']): Host => ({ library, drawers: { png: async () => { throw new Error('使わない'); } }, ...(kicad === undefined ? {} : { kicad }) });
const call = async (name: string, args: unknown, kicad: Host['kicad'] | undefined = localKicad) => {
  const result = await toolsOf(host(kicad)).find((tool) => tool.name === name)?.run(args);
  return { said: result?.content.map((part) => ('text' in part ? part.text : '')).join('\n') ?? '', out: result?.structuredContent ?? {} };
};
const FENCE = '```circuit\nparts:\n  U1: kicad 5,4 My/TMP2\n```\n';

describe('探す先が無いとき', () => {
  const PUBLIC = (name: string, args: unknown) => toolsOf(host()).find((tool) => tool.name === name)?.run(args);
  const notesOf = (out: Readonly<Record<string, unknown>> | undefined): string => (out?.['notes'] as string[]).join('\n');

  test('索引が無ければ、KiCad は探していないことと、索引の作り方を言う', async () => {
    const { said, out } = await call('fence_parts', { query: 'neon' });
    expect(said).toContain('「neon」に当たる部品は表にありません');
    expect(said).toContain('まだ探していません');
    expect(notesOf(out)).toContain('part-card kicad-fetch');
  });

  test('公開版は、このサーバーでは探していないことを言い、索引の作り方は言わない', async () => {
    const out = (await PUBLIC('fence_parts', { query: 'neon' }))?.structuredContent;
    expect(notesOf(out)).toContain('このサーバーでは探していません');
    expect(notesOf(out)).not.toContain('kicad-fetch');
  });

  test('部品の表か種類の名前に当たれば、何も足さない', async () => {
    for (const query of ['NE555', 'LED', '']) {
      expect((await call('fence_parts', { query })).said).not.toContain('探していません');
      expect(JSON.stringify(await PUBLIC('fence_parts', { query }))).not.toContain('探していません');
    }
  });

  test('内蔵に無い記号を書いたら、断る文に加えて、探していないわけを言う', async () => {
    const { said } = await call('fence_check', { markdown: FENCE });
    expect(said).toContain('内蔵にも手元の写しにもありません');
    expect(said).toContain('My/TMP2 は内蔵の記号ではありません');
    expect(said).toContain('part-card kicad-fetch');
    expect(JSON.stringify(await PUBLIC('fence_check', { markdown: FENCE }))).toContain('このサーバーでは探していません');
  });

  test('内蔵の記号だけの図には言わない', async () => {
    const markdown = FENCE.replace('My/TMP2', 'Timer/NE555P');
    expect((await call('fence_check', { markdown })).said).not.toContain('探していません');
    expect(JSON.stringify(await PUBLIC('fence_check', { markdown }))).not.toContain('探していません');
  });
});

describe('索引があるとき', () => {
  beforeEach(() => {
    indexDirectory(join(root, 'symbols'), join(root, 'cache'));
  });

  test('fence_parts が KiCad の記号も返す', async () => {
    const { said, out } = await call('fence_parts', { query: '温度センサ I2C' });
    expect(said).toContain('My/TMP1 — I2C Temperature Sensor (ピン 1 本)');
    expect(out['kicad']).toMatchObject({ total: 2, hits: [{ ref: 'My/TMP1', bundled: false }, { ref: 'My/TMP2' }] });
  });

  test('写していない記号も描き、残すなら写すと言う', async () => {
    const { said, out } = await call('fence_check', { markdown: FENCE });
    expect(out['ok']).toBe(true);
    expect(said).toContain('My/TMP2 は、この機械の KiCad のライブラリから読みました');
    expect(said).toContain('part-card vendor-kicad');
  });

  test('ライブラリにも無い記号は断り、探し直すように言う', async () => {
    const { said } = await call('fence_check', { markdown: FENCE.replace('TMP2', 'TMP9') });
    expect(said).toContain('My/TMP9 は内蔵にも手元の写しにもありません');
    expect(said).not.toContain('写すと描けます');
    expect(said).toContain('My/TMP9 は、この機械の KiCad のライブラリから引けません');
    expect(said).toContain('fence_parts で探し直します');
  });

  test('訳語の無い日本語は、部品の表にも無いときだけ理由を言う', async () => {
    expect((await call('fence_parts', { query: 'ほげ' })).said).toContain('KiCad の記号: 「ほげ」は訳語の表に無い');
  });
});

/** 公開版は、名指ししたフォルダのライブラリだけを引く (`FENCE_MCP_KICAD`)。 */
describe('公開版 (置き場を名指しする)', () => {
  const placed = (): string => join(root, 'placed');
  beforeEach(() => {
    indexDirectory(join(root, 'symbols'), placed());
  });

  test('探して、写していない記号も描き、サーバーから読んだと言う', async () => {
    const found = await call('fence_parts', { query: '温度センサ I2C' }, serverKicad(placed()));
    expect(found.out['kicad']).toMatchObject({ total: 2, hits: [{ ref: 'My/TMP1' }, { ref: 'My/TMP2' }] });
    const { said, out } = await call('fence_check', { markdown: FENCE }, serverKicad(placed()));
    expect(out['ok']).toBe(true);
    expect(said).toContain('My/TMP2 は、このサーバーに置いた KiCad の公式ライブラリから読みました');
    expect(said).toContain('part-card vendor-kicad');
    expect(said).not.toContain('この機械');
  });

  test('ライブラリにあっても描けない記号 (ピンが無い) は、わけを言う (写せば描けるとは言わない)', async () => {
    writeFileSync(join(root, 'symbols', 'Art.kicad_sym'), `(kicad_symbol_lib ${symbol('LOGO', 'Logo', '(symbol "LOGO_1_1" (circle (center 0 0) (radius 1)))')})`);
    indexDirectory(join(root, 'symbols'), placed());
    const { said, out } = await call('fence_check', { markdown: FENCE.replace('My/TMP2', 'Art/LOGO') }, serverKicad(placed()));
    expect(out['ok']).toBe(false);
    expect(said).toContain('Art/LOGO を読めません');
    expect(said).toContain('ピンがありません');
    expect(said).not.toContain('写すと描けます');
    expect(said).not.toContain('読みました');
  });

  test('ライブラリに無い名前は、そう言って探し直すように言う (サーバーの中の道は言わない)', async () => {
    for (const name of ['My/TMP9', 'No/SUCH']) {
      const { said, out } = await call('fence_check', { markdown: FENCE.replace('My/TMP2', name) }, serverKicad(placed()));
      expect(out['ok']).toBe(false);
      expect(said).toContain(`${name} は、このサーバーに置いた KiCad の公式ライブラリに無い名前です`);
      expect(said).toContain('fence_parts で探し直します');
      expect(`${said}\n${JSON.stringify(out)}`).not.toContain(root);
    }
  });

  test('機械の控えの索引は引かない (名指ししたフォルダだけ)', async () => {
    // 控えの置き場 (TOMMIE_FENCE_CACHE) にだけ索引がある。
    indexDirectory(join(root, 'symbols'), join(root, 'cache'));
    const { said, out } = await call('fence_check', { markdown: FENCE }, serverKicad(join(root, 'elsewhere')));
    expect(out['ok']).toBe(false);
    expect(said).not.toContain('読みました');
  });

  test('引けないときは、サーバーの中の話 (パス・索引の作り方・失敗の文面) を返さない', async () => {
    writeFileSync(join(placed(), 'kicad', 'index.sqlite'), '壊れた索引');
    for (const [name, args] of [['fence_parts', { query: 'neon' }], ['fence_check', { markdown: FENCE }]] as const) {
      const { said, out } = await call(name, args, serverKicad(placed()));
      const all = `${said}\n${JSON.stringify(out)}`;
      expect(all).toContain('いまこのサーバーでは探せません');
      for (const inside of [root, 'kicad-fetch', 'kicad-index', 'sqlite', '作り直']) expect(all).not.toContain(inside);
    }
  });

  test('始まる前の確かめ: 引ければ記号の数、引けなければ理由を投げる', () => {
    expect(kicadSymbolsIn(placed())).toBe(2);
    expect(() => kicadSymbolsIn(join(root, 'elsewhere'))).toThrow('索引がありません');
    rmSync(join(root, 'symbols'), { recursive: true });
    expect(() => kicadSymbolsIn(placed())).toThrow('記号のフォルダがありません');
  });
});
