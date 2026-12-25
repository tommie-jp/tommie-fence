// 測った結果を、点と一覧の字にする (純関数)。
import { HOWS } from './breakages.mjs';
import { FULL, LEAST, scoreOf, tallyOf } from './judge.mjs';

const percent = (some, all) => (all === 0 ? '—' : `${(some / all * 100).toFixed(1)}%`);
const reasonOf = (entry) => entry.replaceAll(/[\w.+#-]*\d[\w.+#-]*/g, 'N').slice(0, 110);

/** `figures` は run.mjs の結果。`show` は種類ごとに並べる数 (0 なら点と個数だけ)。 */
export function reportOf({ figures, skipped }, show = 10) {
  const results = figures.flatMap(({ ref, results: own }) => own.map((one) => ({ ...one, ref })));
  const loud = figures.filter(({ needless }) => needless.length > 0);
  const tally = tallyOf(results);
  const score = scoreOf({ figures: figures.length, needless: loud.length, tally });
  const refused = figures.flatMap((one) => one.refused);
  const lines = [
    score === null ? '点なし (図か、壊した数が足りない)' : `**${score.total.toFixed(1)} 点** / 100 (気づく ${score.found.toFixed(1)}/${FULL.found}・黙っている ${score.quiet.toFixed(1)}/${FULL.quiet}・場所を言う ${score.placed.toFixed(1)}/${FULL.placed})`,
    `図 ${figures.length} 枚 (測れない図 ${skipped} 枚を除く)。壊す前から余計な文句を言われる図 ${loud.length} 枚。壊すと KiCad の図に書けない物 ${refused.length} 個 (${Object.keys(HOWS).map((how) => `${how} ${refused.filter((one) => one.startsWith(`${how} `)).length}`).join('・')})`,
    ...Object.entries(tally).map(([how, { all, caught, placed, silent, only }]) =>
      `  ${percent(caught, all).padStart(6)}  ${String(caught).padStart(4)} / ${String(all).padEnd(4)} 場所 ${String(placed).padEnd(4)} ${all < LEAST ? '(数が足りないので点に入れない) ' : ''}${HOWS[how]}。KiCad も黙った ${silent} 個 (うち fence_check は言った ${only} 個)`),
  ];
  if (show === 0) return { score, tally, lines };
  const listed = (title, some) => (some.length === 0 ? [] : ['', `${title} ${some.length} 件`, ...some.slice(0, show)]);
  const missed = (how) => results.filter((one) => one.how === how && one.isTold && !one.isCaught).map(({ ref, name, what, truth }) => `  ${ref} (${name}) ${what} — ${truth.map(({ type, places }) => `${type} ${places.join(' ')}`).slice(0, 3).join('、')}`);
  const counts = [...loud.flatMap(({ needless }) => [...new Set(needless.map(reasonOf))]).reduce((all, one) => all.set(one, (all.get(one) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);
  return { score, tally, lines: [
    ...lines,
    ...Object.keys(HOWS).flatMap((how) => listed(`気づかなかった物: ${HOWS[how]}`, missed(how))),
    ...listed('場所が違った物', results.filter((one) => one.isTold && one.isCaught && !one.isPlaced).map(({ ref, name, how, what, said, truth }) => `  ${ref} (${name}) ${how} ${what} — ${said[0].slice(0, 90)} ⇔ ${truth[0].type} ${truth[0].places.join(' ')}`)),
    ...listed('余計な文句の種類', counts.map(([reason, count]) => `  ${String(count).padStart(4)} ${reason}`)),
    ...listed('余計な文句を言われた図', loud.map(({ ref, name, needless }) => `  ${ref} (${name}) ${needless[0].slice(0, 160)}`)),
    ...listed('書けなかった物', refused.map((one) => `  ${one.slice(0, 160)}`)),
  ] };
}
