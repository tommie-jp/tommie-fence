#!/usr/bin/env node
// **部品カードにピンの名前があるのに、図のネットリストが番号や別の名前で呼ぶ組**を全数で探す。
//
//   npm run pin-names                 わけの無い漏れがあれば、直す所を言って 1 で終わる
//   npm run pin-names -- --all        わけのある組も並べる
//   npm run pin-names -- 2N7002       その型番だけ、全部の姿の結果を見る
//
// 直すのは人がする。名前の並びを推測で書くと、違うピンに配線した図を正しいと言ってしまう。
import { REASONS } from './reasons.mjs';
import { casesOf, judge, writtenAs } from './sweep.mjs';

/** 名前を決めている所。漏れを見つけたら最初に見る。 */
const WHERE = {
  breadboard: 'packages/breadboard-fence/src/core/placement/place.ts',
  perfboard: 'packages/perfboard-fence/src/core/parts/pinout.ts',
  copper: 'packages/copper-fence/src/core/parts/footprint.ts',
  circuit: 'packages/circuit-fence/src/core/parts.ts',
};
const SAID = { number: '番号で呼ぶ', other: '別の名前で呼ぶ', refused: '受けない', unnumbered: '番号で指せない' };

/** 全部を判定し、わけの無い漏れ・わけのある組・当たる組の無いわけに分ける。 */
export function sweep(cases = casesOf(), reasons = REASONS) {
  const judged = cases.map((one) => ({ ...one, ...judge(one) }));
  const explained = judged.filter(({ status }) => status !== 'ok')
    .map((one) => ({ ...one, reason: reasons.find(({ covers }) => covers(one)) ?? null }));
  return {
    judged,
    leaks: explained.filter(({ reason }) => reason === null),
    known: explained.filter(({ reason }) => reason !== null),
    stale: reasons.filter((reason) => !explained.some((one) => one.reason === reason)),
  };
}

export const lineOf = (one) => `${one.fence}: ${writtenAs(one)} → ${SAID[one.status] ?? '名前で呼ぶ'}${one.detail === '' ? '' : ` (${one.detail})`}  カードは ${one.pins.join(' ')} [${one.pkg}]`;

function main(args) {
  const showsAll = args.includes('--all');
  const model = args.find((arg) => !arg.startsWith('--'))?.toUpperCase();
  const unknown = args.find((arg) => arg.startsWith('--') && arg !== '--all');
  if (unknown !== undefined) throw new Error(`知らない引数です: ${unknown} (使い方: npm run pin-names -- [--all] [型番])`);

  if (model !== undefined) {
    const { judged } = sweep(casesOf().filter((one) => one.model.toUpperCase() === model));
    if (judged.length === 0) throw new Error(`部品カードに ${model} はありません`);
    console.log(judged.map(lineOf).join('\n'));
    return;
  }

  const { judged, leaks, known, stale } = sweep();
  for (const reason of REASONS) {
    const own = known.filter((one) => one.reason === reason);
    console.log(`${reason.open ? '未対応' : '決め'} ${reason.id}: ${own.length} 組 — ${reason.why}`);
    if (showsAll) console.log(own.map((one) => `    ${lineOf(one)}`).join('\n'));
  }
  console.log(`${judged.length} 組のうち、名前で呼ぶ ${judged.length - leaks.length - known.length}・わけがある ${known.length}・漏れ ${leaks.length}`);

  const problems = [
    ...Object.entries(Object.groupBy(leaks, ({ fence }) => fence)).map(([fence, own]) =>
      [`${fence} の漏れ ${own.length} 組 (名前を決めているのは ${WHERE[fence]})`, ...own.map((one) => `    ${lineOf(one)}`)].join('\n')),
    ...stale.map(({ id }) => `わけの表の ${id} に当たる組がもうありません。scripts/pin-names/reasons.mjs から消します`),
  ];
  if (problems.length > 0) throw new Error(`\n${problems.join('\n')}\n\n名前で呼べるなら直し、呼べないならわけを scripts/pin-names/reasons.mjs に書きます`);
}

if (import.meta.main ?? process.argv[1]?.endsWith('pin-names/main.mjs')) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
