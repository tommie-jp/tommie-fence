import { createServer } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { download, searchBlocked, KICAD_COMMIT, KICAD_PIN, cacheDir, digestOf, fetchKicad, indexDirectory, indexPath, openIndex, readArchive, takeFromIndex } from './node.ts';
import type { KicadIndex } from './node.ts';
import { sqlite } from './sqlite.ts';

/** 取って来る・索引を作る・探す・取り出す (52 の docs/197 の期 C)。S 式と tar はここで手で組む。 */

const prop = (key: string, value: string): string => `(property "${key}" "${value}")`;
const pin = (number: number, name: string): string => `(pin input line (at 0 ${number} 0) (length 2.54) (name "${name}") (number "${number}"))`;
const lib = (body: string): string => `(kicad_symbol_lib (version 1)\n${body}\n)\n`;
const SENSOR = `(symbol "TMP1" ${prop('Description', 'I2C Temperature Sensor, 100% tested')} ${prop('ki_keywords', 'thermometer')} ${prop('Footprint', 'X:SO-8')} (symbol "TMP1_1_1" ${pin(1, 'SDA')} ${pin(2, 'SCL')}))`;
const CHILD = `(symbol "TMP1B" (extends "TMP1") ${prop('Description', 'I2C Temperature Sensor, better')})`;
const TIMER = `(symbol "NE555P" ${prop('Description', 'Timer, 555 compatible')} (symbol "NE555P_1_1" ${pin(1, 'GND')}))`;
const OTHER = `(symbol "ANE555PX" ${prop('Description', 'Timer, exotic')} (symbol "ANE555PX_1_1" ${pin(1, 'GND')}))`;
const LOGO = '(symbol "LOGO" (symbol "LOGO_0_0"))';

/** 手で組む tar の 1 個。`kind` を替えるとリンクなども作れる。 */
function entry(path: string, text: string, kind = '0'): Buffer {
  const body = Buffer.from(text);
  const head = Buffer.alloc(512);
  head.write(path, 0, 'latin1');
  head.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124, 'latin1');
  head.write(kind, 156, 'latin1');
  return Buffer.concat([head, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
}
const at = (library: string, name: string): string => `kicad-symbols-x/${library}.kicad_symdir/${name}.kicad_sym`;
const ARCHIVE = gzipSync(Buffer.concat([
  entry('pax_global_header', 'comment', 'g'),
  entry(at('Sensor', 'TMP1'), lib(SENSOR)), entry(at('Sensor', 'TMP1B'), lib(CHILD)), entry(at('Sensor', 'LOGO'), lib(LOGO)),
  entry(at('Timer', 'NE555P'), lib(TIMER)), entry(at('Timer', 'ANE555PX'), lib(OTHER)),
  entry('kicad-symbols-x/../../evil.kicad_symdir/X.kicad_sym', 'x'), entry('kicad-symbols-x/Timer.kicad_symdir/a b.kicad_sym', 'x'),
  Buffer.alloc(1024),
]));
const DIGEST = digestOf(readArchive(ARCHIVE));

let cache = '';
let opened: KicadIndex | null = null;
const open = (): KicadIndex => {
  opened = openIndex(cache);
  if (opened === null) throw new Error('索引が無い');
  return opened;
};
beforeEach(() => {
  cache = mkdtempSync(join(tmpdir(), 'part-index-'));
});
afterEach(() => {
  opened?.close();
  opened = null;
  rmSync(cache, { recursive: true, force: true });
});
const refs = (query: string, options = {}): readonly string[] | string => {
  const index = open();
  const found = index.search(query, options);
  index.close();
  opened = null;
  return typeof found === 'string' ? found : found.hits.map((hit) => hit.ref);
};

test('取る版は、内蔵の記号の版と同じ', () => {
  expect(KICAD_PIN.commit).toBe(KICAD_COMMIT);
});

describe('fetchKicad', () => {
  const get = async (): Promise<Uint8Array> => ARCHIVE;

  test('取って索引を作り、2 度目は取り直さない', async () => {
    const first = await fetchKicad({ cache, get, digest: DIGEST });
    expect(first).toMatchObject({ symbols: 4, downloaded: true, skipped: [{ ref: 'Sensor/LOGO' }] });
    const second = await fetchKicad({ cache, digest: DIGEST, get: async () => { throw new Error('取り直した'); } });
    expect(second.downloaded).toBe(false);
    expect(readdirSync(join(cache, 'kicad')).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  test('中身が決めた版と違えば使わず、何も残さない', async () => {
    await expect(fetchKicad({ cache, get, digest: '0'.repeat(64) })).rejects.toThrow('決めてある版と違う');
    expect(existsSync(join(cache, 'kicad'))).toBe(false);
  });

  test('控えが壊れていたら取り直す', async () => {
    await fetchKicad({ cache, get, digest: DIGEST });
    const path = join(cache, 'kicad', readdirSync(join(cache, 'kicad')).find((name) => name.endsWith('.gz')) ?? '');
    writeFileSync(path, 'こわれた');
    const index = open();
    const [taken] = takeFromIndex(index, ['Timer/NE555P']);
    expect(taken?.ok === false && taken.error).toContain('索引を作ったときと違います');
    index.close();
    expect((await fetchKicad({ cache, get, digest: DIGEST })).downloaded).toBe(true);
  });

  test('途中で切れた圧縮ファイルは断る', () => {
    expect(() => readArchive(gzipSync(entry(at('A', 'B'), 'x'.repeat(2000)).subarray(0, 900)))).toThrow('途中で切れている');
  });
});

describe('探す', () => {
  beforeEach(async () => {
    await fetchKicad({ cache, get: async () => ARCHIVE, digest: DIGEST });
  });

  test('型番の途中・説明・キーワード・ピンの名前・日本語で当たる', () => {
    expect(refs('555')).toEqual(['Timer/NE555P', 'Timer/ANE555PX']);
    expect(refs('ne555p')).toEqual(['Timer/NE555P', 'Timer/ANE555PX']);
    // 派生の記号は、親のキーワードを継ぐ。
    expect(refs('thermometer')).toEqual(['Sensor/TMP1', 'Sensor/TMP1B']);
    expect(refs('SDA SCL')).toEqual(['Sensor/TMP1', 'Sensor/TMP1B']);
    expect(refs('温度センサ better')).toEqual(['Sensor/TMP1B']);
    expect(refs('zzz')).toEqual([]);
  });

  test('2 字以下の言葉と記号の字も、書いたとおりに探す', () => {
    expect(refs('0%')).toEqual(['Sensor/TMP1']);
    expect(refs('_')).toEqual([]);
    expect(refs('timer) OR (sensor')).toEqual([]);
  });

  test('ライブラリ・ピンの本数・個数で絞る', () => {
    expect(refs('timer', { library: 'sensor' })).toEqual([]);
    expect(refs('5', { pins: 1, limit: 1 })).toEqual(['Timer/NE555P']);
    const index = open();
    expect(index.search('timer', { limit: 1 })).toMatchObject({ total: 2, hits: [{ ref: 'Timer/NE555P', bundled: true, pins: 1, units: 1 }] });
    expect(index.refsNamed('ne555p')).toEqual(['Timer/NE555P']);
    expect([index.has('Timer/NE555P'), index.has('Timer/NO')]).toEqual([true, false]);
  });

  test('記号を親ごと取り出す', () => {
    const index = open();
    const [taken] = takeFromIndex(index, ['Sensor/TMP1B']);
    expect(taken?.ok && taken.files).toEqual([{ name: 'TMP1B', text: lib(CHILD) }, { name: 'TMP1', text: lib(SENSOR) }]);
    for (const [ref, said] of [['Sensor/NONE', '記号 NONE がありません'], ['None/X', 'ライブラリ None がありません'], ['X', 'ライブラリ/記号'], ['a/b/c', 'ライブラリ/記号']] as const) {
      const [bad] = takeFromIndex(index, [ref]);
      expect(bad?.ok === false && bad.error).toContain(said);
    }
  });
});

describe('indexDirectory', () => {
  test('2 つの形のライブラリを読み、記号もそこから取り出す', () => {
    const root = join(cache, 'symbols');
    mkdirSync(join(root, 'Sensor.kicad_symdir'), { recursive: true });
    writeFileSync(join(root, 'Sensor.kicad_symdir', 'TMP1.kicad_sym'), lib(SENSOR));
    writeFileSync(join(root, 'Timer.kicad_sym'), lib(`${TIMER}\n${OTHER}`).replaceAll('\n', '\r\n'));
    writeFileSync(join(root, 'Broken.kicad_sym'), '(kicad_symbol_lib (symbol "X"');
    expect(indexDirectory(root, cache).symbols).toBe(3);
    const [taken] = takeFromIndex(open(), ['Timer/ANE555PX']);
    expect(taken?.ok && taken.files[0]?.text).not.toContain('\r');
  });

  test('ライブラリの無い所・ディレクトリでない所は断る', () => {
    expect(() => indexDirectory(cache, cache)).toThrow('ライブラリ');
    expect(() => indexDirectory(join(cache, 'none'), cache)).toThrow('ディレクトリではありません');
  });
});

describe('openIndex', () => {
  test('無ければ null、読めない索引は作り直しを頼む', () => {
    expect(openIndex(cache)).toBeNull();
    mkdirSync(join(cache, 'kicad'));
    writeFileSync(indexPath(cache), 'SQLite でない字'.repeat(100));
    expect(() => openIndex(cache)).toThrow('作り直します');
  });

  test('形の版が違う索引は使わない', async () => {
    await fetchKicad({ cache, get: async () => ARCHIVE, digest: DIGEST });
    const db = sqlite().open(indexPath(cache), false);
    db.exec("UPDATE meta SET value = '0' WHERE key = 'version'");
    db.close();
    expect(() => openIndex(cache)).toThrow('形が違います');
  });

  test('索引は記号の字を持たず、読むだけで開く', async () => {
    await fetchKicad({ cache, get: async () => ARCHIVE, digest: DIGEST });
    expect(readFileSync(indexPath(cache)).includes('kicad_symbol_lib')).toBe(false);
  });
});

test('控えの置き場は環境変数で変わる', () => {
  expect(cacheDir({ TOMMIE_FENCE_CACHE: cache })).toBe(cache);
  if (process.platform !== 'win32') expect(cacheDir({ XDG_CACHE_HOME: '/x' })).toBe('/x/tommie-fence');
});

test('この Node では探せる', () => {
  expect(searchBlocked()).toBeNull();
});

describe('download', () => {
  const served = async (status: number, use: (url: string) => Promise<void>): Promise<IncomingHttpHeaders> => {
    let seen: IncomingHttpHeaders = {};
    const server = createServer((request, response) => {
      seen = request.headers;
      response.writeHead(status).end('中身');
    });
    await new Promise<void>((ready) => { server.listen(0, '127.0.0.1', ready); });
    try {
      await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    } finally {
      server.close();
    }
    return seen;
  };

  test('ブラウザのふりの見出しを付けずに取る (付けると GitLab が 406 で断る)', async () => {
    const seen = await served(200, async (url) => {
      expect(Buffer.from(await download(url, () => undefined)).toString()).toBe('中身');
    });
    expect(Object.keys(seen).filter((name) => name.startsWith('sec-'))).toEqual([]);
  });

  test('断られたら番号を言い、つながらなければ理由を言う', async () => {
    await served(406, async (url) => { await expect(download(url, () => undefined)).rejects.toThrow('HTTP 406'); });
    await expect(download('http://127.0.0.1:1/', () => undefined)).rejects.toThrow('ECONNREFUSED');
  });
});
