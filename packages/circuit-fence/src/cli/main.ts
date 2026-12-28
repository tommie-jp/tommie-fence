#!/usr/bin/env node
import { mkdirSync, readFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import {
  STAMP_TEXT, compileCircuit, extractCircuitFences, finishSvg, outputStem, shiftErrors,
} from '../core/index.ts';
import type { CompileResult } from '../core/index.ts';
import { collectFiles, guardTerminal, reportNetlist, writeOutput } from 'fence-kit/cli';
import { withCardsUsed } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { cliCards, strictCardsMessage } from 'part-card/cli';
import { createReportingFiller } from 'part-index/node';
import { FROM_KICAD, SPICE, TO_KICAD, USAGE, parseArgs } from './args.ts';
import { fromKicad } from './fromKicad.ts';
import { checkHeading, reportErrors, reportNotices, reportProblem } from './report.ts';
import { toKicad } from './toKicad.ts';

type Job = {
  readonly source: string;
  readonly stem: string;
  readonly directory: string;
  readonly label: string;
  /**
   * そのフェンスの ``` が書かれた Markdown の行 (`.yaml` は 0)。
   * 読めなかった行を Markdown の行へ戻すのに使う (プレビューの帯と揃える)。
   */
  readonly line: number;
};

const isYaml = (path: string): boolean => ['.yaml', '.yml'].includes(extname(path));

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function jobsFor(path: string, outDir: string | null): Job[] {
  const stem = basename(path, extname(path));
  const directory = outDir ?? resolve(path, '..');
  const source = readFileSync(path, 'utf8');

  if (isYaml(path)) return [{ source, stem, directory, label: stem, line: 0 }];

  const fences = extractCircuitFences(source);
  return fences.map((fence, index) => ({
    source: fence.source,
    stem: outputStem(stem, index, fences.length),
    directory,
    label: `${stem} (${fence.line} 行目)`,
    line: fence.line,
  }));
}

/**
 * 1 枚**調べるだけ**。何も書き出さず、読めなかった行とネットリストを出す。
 *
 * 書きながら回すときと、CI で文法だけを見るときのための道。
 * 見るものは描くときと同じ (compileCircuit を同じ的で呼ぶ) ので、ここで通った図は
 * プレビューでも同じことを言われない。**ERC だけがここに多い** — 図を描くたびに
 * 出すものではないので (記号を 1 つ見せる図は端が開いていて当たり前)、
 * KiCad と同じく**確かめたいときに走らせるもの**にしてある。
 */
function checkJob(job: Job): number {
  const { svg, netlist, errors: raw, notices, erc } = compileCircuit(job.source, { erc: true });
  const errors = shiftErrors(raw, job.line);

  if (svg === null) {
    reportProblem(`${job.label}: 図にできませんでした`);
    reportErrors(errors);
    return Math.max(errors.length, 1);
  }

  console.log(checkHeading(job.label, errors.length));
  reportNetlist(netlist);
  reportErrors(errors);
  // **ERC はお知らせと同じ並びに出す。** 分けて返るようになったのは editor の
  // 帯で畳むためで (52 の docs/55)、ここでの見え方は変える理由が無い。
  reportNotices(shiftErrors([...notices, ...erc], job.line));
  return errors.length;
}

/**
 * 1 枚描く。図にできなかった数を返す。図は TeX を使わずに描く (52 の docs/182 の段 3)。
 * 書き出すのは `.svg` だけ — 字体は読み手の環境のゴシックで、TeX のフォントは使わない。
 */
function runJob(job: Job, compiled: CompileResult): number {
  const { svg: drawn, netlist, theme, width, errors: raw, notices, debug } = compiled;
  const errors = shiftErrors(raw, job.line);

  if (drawn === null) {
    reportProblem(`${job.label}: 図にできませんでした`);
    reportErrors(errors);
    return Math.max(errors.length, 1);
  }

  const svgPath = join(job.directory, `${job.stem}.svg`);
  // プレビューと同じ色・大きさを当ててから書き出す (仕上げの順番は core/render/finish.ts が持っている)。
  // auto のときの線は currentColor のままで、単体で開けば地の文字色 (黒) になる。字はもう入っているので注釈は差し込まない。
  writeOutput(svgPath, `${finishSvg(drawn, { notes: [], theme, width })}\n`);
  console.log(`${job.label} → ${svgPath}`);
  reportNetlist(netlist);
  reportErrors(errors);
  reportNotices(shiftErrors(notices, job.line), debug);
  return errors.length;
}

/** SPICE のネットリストを 1 本書き出す。書き出せなかった数を返す。 */
function spiceJob(job: Job): number {
  const { spice, errors: raw } = compileCircuit(job.source, { spice: true });
  const errors = shiftErrors([...raw, ...(spice?.refused ?? [])], job.line);
  if (spice === null || spice.deck === null || errors.length > 0) {
    reportProblem(`${job.label}: ネットリストにできませんでした`);
    reportErrors(errors);
    return Math.max(errors.length, 1);
  }
  const path = join(job.directory, `${job.stem}.cir`);
  writeOutput(path, spice.deck);
  console.log(`${job.label} → ${path}`);
  reportNotices(shiftErrors(spice.assumed, job.line));
  return 0;
}

/** 書き出す動詞ごとの仕事。 */
function runVerb(job: Job, flags: ReadonlySet<string>, table: CardTable | undefined): number {
  if (flags.has(SPICE)) return spiceJob(job);
  return flags.has(TO_KICAD) ? toKicad(job, table) : runJob(job, compileCircuit(job.source));
}

function main(argv: readonly string[]): number {
  if (argv[0] === FROM_KICAD) return fromKicad(argv.slice(1));

  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    reportProblem(`${parsed.message}\n\n${USAGE}`);
    return 2;
  }

  if (parsed.value.command === 'version') {
    console.log(STAMP_TEXT);
    return 0;
  }

  const { command, targets, outDir } = parsed.value;
  const cards = cliCards(parsed.value, reportProblem);
  if (typeof cards === 'string') {
    reportProblem(`${cards}\n\n${USAGE}`);
    return 2;
  }
  // 内蔵にも手元の写しにも無い KiCad の記号は、利用者の索引があれば、その元のライブラリから読む (手元版の MCP と同じ)。
  // 手元の物を読まない (`--no-cards`)・公開できるかを確かめる (`--strict-cards`) ときは読まない。
  const isFilling = !parsed.value.flags.has('--no-cards') && !cards.strict;
  const fill = isFilling ? createReportingFiller(reportProblem) : (_text: string, table: CardTable | undefined) => table;
  let failed = 0;

  try {
    if (outDir) mkdirSync(outDir, { recursive: true });

    // 同じ名前で 2 回書くと、先に書いたほうが黙って消える
    // (`foo.md` と `foo.yaml` を一緒に渡したときなど)。
    const written = new Map<string, string>();

    for (const target of targets.flatMap(collectFiles)) {
      const own = cards.tableFor(target);
      /** 手元のカードを有効にして組む。`--strict-cards` なら、手元のカードの型番を使った図を誤りに数える。 */
      const strictOf = (job: Job, used: readonly string[]): number => {
        if (!cards.strict || used.length === 0) return 0;
        reportProblem(strictCardsMessage(job.label, used));
        return 1;
      };
      for (const job of jobsFor(target, outDir)) {
        const table = fill(job.source, own);
        // check は何も書き出さないので、書き出し先の重なりは起きない。
        if (command === 'check') {
          const { value, used } = withCardsUsed(table, () => checkJob(job));
          failed += value + strictOf(job, used);
          continue;
        }

        const path = join(job.directory, job.stem);
        const owner = written.get(path);
        if (owner !== undefined) {
          reportProblem(`${job.label}: 出力先が ${owner} と重なります (--out を分けるか名前を変えてください)`);
          failed += 1;
          continue;
        }
        written.set(path, job.label);
        const { value, used } = withCardsUsed(table, () => runVerb(job, parsed.value.flags, table));
        failed += value + strictOf(job, used);
      }
    }
  } catch (error) {
    // 読めない・書けないはユーザーの指定ミスであることが大半なので、
    // スタックトレースではなく理由だけを出す。
    reportProblem(`ファイルを扱えませんでした: ${reason(error)}`);
    return 2;
  }

  return failed === 0 ? 0 : 1;
}

// ファイルの名前に入れた制御文字で、端末の表示を操らせない (出口の 1 か所で除く)。
guardTerminal();
process.exitCode = main(process.argv.slice(2));
