#!/usr/bin/env node
// KiCad の公式ライブラリの部品を**言葉で探し、見つけた物を回路図と実体図に描けるか**を採点する (100 点満点)。AI は使わない。
//
//   npm run bench -- kicad-find                      版を固定した公式ライブラリで (初回は 12 MB を取る)
//   npm run bench -- kicad-find --show=50            引かれた理由を並べる数 (既定 10)
//   npm run bench -- kicad-find --symbols=<場所>     入れてある KiCad の symbols のディレクトリで
//   npm run bench -- kicad-find --public             公開版と同じ置き場 (1 記号 1 ファイルに開いた物) を作って、公開版の口で
//
// 手元版の MCP と同じに、`fence_parts` で探し、返ってきた記号と行を `fence_render` に渡す。
// **索引は使い捨ての場所に作る** — 利用者の索引 (part-card kicad-index で作った物かもしれない) に触らない。
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { localKicad, serverKicad } from '../../packages/fence-mcp/src/host/kicad.ts';
import { buildKicadLibrary } from '../../packages/fence-mcp/src/host/kicadLibrary.ts';
import { toolsOf } from '../../packages/fence-mcp/src/tools.ts';
import { KICAD_PIN, buildIndex, indexDirectory, indexPath, loadArchive } from '../../packages/part-index/src/node.ts';
import { library } from '../bench-tools/tool.mjs';
import { runMain } from '../kicad-sweep/settle.mjs';
import { ABSENT, ASKS } from './asks.mjs';
import { linesOfFind, measureFind } from './measure.mjs';

const USAGE = '使い方: npm run bench -- kicad-find [--show=10] [--symbols=<KiCad の symbols のディレクトリ> | --public]';

/** 絵には焼かない (描けたかは SVG が出来たかで分かる)。焼く所まで来たら、印だけを返す。 */
const png = async (svg) => {
  if (!svg.includes('<svg')) throw new Error('図になっていません');
  return { data: Buffer.from('png'), width: 1, height: 1, scale: 1 };
};

await runMain(async () => {
  const { values } = parseArgs({ options: { show: { type: 'string', default: '10' }, symbols: { type: 'string' }, public: { type: 'boolean', default: false } } });
  const show = Number(values.show);
  if (!Number.isInteger(show) || show < 0) throw new Error('--show には 0 以上の整数を書きます');
  if (values.public && values.symbols !== undefined) throw new Error('--public と --symbols は一緒に書けません (公開版の置き場は、版を固定した公式ライブラリから作ります)');
  const cache = mkdtempSync(join(tmpdir(), 'kicad-find-'));
  try {
    if (values.public) {
      // 公開版のイメージを作るときと同じ道具で置き場を作る (packages/fence-mcp/Dockerfile)。
      await buildKicadLibrary(cache, { said: console.error });
    } else if (values.symbols === undefined) {
      const { path, bytes, libraries } = await loadArchive({ said: console.error });
      buildIndex(indexPath(cache), { kind: 'archive', path, sha256: createHash('sha256').update(bytes).digest('hex'), commit: KICAD_PIN.commit }, libraries);
    } else {
      indexDirectory(values.symbols, cache);
    }
    // 手元版の口 (`localKicad`) が、作った索引を開くようにする。公開版の口には、置き場を名指しする。
    process.env.TOMMIE_FENCE_CACHE = cache;
    const kicad = values.public ? serverKicad(cache) : localKicad;
    const tools = new Map(toolsOf({ library, drawers: { png }, kicad }).map(({ name, run }) => [name, run]));
    const measured = await measureFind(ASKS, ABSENT, { parts: tools.get('fence_parts'), render: tools.get('fence_render') });
    console.log(`KiCad の部品を探して描く${values.public ? ' (公開版の置き場)' : values.symbols === undefined ? '' : ' (固定した版ではないライブラリ)'}: ${linesOfFind(measured, show).join('\n')}`);
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
}, USAGE);
