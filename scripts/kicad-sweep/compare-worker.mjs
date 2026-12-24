// kicad:compare の働き手。ライブラリ 1 冊を KiCad のコンテナで SVG に書き出し、記号ごとに突き合わせて、書き出しを消す。
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { readKicadSymbol } from '../../packages/fence-kit/src/index.ts';
import { against, drawnOf } from './against.mjs';
import { LETTERS, pictureOf, TURNS } from './checks.mjs';
import { reachOf, sheetOf, shelve, split } from './sheet.mjs';

const { root, image, withPictures } = workerData;
/** 書き出しの字 (1 枚に 1 行) の上限。いちばん大きい冊で 1 MB に届かない。 */
const MAX_OUTPUT = 64 * 1024 * 1024;

/** コンテナの中で kicad-cli を動かし、言ったことを返す。`/out` は `out`、`/symbols` は公式ライブラリ。 */
function kicad(out, args) {
  const run = spawnSync('docker', [
    'run', '--rm', '--network', 'none', '--user', `${process.getuid()}:${process.getgid()}`, '-e', 'HOME=/tmp',
    '-v', `${root}:/symbols:ro`, '-v', `${out}:/out`, image, 'kicad-cli', ...args,
  ], { encoding: 'utf8', maxBuffer: MAX_OUTPUT });
  if (run.error !== undefined) throw run.error;
  if (run.status !== 0) throw new Error(`kicad-cli ${args[0]} が動きません (${run.status}): ${run.stderr.trim().slice(-400)}`);
  return run.stdout;
}

/** 書き出した SVG の場所 (`記号 ユニット` → 手元のファイル)。別の姿 (De Morgan) は読まないので除く。 */
function plotLibrary(library, out) {
  const said = kicad(out, ['sym', 'export', 'svg', '--black-and-white', '-o', '/out', `/symbols/${library}.kicad_symdir`]);
  return new Map([...said.matchAll(/^Plotting symbol '(.*)' unit (\d+) to '(.*)'$/gm)]
    .filter(([, , , path]) => !path.endsWith('_demorgan.svg'))
    .map(([, name, unit, path]) => [`${name} ${unit}`, join(out, basename(path))]));
}

const inOut = (work) => {
  const out = mkdtempSync(join(tmpdir(), 'kicad-compare-'));
  try {
    return work(out);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
};

/** 回さない向き。記号の書き出しと比べる (置き場は書かれていないので、重なる所を探す)。 */
const plain = ({ library, names, symbols }) => inOut((out) => {
  const files = plotLibrary(library, out);
  const svgOf = (name, unit) => {
    const path = files.get(`${name} ${unit}`);
    return path === undefined ? null : readFileSync(path, 'utf8');
  };
  return names.map((name) => {
    const ref = `${library}/${name}`;
    const result = against(ref, symbols, (...at) => {
      const svg = svgOf(...at);
      return svg === null ? null : { drawn: drawnOf(svg) };
    });
    if (!withPictures || result.findings.length === 0) return result;
    const { at } = result.findings[0];
    const unit = /\d([A-Z])$/.exec(at.id)?.[1].charCodeAt(0) - 64 || 1;
    return { ...result, pictures: { theirs: svgOf(name, unit), own: pictureOf(ref, symbols, at).svg } };
  });
});

/** 回した 7 つの向き。回路図に並べて描かせた物と比べる。派生の記号の絵は親と同じなので、親だけ見る。 */
const turned = ({ library, names, symbols }) => inOut((out) => {
  const turns = TURNS.slice(1);
  const cells = shelve(names.flatMap((name) => {
    const read = readKicadSymbol(name, (wanted) => symbols.get(wanted) ?? null);
    if (!read.ok) return [];
    const reach = reachOf(read.value);
    return Array.from({ length: Math.min(read.value.units, LETTERS) }, (_, index) => turns.map((turn) => ({ name, unit: index + 1, turn, reach }))).flat();
  }));
  if (cells.length === 0) return [];
  writeFileSync(join(out, 'sheet.kicad_sch'), sheetOf(library, cells, symbols));
  mkdirSync(join(out, 'svg'));
  kicad(out, ['sch', 'export', 'svg', '--black-and-white', '--exclude-drawing-sheet', '--no-background-color', '-o', '/out/svg', '/out/sheet.kicad_sch']);
  const parts = new Map(split(cells, drawnOf(readFileSync(join(out, 'svg', 'sheet.svg'), 'utf8')))
    .map((cell) => [`${cell.name} ${cell.unit} ${cell.turn.words}`, cell]));
  return names.map((name) => against(`${library}/${name}`, symbols, (one, unit, turn) => parts.get(`${one} ${unit} ${turn.words}`) ?? null, turns));
});

parentPort.on('message', (batch) => parentPort.postMessage(batch.isTurned ? turned(batch) : plain(batch)));
