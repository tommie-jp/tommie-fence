// 図面を KiCad の ERC とネットリストに掛ける。1 つのコンテナの中で、まとめて並べて回す。
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { childOf, childrenOf, parseSexpr, wordAt } from '../../packages/fence-kit/src/index.ts';
import { kicadShell } from '../kicad-sweep/container.mjs';

const ERC = 'timeout 60 kicad-cli sch erc --severity-all --format json -o {}.json {}.kicad_sch';
const NETS = 'timeout 60 kicad-cli sch export netlist --format kicadsexpr -o {}.net {}.kicad_sch';

/** `files`: 名前 → 図面の字。`withNets`: ネットリストも書く名前。結果は `out` の `名前.json` `名前.net`。 */
export function runKicad(out, files, withNets) {
  for (const [name, text] of files) {
    writeFileSync(join(out, `${name}.kicad_sch`), text);
    writeFileSync(join(out, `${name}.kicad_pro`), '{}');
  }
  const run = (command, names) => (names.length === 0 ? undefined
    : kicadShell(out, `xargs -P 8 -I{} sh -c "HOME=/tmp/{}; export HOME; mkdir -p /tmp/{}; ${command} >/dev/null 2>&1 || true"`, names.join('\n')));
  run(ERC, [...files.keys()]);
  run(NETS, withNets);
}

/** 指摘の並び (`type` と、`items` の説明の字)。KiCad が読めなければ null。 */
export function ercOf(out, name) {
  const path = join(out, `${name}.json`);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')).sheets.flatMap(({ violations }) => violations.map(({ type, items }) => ({ type, items: items.map(({ description }) => description) })));
}

/** KiCad の書いたネット (`['R1.1', 'U1.3']` の並び)。 */
export function netsOf(out, name) {
  const path = join(out, `${name}.net`);
  const parsed = existsSync(path) ? parseSexpr(readFileSync(path, 'utf8')) : null;
  if (parsed === null || !parsed.ok) return null;
  const word = (list, head) => wordAt(childOf(list, head) ?? { items: [] }, 1) ?? '';
  return childrenOf(childOf(parsed.value, 'nets'), 'net').map((net) => childrenOf(net, 'node').map((node) => `${word(node, 'ref')}.${word(node, 'pin')}`).filter((node) => !node.startsWith('#')));
}
