import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { get as httpGet } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { get as httpsGet } from 'node:https';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { kicadParentOf } from 'fence-kit';
import { KICAD_SOURCE } from 'kicad-symbols';
import { takeKicadSymbol } from 'part-card/node';
import type { KicadTaken } from 'part-card/node';
import { digestOf, readArchive } from './archive.ts';
import type { Library } from './archive.ts';
import { buildIndex, readDirectory } from './build.ts';
import type { Built, Origin } from './build.ts';
import { INDEX_VERSION } from './schema.ts';
import { searchWith } from './search.ts';
import type { SearchOptions, SearchResult } from './search.ts';
import { sqlite } from './sqlite.ts';

/**
 * KiCad の公式ライブラリを取って来て (`fetchKicad`)、索引を作り、探し (`searchKicad`)、記号を取り出す (`takeFromIndex`)。
 * CLI (`part-card`)・拡張・手元版の MCP が使う。**描く経路は使わない。**
 *
 * 置き場は 1 つ (利用者ごとの控えのディレクトリ) で、索引も 1 つ。作り直せば置き換わる。
 */

/** 取る版。内蔵の記号 (kicad-symbols) と同じコミット。 */
export const KICAD_COMMIT = KICAD_SOURCE.commit;
/** その版の中身の指紋 (`digestOf`)。版を上げたら測り直す (`node.test.ts` が内蔵の版との食い違いを見張る)。 */
export const KICAD_PIN = { commit: '63659d9742145fe38f5a04081971d3ca3944c313', digest: '679215636c3caf27b70d9ff1536eaa72af5f930115a6dd5f57ca8f7ac59a863c' } as const;
/** 取り先。頁の「ダウンロード」の番地はプログラムからの取得を断る (406) ので、GitLab の API を使う。 */
export const KICAD_ARCHIVE_URL = `https://gitlab.com/api/v4/projects/${encodeURIComponent('kicad/libraries/kicad-symbols')}/repository/archive.tar.gz?sha=${KICAD_PIN.commit}`;

/** 取って来る大きさの上限 (今は 12 MB) と、待つ時間。 */
const MAX_DOWNLOAD = 100_000_000;
const TIMEOUT_MS = 180_000;

type Env = Readonly<Record<string, string | undefined>>;

/** 控えの置き場。`TOMMIE_FENCE_CACHE` で変えられる。 */
export function cacheDir(env: Env = process.env): string {
  const own = env['TOMMIE_FENCE_CACHE'];
  if (own !== undefined && own !== '') return resolve(own);
  const local = env['LOCALAPPDATA'];
  if (process.platform === 'win32' && local !== undefined && local !== '') return join(local, 'tommie-fence');
  const xdg = env['XDG_CACHE_HOME'];
  return join(xdg !== undefined && xdg.startsWith('/') ? xdg : join(homedir(), '.cache'), 'tommie-fence');
}

export const indexPath = (cache = cacheDir()): string => join(cache, 'kicad', 'index.sqlite');
const archivePath = (cache: string): string => join(cache, 'kicad', `kicad-symbols-${KICAD_PIN.commit}.tar.gz`);

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** 応答を待つ。転送先は追わない (決めた番地がそのまま返す)。 */
const responseOf = (url: string): Promise<IncomingMessage> => new Promise((done, fail) => {
  const get = url.startsWith('http:') ? httpGet : httpsGet;
  get(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': 'tommie-fence' } }, done).on('error', fail);
});

/**
 * 取って来る。**`fetch` は使わない** — ブラウザのふりの見出し (`sec-fetch-mode: cors`) を外せず、
 * GitLab が頁への直リンクと見なして 406 で断る (途中の控えに当たったときだけ取れて、気付きにくい)。
 */
export async function download(url: string, said: (message: string) => void): Promise<Uint8Array> {
  const response = await responseOf(url);
  if (response.statusCode !== 200) {
    response.destroy();
    throw new Error(`${url} を取れません (HTTP ${response.statusCode ?? '?'})`);
  }
  const chunks: Uint8Array[] = [];
  let [size, next] = [0, 2_000_000];
  for await (const chunk of response as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > MAX_DOWNLOAD) throw new Error(`大きすぎるので止めました (${MAX_DOWNLOAD / 1_000_000} MB まで)`);
    if (size > next) {
      said(`取っています… ${(size / 1_000_000).toFixed(0)} MB`);
      next += 2_000_000;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** 取って来た物が、この版の中身と 1 字も違わないか。 */
function verified(bytes: Uint8Array, pin: string): readonly Library[] {
  const libraries = readArchive(bytes);
  const digest = digestOf(libraries);
  if (digest !== pin) throw new Error(`KiCad の公式ライブラリの中身が、決めてある版と違うので使いません (指紋 ${digest.slice(0, 12)}…)`);
  return libraries;
}

export type FetchOptions = {
  readonly cache?: string;
  readonly said?: (message: string) => void;
  /** 試験のための差し替え口。 */
  readonly get?: (url: string, said: (message: string) => void) => Promise<Uint8Array>;
  readonly digest?: string;
};

/** 公式ライブラリの圧縮ファイル。`libraries` は中身を開いた物。 */
export type KicadArchive = { readonly path: string; readonly bytes: Uint8Array; readonly libraries: readonly Library[]; readonly downloaded: boolean };

/** 公式ライブラリを、控えから読むか取って来る。**版は固定**で、もう取ってあれば取り直さない。索引には触らない。 */
export async function loadArchive(options: FetchOptions = {}): Promise<KicadArchive> {
  const { cache = cacheDir(), said = () => undefined, get = download, digest = KICAD_PIN.digest } = options;
  const path = archivePath(cache);
  if (existsSync(path)) {
    const bytes = readFileSync(path);
    try {
      return { path, bytes, libraries: verified(bytes, digest), downloaded: false };
    } catch {
      said('控えが壊れているので取り直します');
    }
  }
  said(`KiCad の公式ライブラリを取ります: ${KICAD_ARCHIVE_URL}`);
  const bytes = await get(KICAD_ARCHIVE_URL, said);
  const libraries = verified(bytes, digest);
  mkdirSync(dirname(path), { recursive: true });
  const working = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(working, bytes);
    renameSync(working, path);
  } finally {
    rmSync(working, { force: true });
  }
  return { path, bytes, libraries, downloaded: true };
}

/** 公式ライブラリを取って来て索引を作る。取ってあれば取り直さず、索引だけ作り直す。 */
export async function fetchKicad(options: FetchOptions = {}): Promise<Built & { readonly downloaded: boolean }> {
  sqlite(); // 使えない Node なら、12 MB を取る前に言う。
  const { cache = cacheDir(), said = () => undefined } = options;
  const { path, bytes, libraries, downloaded } = await loadArchive(options);
  said('索引を作っています…');
  return { ...buildIndex(indexPath(cache), { kind: 'archive', path, sha256: sha256(bytes), commit: KICAD_PIN.commit }, libraries), downloaded };
}

/** 入れてある KiCad の symbols のディレクトリから索引を作る。記号を写すときも、そこから読む。 */
export function indexDirectory(root: string, cache = cacheDir()): Built {
  const path = resolve(root);
  if (statSync(path, { throwIfNoEntry: false })?.isDirectory() !== true) throw new Error(`${root} はディレクトリではありません (KiCad の symbols のディレクトリを指します)`);
  const libraries = [...readDirectory(path)];
  if (libraries.length === 0) throw new Error(`${root} に KiCad のライブラリ (.kicad_sym か .kicad_symdir) がありません`);
  return buildIndex(indexPath(cache), { kind: 'directory', path }, libraries);
}

/** この環境で探せるか。探せなければ理由 (`node:sqlite` の無い古い Node)。 */
export function searchBlocked(): string | null {
  try {
    sqlite();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export type KicadIndex = {
  readonly symbols: number;
  readonly origin: Origin;
  /** 探す。言葉が読めないときは理由。 */
  readonly search: (query: string, options?: SearchOptions) => SearchResult | string;
  /** 参照を名前で引く (`NE555P` → `Timer/NE555P`)。同じ名前の記号が複数のライブラリにあれば全部。 */
  readonly refsNamed: (name: string) => readonly string[];
  /** 参照 (`ライブラリ/記号`) そのものがあるか。 */
  readonly has: (ref: string) => boolean;
  readonly close: () => void;
};

export const NO_INDEX = 'KiCad の記号の索引がまだありません。part-card kicad-fetch (公式ライブラリ 約 12 MB を取ります) か、part-card kicad-index (入れてある KiCad から作ります) で作ります';

/** 索引を開く。まだ無ければ null。形の違う索引・壊れた索引は例外で言う。 */
export function openIndex(cache = cacheDir()): KicadIndex | null {
  const path = indexPath(cache);
  if (!existsSync(path)) return null;
  const db = sqlite().open(path, true);
  try {
    const facts = Object.fromEntries(db.prepare('SELECT key, value FROM meta').all().map((row) => [String(row['key']), String(row['value'])]));
    if (facts['version'] !== String(INDEX_VERSION)) throw new Error('形が違います');
    return {
      symbols: Number(facts['symbols']),
      origin: {
        kind: facts['kind'] === 'archive' ? 'archive' : 'directory', path: facts['path'] ?? '',
        ...(facts['sha256'] ? { sha256: facts['sha256'] } : {}), ...(facts['commit'] ? { commit: facts['commit'] } : {}),
      },
      search: (query, options) => searchWith((sql, values) => db.prepare(sql).all(...values), query, options),
      refsNamed: (name) => db.prepare('SELECT ref FROM sym WHERE name = ? COLLATE NOCASE ORDER BY ref').all(name).map((row) => String(row['ref'])),
      has: (ref) => db.prepare('SELECT 1 FROM sym WHERE ref = ?').all(ref).length > 0,
      close: () => {
        if (db.isOpen) db.close();
      },
    };
  } catch (error) {
    db.close();
    throw new Error(`KiCad の記号の索引が読めません (${error instanceof Error ? error.message : String(error)})。part-card kicad-fetch か kicad-index で作り直します`);
  }
}

const failed = (error: string): KicadTaken => ({ ok: false, error });

/** 同じライブラリの記号の字から、記号と `extends` の親をそろえる。 */
function withParents(library: string, name: string, symbols: ReadonlyMap<string, string>, source: string): KicadTaken {
  const files: { name: string; text: string }[] = [];
  for (let wanted: string | undefined = name; wanted !== undefined;) {
    const text = symbols.get(wanted);
    if (text === undefined) return failed(files.length === 0 ? `${library} に記号 ${wanted} がありません` : `${name} の親 ${wanted} がありません`);
    if (files.some((file) => file.name === wanted)) return failed(`${name} の extends が輪になっています`);
    files.push({ name: wanted, text });
    wanted = kicadParentOf(text);
  }
  return { ok: true, library, name, files, source };
}

/** 圧縮ファイルから取り出す。展開に 0.3 秒かかるので、何個でも 1 度で済ませる。 */
function takeFromArchive(origin: Origin, refs: readonly string[]): readonly KicadTaken[] {
  const bytes = readFileSync(origin.path);
  if (origin.sha256 !== undefined && sha256(bytes) !== origin.sha256) {
    return refs.map(() => failed(`${origin.path} が索引を作ったときと違います。part-card kicad-fetch で取り直します`));
  }
  const libraries = new Map(readArchive(bytes, new Set(refs.map((ref) => ref.split('/')[0] ?? ''))).map((one) => [one.library, one.symbols]));
  return refs.map((ref) => {
    const [library = '', name = '', ...rest] = ref.split('/');
    if (rest.length > 0 || name === '') return failed(`${ref}: 記号は「ライブラリ/記号」で書きます (Timer/NE555P)`);
    const symbols = libraries.get(library);
    return symbols === undefined ? failed(`ライブラリ ${library} がありません`)
      : withParents(library, name, symbols, `KiCad の公式ライブラリ (${origin.commit?.slice(0, 8) ?? '版は不明'})`);
  });
}

/** 索引の元から、記号 (と親) の字を取り出す。返す並びは `refs` の並び。書き出すのは `part-card/node` の `writeKicadSymbol`。 */
export function takeFromIndex(index: KicadIndex, refs: readonly string[]): readonly KicadTaken[] {
  if (refs.length === 0) return [];
  return index.origin.kind === 'archive' ? takeFromArchive(index.origin, refs) : refs.map((ref) => takeKicadSymbol(ref, [index.origin.path]));
}

export { NoSqliteError } from './sqlite.ts';
export { digestOf, readArchive } from './archive.ts';
export type { Library } from './archive.ts';
export { buildIndex, readDirectory } from './build.ts';
export type { Built, Origin } from './build.ts';
export { MAX_FILLED, createKicadFiller, createReportingFiller, fillFromIndex, kicadAbsentNote, kicadDrawnNote, kicadRefsMissing } from './fill.ts';
export type { KicadFilled, KicadFiller } from './fill.ts';
