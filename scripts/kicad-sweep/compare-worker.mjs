// kicad:compare の働き手。ライブラリ 1 冊を KiCad のコンテナで SVG に書き出し、記号ごとに突き合わせて、書き出しを消す。
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { against } from './against.mjs';
import { pictureOf } from './checks.mjs';

const { root, image, withPictures } = workerData;
/** 書き出しの字 (1 枚に 1 行) の上限。いちばん大きい冊で 1 MB に届かない。 */
const MAX_OUTPUT = 64 * 1024 * 1024;

/** 書き出した SVG の場所 (`記号 ユニット` → 手元のファイル)。別の姿 (De Morgan) は読まないので除く。 */
function plotLibrary(library, out) {
  const run = spawnSync('docker', [
    'run', '--rm', '--network', 'none', '--user', `${process.getuid()}:${process.getgid()}`, '-e', 'HOME=/tmp',
    '-v', `${root}:/symbols:ro`, '-v', `${out}:/out`, image,
    'kicad-cli', 'sym', 'export', 'svg', '--black-and-white', '-o', '/out', `/symbols/${library}.kicad_symdir`,
  ], { encoding: 'utf8', maxBuffer: MAX_OUTPUT });
  if (run.error !== undefined) throw run.error;
  if (run.status !== 0) throw new Error(`${library} を KiCad が書き出せません (${run.status}): ${run.stderr.trim().slice(-400)}`);
  return new Map([...run.stdout.matchAll(/^Plotting symbol '(.*)' unit (\d+) to '(.*)'$/gm)]
    .filter(([, , , path]) => !path.endsWith('_demorgan.svg'))
    .map(([, name, unit, path]) => [`${name} ${unit}`, join(out, basename(path))]));
}

parentPort.on('message', ({ library, names, symbols }) => {
  const out = mkdtempSync(join(tmpdir(), 'kicad-compare-'));
  try {
    const files = plotLibrary(library, out);
    const svgOf = (name, unit) => {
      const path = files.get(`${name} ${unit}`);
      return path === undefined ? null : readFileSync(path, 'utf8');
    };
    parentPort.postMessage(names.map((name) => {
      const ref = `${library}/${name}`;
      const result = against(ref, symbols, svgOf);
      if (!withPictures || result.findings.length === 0) return result;
      const { at } = result.findings[0];
      const unit = /\d([A-Z])$/.exec(at.id)?.[1].charCodeAt(0) - 64 || 1;
      return { ...result, pictures: { theirs: svgOf(name, unit), own: pictureOf(ref, symbols, at).svg } };
    }));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
