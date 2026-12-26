// 固定したフェンスを今のソースで読み、つながりが控えと同じかを見る (npm run compat)。
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileCircuit, extractCircuitFences } from '../../packages/circuit-fence/src/core/index.ts';
import { extractBreadboardFences, renderBreadboard } from '../../packages/breadboard-fence/src/core/index.ts';
import { extractPerfboardFences, renderPerfboard } from '../../packages/perfboard-fence/src/core/index.ts';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** 互換を約束するフェンス (docs/compatibility.ja.md)。 */
export const FENCES = {
  'circuit-fence': { extract: extractCircuitFences, read: compileCircuit },
  'breadboard-fence': { extract: extractBreadboardFences, read: renderBreadboard },
  'perfboard-fence': { extract: extractPerfboardFences, read: renderPerfboard },
};

/** circuit のうち約束しない物: KiCad の記号と `spice:` の欄。 */
const EXPERIMENTAL = /^\s*spice\s*:|:\s*kicad\s|type:\s*kicad\b/m;
export const isPromised = (source) => !EXPERIMENTAL.test(source);

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** 並びに依らない形のネットリスト: `名前: ピン ピン …` の一覧。 */
export const netsOf = (netlist) => netlist.map(({ name, refs }) => `${name}: ${[...refs].sort(byText).join(' ')}`).sort(byText);

/** フェンス 1 枚を読む。図が無いのもエラーとして返す。 */
export function readFence(pkg, source) {
  const { svg, netlist, errors } = FENCES[pkg].read(source);
  const said = errors.map(({ line, message }) => `${line ?? '-'} 行目: ${message}`);
  return { errors: svg ? said : [...said, '図が出ない'], nets: netsOf(netlist) };
}

/** 控えと比べて、違う所を字で返す。空なら同じ。 */
export function differencesOf({ nets: frozen }, { errors, nets }) {
  const gone = frozen.filter((net) => !nets.includes(net)).map((net) => `控えにだけある  ${net}`);
  const added = nets.filter((net) => !frozen.includes(net)).map((net) => `今だけある      ${net}`);
  return [...errors.map((message) => `読めない        ${message}`), ...gone, ...added];
}

const idOf = (source) => createHash('sha256').update(source).digest('hex').slice(0, 12);

/** 例と文書のフェンスから、控えられる物 (約束の内で、誤り無く読める物) を集める。同じ中身は 1 つにする。 */
export function collect(pkg) {
  const cases = ['examples', 'docs'].flatMap((folder) => {
    const dir = join(ROOT, 'packages', pkg, folder);
    return readdirSync(dir).filter((name) => name.endsWith('.md')).sort().flatMap((name) => FENCES[pkg]
      .extract(readFileSync(join(dir, name), 'utf8'))
      .map(({ source }, index) => ({ id: idOf(source), from: `${folder}/${basename(name)}#${index + 1}`, source })));
  });
  const unique = [...new Map(cases.filter(({ source }) => isPromised(source)).map((one) => [one.id, one])).values()];
  return unique.flatMap((one) => {
    const { errors, nets } = readFence(pkg, one.source);
    return errors.length > 0 ? [] : [{ ...one, nets }];
  });
}

export const frozenPath = (name) => join(ROOT, 'scripts/compat/frozen', `${name}.json`);
export const readFrozen = (name) => JSON.parse(readFileSync(frozenPath(name), 'utf8'));
