#!/usr/bin/env node
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { errorText, extractPerfboardFences, renderPerfboard } from '../core/index.ts';
import type { FenceError } from '../core/index.ts';
import { collectFiles, guardTerminal, readInput, reportNetlist, writeOutput } from 'fence-kit/cli';
import { outputStem, withCardsUsed } from 'fence-kit';
import { cliCards, strictCardsMessage } from 'part-card/cli';
import { STAMP_TEXT } from '../core/version.ts';
import { USAGE, parseArgs } from './args.ts';
import { saidOf } from './said.ts';

type Job = {
  readonly source: string;
  readonly outPath: string;
  readonly label: string;
  /** フェンスが始まる行。**言うことの行番号を Markdown の行に直す**ために要る。 */
  readonly offset: number;
};

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function jobsFor(path: string, outDir: string | null): Job[] {
  const { source, stem, directory, whole } = readInput(path, outDir);
  // `.yaml` は丸ごと 1 枚なので、行番号はそのまま (ずらさない)。
  if (whole) return [{ source, outPath: join(directory, `${stem}.svg`), label: stem, offset: 0 }];

  const fences = extractPerfboardFences(source);
  // 名前の付け方は fence-kit にある (3 つのフェンスで同じもの。書き写さない)。
  return fences.map((fence, index) => ({
    source: fence.source,
    outPath: join(directory, `${outputStem(stem, index, fences.length)}.svg`),
    label: `${stem} (${fence.line} 行目)`,
    offset: fence.line,
  }));
}

/**
 * 言うことを標準エラーへ。**プレビューの帯と同じ文面**で、行番号・行の中身・
 * 綴りを指す印まで揃える (直す場所を探す手間を減らす)。何を言うかは `saidOf`。
 */
const report = (said: readonly FenceError[]): void => {
  for (const error of said) console.error(errorText(error));
};

function main(argv: readonly string[]): number {
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    console.error(`${parsed.message}\n\n${USAGE}`);
    return 2;
  }

  // **版を訊かれたら答えて終わる。** 図も検証もしないので、下の段取りへ進まない。
  if (parsed.value.command === 'version') {
    console.log(STAMP_TEXT);
    return 0;
  }

  const { command, targets, outDir, lang } = parsed.value;
  const cards = cliCards(parsed.value, (line) => console.error(line));
  if (typeof cards === 'string') {
    console.error(`${cards}\n\n${USAGE}`);
    return 2;
  }
  const langOption = lang === null ? {} : { lang };
  const writing = command === 'render';
  let failed = 0;

  try {
    if (writing && outDir) mkdirSync(outDir, { recursive: true });

    for (const target of targets.flatMap(collectFiles)) {
      const table = cards.tableFor(target);
      for (const job of jobsFor(target, outDir)) {
        const { value: result, used } = withCardsUsed(table, () => renderPerfboard(job.source, { offset: job.offset, ...langOption }));
        if (cards.strict && used.length > 0) {
          console.error(strictCardsMessage(job.label, used));
          failed += 1;
        }
        const { svg, netlist, errors } = result;
        if (!writing) {
          console.log(job.label);
        } else if (svg) {
          // 図が 1 つも組めなければ SVG は空。空のファイルを置くより、書かないほうがよい。
          writeOutput(job.outPath, `${svg}\n`);
          console.log(`${job.label} → ${job.outPath}`);
        } else {
          console.log(`${job.label} → 図を組めませんでした`);
        }
        reportNetlist(netlist);
        report(saidOf(result));
        failed += errors.length;
      }
    }
  } catch (error) {
    // 読めない・書けないはユーザーの指定ミスであることが大半なので、
    // スタックトレースではなく理由だけを出す。
    console.error(`ファイルを扱えませんでした: ${reason(error)}`);
    return 2;
  }

  return failed === 0 ? 0 : 1;
}

// ファイルの名前に入れた制御文字で、端末の表示を操らせない (出口の 1 か所で除く)。
guardTerminal();
process.exitCode = main(process.argv.slice(2));
