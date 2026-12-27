// 検査の結果を並べ、既知の表と比べ、終了コードを決める (kicad:compare・kicad:nets・kicad:pads が使う)。
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, knownOf, totals } from './report.mjs';

/** 端末に並べる件数。 */
const SHOWN = 30;

const said = (list, line, rest) => {
  for (const one of list.slice(0, SHOWN)) console.error(line(one));
  if (list.length > SHOWN) console.error(`  ほか ${list.length - SHOWN} 件${rest}`);
};

/** `list` があれば、見つけた物を全部 (表に載っている物も) 1 行ずつ書き出す。表計算に貼れるタブ区切り。 */
function writeList(path, results) {
  const rows = results.flatMap(({ ref, findings }) => findings.map(({ check, count, detail }) => [check, ref, count, detail].join('\t')));
  writeFileSync(path, `${['検査\t記号\t件数\t中身', ...rows.sort()].join('\n')}\n`);
  console.log(`\n見つけた物の一覧: ${path}`);
}

/** `known` は表の URL、`command` は書き直すときに打つ物 (`npm run kicad:pads`)、`elsewhere` は組に分けたときにほかの組が回す記号。違いがあれば終了コードを 1 にする。 */
export function settle({ results, checks, known: url, command, isPartial, update = false, list = null, elsewhere }) {
  for (const { check, symbols, count, example } of totals(results, checks)) {
    console.log(`${String(symbols).padStart(6)} 個 ${String(count).padStart(7)} 件  ${check.padEnd(10)}${checks[check]}${example === '' ? '' : `\n${' '.repeat(21)}例: ${JSON.stringify(example)}`}`);
  }
  if (list !== null) writeList(list, results);
  const file = basename(fileURLToPath(url));
  if (update) {
    writeFileSync(url, `${JSON.stringify(knownOf(results, checks), null, 1)}\n`);
    console.log(`\n${file} を書き直しました`);
  }
  const known = JSON.parse(readFileSync(url, 'utf8'));
  const { worse, stale } = compare(results, known, { isPartial, checks, elsewhere });
  said(worse, ({ ref, check, was, count, detail, at }) => `  増えた: ${check} ${ref}${at ? ` (${[at.id, at.words].filter(Boolean).join(' ')})` : ''} ${was} → ${count} 件。${detail}`, '増えました');
  said(stale, ({ ref, check, was, count }) => `  減った: ${check} ${ref} ${was} → ${count} 件`, '減りました');
  if (worse.length + stale.length === 0) {
    console.log(`\n**合格**: 表 (${file}) と同じです`);
    return;
  }
  console.error(`\n**不合格**: 表 (${file}) より増えた物 ${worse.length} 件・減った物 ${stale.length} 件。中身を確かめ、これでよければ ${command} -- --update で表を書き直します`);
  process.exitCode = 1;
}

/** 本体を動かし、投げられたら理由と使い方を言って終了コード 2 で終わる。 */
export async function runMain(main, usage) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (process.argv.length > 2) console.error(`\n${usage}`);
    process.exitCode = 2;
  }
}
