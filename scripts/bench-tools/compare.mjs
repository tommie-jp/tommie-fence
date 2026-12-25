// `fence_compare` の採点。同じ回路の 2 枚には「同じ」と言い、片方を壊したら「違う」と言うかを見る。
import { readFileSync } from 'node:fs';
import { LEAST } from '../bench-misses/judge.mjs';
import { brokenPairs, isKnownDifferent, KIND, pairKey, pairsOf, partsOf, replaced } from './pairs.mjs';

export const FULL = { found: 50, quiet: 30, sure: 10, placed: 10 };

/** 壊し方。どれも、回路図という手本があるので誤りと言える。 */
export const HOWS = {
  cut: '線を抜いた', nudge: '線の端を 1 つずらした', flip: 'LED を逆向きにした', short: '部品の両端を線でつないだ', supply: '電源の + と GND を線でつないだ',
  value: '値を 1 桁違えた', drop: '部品を 1 個抜いた', turn: 'トランジスターを裏返しに挿した',
};

const splitRef = (ref) => ref.split('.', 1)[0];

/** 壊したせいで、つなぐ相手の組が変わったピン。 */
function movedPins(before, after) {
  const mates = (netlist) => new Map(netlist.flatMap(({ refs }) => refs.map((ref) => [ref, [...refs].sort().join(' ')])));
  const [was, now] = [mates(before), mates(after)];
  return [...new Set([...was.keys(), ...now.keys()])].filter((ref) => was.get(ref) !== now.get(ref));
}

/**
 * 回路図から見て、本当に違う回路になったか。回路図に無い機器 (計器など) の線だけが変わったのなら、回路図と比べて言えることは無い。
 * 両方にある部品どうしの組が変わったか、両方にある部品と電源のつなぎ方が変わったかで決める。
 */
export function isTellable(shared, outside, before, after) {
  const only = (netlist) => netlist.map(({ refs }) => refs.filter((ref) => shared.has(splitRef(ref)) || outside(ref)).sort().join(' ')).filter((line) => line.split(' ').some((ref) => shared.has(splitRef(ref)))).sort().join('\n');
  return only(before) !== only(after);
}

const POWER_PIN = /^(\+|-|−|V[+-]|GND|VCC|VDD|\+?\d+(\.\d+)?V\d*|BAT[+-]?|OUT[+-])$/i;

/** 1 本の文書を測る。`check` と `compare` は道具を呼ぶ口。 */
export async function measureCompare(file, { check, compare }) {
  const markdown = readFileSync(file, 'utf8');
  const done = [];
  for (const { base, here } of pairsOf(markdown)) {
    if (isKnownDifferent(file, { here })) continue;
    const where = `${file} の ${base.index} 枚目と ${here.index} 枚目`;
    const ask = async (text) => (await compare({ markdown: text, figures: [base.index, here.index], base: base.index })).structuredContent;
    const report = await ask(markdown);
    const pair = report?.pairs[0];
    if (pair === undefined) continue;
    const kind = KIND[here.name];
    const netlist = (await check({ kind, source: here.source })).structuredContent.figures[0].netlist;
    const results = [];
    const shared = new Set(partsOf(base.source).map(({ id }) => id).filter((id) => partsOf(here.source).some((part) => part.id === id && part.type !== 'device')));
    const devices = new Set(partsOf(here.source).filter(({ type }) => type === 'device' || type === 'battery').map(({ id }) => id));
    const isPower = (ref) => devices.has(splitRef(ref)) && POWER_PIN.test(ref.slice(ref.indexOf('.') + 1));
    // 合っている組に「違う」と言う道具は、壊した組にも「違う」と言う。気づいたことにしない。
    if (report.ok) {
      for (const { how, marks, what, source } of brokenPairs({ base, here })) {
        const now = (await check({ kind, source })).structuredContent.figures[0];
        const isWired = how !== 'value' && how !== 'drop';
        if (now === undefined || now.errors.length > 0 || (isWired && !isTellable(shared, isPower, netlist, now.netlist))) continue;
        const answer = await ask(replaced(markdown, here, source));
        const names = [...marks, ...movedPins(netlist, now.netlist).map(splitRef)];
        const said = JSON.stringify(answer.pairs[0]) + answer.notes.join(' ');
        results.push({ how, what, isCaught: !answer.ok, isPlaced: names.some((name) => new RegExp(`(?<![\\w.])${name.replaceAll(/\W/g, '\\$&')}(?!\\w)`).test(said)) });
      }
    }
    done.push({ where, key: pairKey({ base, here }), isQuiet: report.ok, isSure: report.ok && pair.complete, pair, results });
  }
  return done;
}

/** 100 点満点。気づく点は、壊し方ごとの割合の平均。 */
export function scoreCompare(pairs) {
  const results = pairs.flatMap((pair) => pair.results);
  const tally = Object.keys(HOWS).map((how) => {
    const own = results.filter((one) => one.how === how);
    return { how, all: own.length, caught: own.filter(({ isCaught }) => isCaught).length };
  });
  const told = tally.filter(({ all }) => all >= LEAST);
  const caught = results.filter(({ isCaught }) => isCaught);
  const share = (all, good) => (all === 0 ? 0 : good / all);
  const marks = {
    found: FULL.found * share(told.length, told.reduce((sum, one) => sum + one.caught / one.all, 0)),
    quiet: FULL.quiet * share(pairs.length, pairs.filter(({ isQuiet }) => isQuiet).length),
    sure: FULL.sure * share(pairs.length, pairs.filter(({ isSure }) => isSure).length),
    placed: FULL.placed * share(caught.length, caught.filter(({ isPlaced }) => isPlaced).length),
  };
  return { marks, tally, total: Object.values(marks).reduce((sum, one) => sum + one, 0) };
}

export function linesOfCompare(pairs, show) {
  const { marks, tally, total } = scoreCompare(pairs);
  const missed = pairs.flatMap(({ where, results }) => results.filter(({ isCaught }) => !isCaught).map((one) => ({ ...one, where })));
  return [
    `**${total.toFixed(1)} 点** / 100 — 違いに気づく ${marks.found.toFixed(1)}/${FULL.found}・同じ組に黙っている ${marks.quiet.toFixed(1)}/${FULL.quiet}・「同じ回路」と言い切る ${marks.sure.toFixed(1)}/${FULL.sure}・場所を言う ${marks.placed.toFixed(1)}/${FULL.placed}`,
    `  同じ回路の組 ${pairs.length} (うち「違う」と言われた ${pairs.filter(({ isQuiet }) => !isQuiet).length})`,
    ...tally.map(({ how, all, caught }) => `  ${String(caught).padStart(4)} / ${String(all).padEnd(4)} ${all < LEAST ? '(数が足りないので点に入れない) ' : ''}${HOWS[how]}`),
    ...(show === 0 ? [] : [
      ...pairs.filter(({ isQuiet }) => !isQuiet).slice(0, show).map(({ where, pair }) => `  言い過ぎ ${where}: ${JSON.stringify({ 違い: pair.mismatches, 逆: pair.flipped, 値: pair.values, 無い部品: pair.missing }).slice(0, 700)}`),
      ...Object.keys(HOWS).flatMap((how) => missed.filter((one) => one.how === how).slice(0, show)).map(({ how, where, what }) => `  見逃し ${how} ${where}: ${what}`),
      ...pairs.filter(({ isQuiet, isSure }) => isQuiet && !isSure).slice(0, show).map(({ where, pair }) => `  言い切らない ${where}: ${JSON.stringify({ 回路図だけ: pair.onlyBase.filter(({ pins }) => pins.length > 0), 基板だけ: pair.onlyHere.filter(({ pins }) => pins.length > 0), 呼び名: pair.unnamed, 片方だけのピン: pair.loose, 相手なし: pair.alone }).slice(0, 500)}`),
    ]),
  ];
}
