#!/usr/bin/env node
// **書かれた文書を壊していないか**を、固定した控えで見る (約束は docs/compatibility.ja.md)。
//
//   npm run compat                    控えと比べる。違えば 1 で終わる
//   npm run compat -- --freeze        新しい例と新しい言葉を控えに足す。今の控えと違う所があれば、足さずに止まる
//   npm run compat -- --accept=<id>   その 1 枚の控えを今のつながりに直す (文書と違う図や、誤ったネットリストを直したときだけ)
//
// 例の図の見張りは、例と図を一緒に書き換えれば通る。控え (frozen/) は例から切り離した写しなので、
// 例を新しい書き方に直しても、前の書き方が読めなくなれば落ちる。
// 0.x の間に文法を変えたときは、読めなくなったフェンスと言葉を控えから手で消す。1.0 からは消さない (外すのは 2.0)。
import { writeFileSync } from 'node:fs';
import { FENCES, collect, differencesOf, frozenPath, readFence, readFrozen } from './fences.mjs';
import { brokenPromises, surfaceNow } from './surface.mjs';

const USAGE = '使い方: npm run compat -- [--freeze | --accept=<id>]';
const ACCEPT = '--accept=';
const write = (name, value) => writeFileSync(frozenPath(name), `${JSON.stringify(value, null, 2)}\n`);

/** 控えの全部を今のソースと比べ、問題を字で返す。 */
export function problems() {
  const fences = Object.keys(FENCES).flatMap((pkg) => readFrozen(pkg).flatMap((one) => {
    const differences = differencesOf(one, readFence(pkg, one.source));
    return differences.length === 0 ? [] : [[`${pkg}: ${one.id} (控えた元は ${one.from})`, ...differences.map((line) => `    ${line}`)].join('\n')];
  }));
  return [...fences, ...brokenPromises(readFrozen('surface'), surfaceNow())];
}

function freeze() {
  for (const pkg of Object.keys(FENCES)) {
    const frozen = readFrozen(pkg);
    const known = new Set(frozen.map(({ id }) => id));
    const added = collect(pkg).filter(({ id }) => !known.has(id));
    write(pkg, [...frozen, ...added]);
    console.log(`${pkg}: ${added.length} 枚を足した (全部で ${frozen.length + added.length} 枚)`);
  }
  write('surface', surfaceNow());
}

function accept(id) {
  const pkg = Object.keys(FENCES).find((name) => readFrozen(name).some((one) => one.id === id));
  if (pkg === undefined) throw new Error(`控えに ${id} はありません`);
  const cases = readFrozen(pkg).map((one) => {
    if (one.id !== id) return one;
    const { errors, nets } = readFence(pkg, one.source);
    if (errors.length > 0) throw new Error(`読めないフェンスは控え直せません: ${errors.join(' / ')}`);
    return { ...one, nets };
  });
  write(pkg, cases);
  console.log(`${pkg}: ${id} を控え直した。何が変わるかを変更履歴に書く`);
}

function main(args) {
  const [arg] = args;
  if (args.length > 1 || (arg !== undefined && arg !== '--freeze' && !arg.startsWith(ACCEPT))) throw new Error(USAGE);
  if (arg?.startsWith(ACCEPT)) return accept(arg.slice(ACCEPT.length));
  const found = problems();
  if (found.length > 0) throw new Error(`${found.join('\n')}\n\n控えと違う所が ${found.length} か所あります (約束は docs/compatibility.ja.md)`);
  if (arg === '--freeze') return freeze();
  console.log('控えたフェンスと言葉は、どれも今までどおり');
}

if (import.meta.main ?? process.argv[1]?.endsWith('compat/main.mjs')) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
