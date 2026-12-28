#!/usr/bin/env node
// KiCad の記号の試験を順に全部回し、最後に合否を 1 つの表で言う (人が手で回すときの入口。使い方は README.md)。
//
//   npm run kicad:all                   全部 (Docker が動いていれば KiCad 自身との突き合わせも)
//   npm run kicad:all -- --no-compare   KiCad 自身との突き合わせを飛ばす
//
// 1 つ落ちても残りは回す。1 つでも落ちたら終了コードは 1。**既知の表は書き直さない** (書き直すのは各命令の --update)。
import { spawnSync } from 'node:child_process';
import { hasDocker } from './container.mjs';
import { runMain } from './settle.mjs';

const USAGE = '使い方: npm run kicad:all -- [--no-compare]';
const TESTS = [
  ['kicad:check', '検査そのものの試験'],
  ['kicad:pads', 'ピンの番号とフットプリントの突き合わせ'],
  ['kicad:nets', '全部のピンに線を引いたネットリスト'],
  ['kicad:circuits', '資料で確かめた部品を回路の中で使った結線と計算'],
  ['kicad:every', '全部の記号を回路に入れた結線'],
  ['kicad:sweep', '全部の記号を 8 つの向きで描いた崩れ'],
  ['kicad:reach', '全部の記号を名前だけで頼み、公開版の置き場から引いて描けるか'],
  ['kicad:compare', 'KiCad 自身が描いた図との突き合わせ'],
  ['kicad:roundtrip', 'to-kicad で書いた回路図と、KiCad のネットリスト'],
];

/** KiCad が要るので、Docker が無ければ飛ばす命令。 */
const NEEDS_KICAD = ['kicad:compare', 'kicad:roundtrip'];
/** Docker が無くても、KiCad に渡さずに回せる命令。 */
const CAN_SKIP_KICAD = ['kicad:circuits', 'kicad:every'];

const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function runOne([script, what], skipped) {
  if (skipped !== null && NEEDS_KICAD.includes(script)) return { script, what, said: `飛ばした (${skipped})`, ok: true, took: '' };
  console.log(`\n━━ ${script}: ${what}\n`);
  const started = performance.now();
  const args = skipped !== null && CAN_SKIP_KICAD.includes(script) ? ['--', '--no-kicad'] : [];
  const { status, error } = spawnSync(NPM, ['run', '--silent', script, ...args], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (error !== undefined) throw error;
  return { script, what, said: status === 0 ? '合格' : '不合格', ok: status === 0, took: ` ${((performance.now() - started) / 1000).toFixed(0)} 秒` };
}

await runMain(async () => {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg !== '--no-compare');
  if (unknown.length > 0) throw new Error(`知らない引数です: ${unknown.join(' ')}`);
  const skipped = args.length > 0 ? '--no-compare' : hasDocker() ? null : 'Docker が動いていない';
  const results = TESTS.map((one) => runOne(one, skipped));
  console.log('\n━━ まとめ\n');
  for (const { script, what, said, took } of results) console.log(`  ${said}  ${script} (${what})${took}`);
  if (results.some(({ ok }) => !ok)) {
    console.error('\n落ちた命令の出力を読みます。読み方は scripts/kicad-sweep/README.md');
    process.exitCode = 1;
  }
}, USAGE);
