// KiCad の公式のフットプリント (約 15,000 個) から、パッドの番号だけを読む (kicad:pads が使う)。
//
// 記号の書庫と同じ 10.0.9 の版に固定し、中身の指紋を確かめる。控えは記号の書庫の隣に置く。**リポジトリには入れない** (CC-BY-SA)。
// 版を上げるときは COMMIT を替えて回し、エラーに出る指紋を DIGEST に写す。
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { cacheDir, download } from '../../packages/part-index/src/node.ts';

const COMMIT = 'eccfd9e53926f0d28096f0b80a9e49ecb21f19f5';
const DIGEST = '3579e888a0f67cce88eb92567ceb845448202dceed7902a74db05e1af0cfb434';
const URL_OF = `https://gitlab.com/api/v4/projects/${encodeURIComponent('kicad/libraries/kicad-footprints')}/repository/archive.tar.gz?sha=${COMMIT}`;
const BLOCK = 512;

const textAt = (bytes, from, length) => {
  const field = bytes.subarray(from, from + length);
  const end = field.indexOf(0);
  return field.toString('utf8', 0, end === -1 ? length : end);
};

/** tar の中のファイル (`{ path, bytes }`) を順に。長い名前は、ustar の前置きと pax の `path` のどちらでも読む。 */
export function* filesOf(tar) {
  let longName = null;
  for (let at = 0; at + BLOCK <= tar.length && tar[at] !== 0;) {
    const size = Number.parseInt(textAt(tar, at + 124, 12), 8);
    if (!Number.isInteger(size)) throw new Error('書庫が読めません (大きさの欄が数字でない)');
    const kind = String.fromCharCode(tar[at + 156]);
    const bytes = tar.subarray(at + BLOCK, at + BLOCK + size);
    if (kind === 'x') longName = /^\d+ path=(.*)$/m.exec(bytes.toString('utf8'))?.[1] ?? null;
    else {
      const [prefix, name] = [textAt(tar, at + 345, 155), textAt(tar, at, 100)];
      if (kind === '0' || kind === '\0') yield { path: longName ?? (prefix === '' ? name : `${prefix}/${name}`), bytes };
      if (kind !== 'g') longName = null;
    }
    at += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
  }
}

/** フットプリントの字にあるパッドの番号。番号の無いパッド (位置決めの穴など) は入らない。 */
export const padsOf = (text) => new Set([...text.matchAll(/\(pad\s+(?:"([^"]*)"|([^\s"()]+))\s/g)].map(([, quoted, bare]) => quoted ?? bare).filter((number) => number !== ''));

/** `冊:名前` → パッドの番号と、中身の指紋。 */
export function readFootprints(archive) {
  const footprints = new Map();
  const hash = createHash('sha256');
  const files = [...filesOf(gunzipSync(archive))].flatMap(({ path, bytes }) => {
    const [, library, name] = /(?:^|\/)([^/]+)\.pretty\/([^/]+)\.kicad_mod$/.exec(path) ?? [];
    return library === undefined ? [] : [{ ref: `${library}:${name}`, bytes }];
  }).sort((a, b) => (a.ref < b.ref ? -1 : 1));
  for (const { ref, bytes } of files) {
    hash.update(`${ref}\0${bytes.length}\0`).update(bytes);
    footprints.set(ref, padsOf(bytes.toString('utf8')));
  }
  return { footprints, digest: hash.digest('hex') };
}

function verified(archive) {
  const { footprints, digest } = readFootprints(archive);
  if (digest !== DIGEST) throw new Error(`KiCad のフットプリントの中身が、決めてある版と違うので使いません (指紋 ${digest})`);
  return footprints;
}

/** 控えから読むか、無ければ取って来る (12 MB)。 */
export async function loadFootprints(said) {
  const path = join(cacheDir(), 'kicad', `kicad-footprints-${COMMIT}.tar.gz`);
  if (existsSync(path)) {
    try {
      return verified(readFileSync(path));
    } catch (error) {
      said(`控えが使えないので取り直します: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  said(`KiCad の公式のフットプリントを取ります: ${URL_OF}`);
  const archive = await download(URL_OF, said);
  const footprints = verified(archive);
  mkdirSync(dirname(path), { recursive: true });
  const working = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(working, archive);
    renameSync(working, path);
  } finally {
    rmSync(working, { force: true });
  }
  return footprints;
}
