// kicad:every の働き手。渡された記号の束を回路に入れて調べて返す。
import { parentPort, workerData } from 'node:worker_threads';
import { readKicadSymbol } from '../../packages/fence-kit/src/index.ts';
import { autoPartsOf } from './autoPart.mjs';
import { judge } from './judge.mjs';
import { askKicad } from './kicad.mjs';

/** 記号 1 つの図 (大きければ何枚か)。読めない記号は図が無い (断り方は kicad:sweep が見る)。 */
function figuresOf(library, name, symbols) {
  const read = readKicadSymbol(name, (wanted) => symbols.get(wanted) ?? null);
  if (!read.ok) return [];
  const ref = `${library}/${name}`;
  try {
    return autoPartsOf(read.value).map((part) => judge(ref, part, symbols));
  } catch (error) {
    throw new Error(`${ref} を回路に入れられません: ${error.message}`, { cause: error });
  }
}

/** 記号の字の表を、冊の名前から引く。周りの部品 (抵抗など) の冊は、束と別に渡される。 */
const shelfOf = (library, symbols) => (wanted) => new Map([...(workerData.shared.get(wanted) ?? []), ...(wanted === library ? symbols : [])]);

/** 図ごとの指摘を、検査ごとに 1 つにまとめる。 */
const merged = (findings) => [...Map.groupBy(findings, ({ check }) => check)].map(([check, some]) => {
  const all = some.flatMap((one) => one.all);
  return { check, count: all.length, detail: all[0], all };
});

parentPort.on('message', ({ library, names, symbols }) => {
  const drawn = names.map((name) => ({ ref: `${library}/${name}`, figures: figuresOf(library, name, symbols) }));
  const all = drawn.flatMap(({ figures }) => figures);
  const said = workerData.kicad && all.length > 0 ? askKicad(all, shelfOf(library, symbols)) : all.map(() => []);
  const byFigure = new Map(all.map((figure, index) => [figure, said[index]]));
  parentPort.postMessage(drawn.map(({ ref, figures }) => ({
    ref, figures: figures.length,
    wired: figures.reduce((sum, { circuit }) => sum + [...circuit.nets.values()].filter((net) => net !== null).length, 0),
    findings: merged(figures.flatMap((figure) => [...figure.findings, ...byFigure.get(figure)])),
  })));
});
