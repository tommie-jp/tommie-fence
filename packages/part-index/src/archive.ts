import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { KICAD_LIMITS, isSafeKicadName } from 'fence-kit';

/**
 * KiCad の公式ライブラリの圧縮ファイル (GitLab の `tar.gz`。12 MB) を読む (52 の docs/197 の段 C1)。
 *
 * **展開した物をディスクに置かない。** 23,000 個のファイル (250 MB) を書く代わりに、圧縮したまま持って、要る記号だけを
 * メモリの中で取り出す (全部の展開と走査で 0.6 秒)。書き出すのは名前を確かめた 1 個だけなので、tar の中の道
 * (`../`・リンク) に書き先を決めさせることも無い。
 */

/** ライブラリの名前 → 記号の名前 → 字。 */
export type Library = { readonly library: string; readonly symbols: ReadonlyMap<string, string> };

const BLOCK = 512;
/** 展開した大きさの上限 (今は 252 MB)。小さな圧縮ファイルでメモリを食い尽くさせない。 */
const MAX_UNPACKED = 600_000_000;
const ENTRY = /^[^/]+\/([^/]+)\.kicad_symdir\/([^/]+)\.kicad_sym$/;

function field(head: Buffer, start: number, length: number): string {
  const text = head.toString('latin1', start, start + length);
  const end = text.indexOf('\0');
  return end < 0 ? text : text.slice(0, end);
}

/** tar の普通のファイルを順に渡す。大きさが読めない・途中で切れているなら例外。 */
function* entries(tar: Buffer): Generator<{ readonly path: string; readonly body: Buffer }> {
  let at = 0;
  while (at + BLOCK <= tar.length) {
    const head = tar.subarray(at, at + BLOCK);
    if (head[0] === 0) return;
    const size = Number.parseInt(field(head, 124, 12).trim() || '0', 8);
    if (!Number.isSafeInteger(size) || size < 0 || at + BLOCK + size > tar.length) throw new Error('圧縮ファイルの中身が途中で切れているか、壊れています');
    const type = field(head, 156, 1);
    const prefix = field(head, 345, 155);
    if (type === '0' || type === '') yield { path: `${prefix === '' ? '' : `${prefix}/`}${field(head, 0, 100)}`, body: tar.subarray(at + BLOCK, at + BLOCK + size) };
    at += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
  }
}

/** 圧縮ファイルの中の記号を、ライブラリごとに読む。`only` を渡せばそのライブラリだけ。並びは名前の順。 */
export function readArchive(gz: Uint8Array, only?: ReadonlySet<string>): readonly Library[] {
  const libraries = new Map<string, Map<string, string>>();
  for (const { path, body } of entries(gunzipSync(gz, { maxOutputLength: MAX_UNPACKED }))) {
    const match = ENTRY.exec(path);
    const [library, name] = [match?.[1], match?.[2]];
    if (library === undefined || name === undefined || (only !== undefined && !only.has(library))) continue;
    if (!isSafeKicadName(library) || !isSafeKicadName(name) || body.length > KICAD_LIMITS.bytes) continue;
    const symbols = libraries.get(library) ?? new Map<string, string>();
    symbols.set(name, body.toString('utf8').replaceAll('\r\n', '\n'));
    libraries.set(library, symbols);
  }
  return [...libraries].map(([library, symbols]) => ({ library, symbols })).sort((a, b) => (a.library < b.library ? -1 : 1));
}

/**
 * 中身の指紋。**圧縮ファイルそのものの指紋は使わない** — GitLab は頼まれるたびに固め直すので、同じコミットでも
 * バイトが変わりうる。記号の名前と字だけから取れば、固め方に依らない。
 */
export function digestOf(libraries: readonly Library[]): string {
  const hash = createHash('sha256');
  for (const { library, symbols } of libraries) {
    for (const name of [...symbols.keys()].sort()) hash.update(`${library}/${name}\0${createHash('sha256').update(symbols.get(name) ?? '').digest('hex')}\n`);
  }
  return hash.digest('hex');
}
