#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import {
  STAMP_TEXT, VERSION, attachSourceText, compileCircuit, embedFonts, extractCircuitFences, finishSvg, outputStem, shiftErrors,
  texFontFamilies,
} from '../core/index.ts';
import type { CompileResult } from '../core/index.ts';
import { loadTexFonts, texFontDir } from '../host/texFonts.ts';
import { renderTex } from '../host/texSvg.ts';
import { standaloneTex } from '../core/tex/generate.ts';
import { texErrors } from '../core/tex/texLog.ts';
import { collectFiles, reportNetlist } from 'fence-kit/cli';
import { withCardsUsed } from 'fence-kit';
import { cliCards, strictCardsMessage } from 'part-card/cli';
import { USAGE, cacheDirOf, embedsFonts, emitsTex, parseArgs } from './args.ts';
import { hashOf } from '../host/hash.ts';
import { createDiskStore, texCacheKey } from '../host/texCache.ts';
import type { FigureStore } from '../host/texCache.ts';
import { checkHeading, reportErrors, reportNotices, reportProblem } from './report.ts';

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

const firstLine = (text: string): string => text.split('\n', 1)[0] ?? '';

/**
 * その `.tex` を書いてよいか。
 *
 * プレビュー用と `--emit-tex` の `.tex` は同じ名前になるので、`--out` を分け
 * 忘れると片方が黙って消える (examples/out はスナップショットの期待値でもある)。
 * 文書クラスの行が食い違うときは、書かずに知らせる。
 */
function canWriteTex(path: string, next: string): boolean {
  if (!existsSync(path)) return true;
  return firstLine(readFileSync(path, 'utf8')) === firstLine(next);
}

const reportTexClash = (label: string, path: string): void =>
  reportProblem(`${label}: ${path} は別の向けに書かれた .tex です (--out を分けてください)`);

/**
 * 手元の LaTeX に渡す `.tex` だけを書き出す。図は描かない。
 * フェンスでは断る日本語の値がここでは通るので、**検証からやり直す**
 * (描いたものを後から書き換えるのではなく、別の的に向けて組み直す)。
 */
function emitTex(job: Job): number {
  const { tex, netlist, errors: raw, notices, debug } = compileCircuit(job.source, { target: 'latex' });
  // 行番号は Markdown の行で返す。プレビューの帯とも、図に書き出した番号とも揃う。
  const errors = shiftErrors(raw, job.line);

  if (tex === null) {
    reportProblem(`${job.label}: 図にできませんでした`);
    reportErrors(errors);
    return errors.length;
  }

  const texPath = join(job.directory, `${job.stem}.tex`);
  const document = `${standaloneTex(tex, 'latex')}\n`;
  if (!canWriteTex(texPath, document)) {
    reportTexClash(job.label, texPath);
    return errors.length + 1;
  }

  writeFileSync(texPath, document);
  console.log(`${job.label} → ${texPath} (xelatex で組んでください)`);
  reportNetlist(netlist);
  reportErrors(errors);
  reportNotices(shiftErrors(notices, job.line), debug);
  return errors.length;
}

/**
 * 1 枚**調べるだけ**。何も書き出さず、読めなかった行とネットリストを出す。
 *
 * 図を描かないので WASM の TeX を回さない (1 枚 1 秒近くかかる)。
 * 書きながら回すときと、CI で文法だけを見るときのための道。
 * 見るものは描くときと同じ (compileCircuit を同じ的で呼ぶ) ので、ここで通った図は
 * プレビューでも同じことを言われない。**ERC だけがここに多い** — 図を描くたびに
 * 出すものではないので (記号を 1 つ見せる図は端が開いていて当たり前)、
 * KiCad と同じく**確かめたいときに走らせるもの**にしてある。
 */
function checkJob(job: Job): number {
  const { tex, netlist, errors: raw, notices, erc } = compileCircuit(job.source, { erc: true });
  const errors = shiftErrors(raw, job.line);

  if (tex === null) {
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

/** 1 枚描く。図にできなかった数を返す。 */
/**
 * 自前で描ける図を TeX を使わずに描くか (52 の docs/185)。**既定で描く** — 教科書・例・文法の図で、TeX の図と
 * 字の置き場・外枠・絵が合うと確かめてある。描けない物が 1 つでもある図は TeX で描く。
 * 環境変数 `CIRCUIT_FENCE_DRAW=tex` で、どの図も TeX で描く (見比べるとき・不具合を切り分けるとき)。
 * **書き手には選ばせない** (`style:` に口は無い) — 同じフェンスが環境で別の図になると、図の試験が揺れる。
 */
const DRAW_SVG = process.env['CIRCUIT_FENCE_DRAW'] !== 'tex';

async function runJob(job: Job, withFonts: boolean, compiled: CompileResult, store: FigureStore | null): Promise<number> {
  const { tex, lineMap, netlist, theme, width, notes, errors: raw, notices, debug } = compiled;
  const errors = shiftErrors(raw, job.line);

  if (tex === null) {
    reportProblem(`${job.label}: 図にできませんでした`);
    reportErrors(errors);
    return errors.length;
  }

  const texPath = join(job.directory, `${job.stem}.tex`);
  // 書き出す .tex は LaTeX にそのまま渡せる形にする (文書クラスを足す)。
  const document = `${standaloneTex(tex, 'fence')}\n`;
  if (!canWriteTex(texPath, document)) {
    reportTexClash(job.label, texPath);
    return errors.length + 1;
  }
  writeFileSync(texPath, document);

  // 描画は 1 枚ずつ。node-tikzjax は同時に 2 枚描くと状態が壊れる。
  // 控えにあれば TeX を回さない (同じ TeX なら同じ SVG。52 の docs/163)。描けた図だけを控える。
  // 自前で描けた図 (52 の docs/185) は TeX を回さない。字はもう入っているので差し込まない。
  const drawn = compiled.drawn ?? null;
  const hash = hashOf(tex);
  const kept = drawn === null ? store?.get(hash) : undefined;
  const outcome = drawn !== null
    ? { ok: true as const, svg: drawn }
    : kept === undefined ? await renderTex(tex) : { ok: true as const, svg: kept };
  if (drawn === null && kept === undefined && outcome.ok) store?.put(hash, outcome.svg);
  if (!outcome.ok) {
    const failures = shiftErrors(
      attachSourceText(
        outcome.kind === 'tex-log'
          ? texErrors(outcome.log, lineMap, outcome.preambleLines)
          : [{ message: outcome.message, line: null }],
        job.source,
      ),
      job.line,
    );
    reportProblem(`${job.label} → ${texPath} (SVG は書けませんでした)`);
    reportErrors([...errors, ...failures]);
    return errors.length + Math.max(failures.length, 1);
  }

  const svgPath = join(job.directory, `${job.stem}.svg`);
  // プレビューと同じ注釈・色・大きさを当ててから書き出す (仕上げの順番は
  // core/render/finish.ts が持っている)。auto のときの線は currentColor の
  // ままで、単体で開けば地の文字色 (黒) になる。
  const finished = finishSvg(outcome.svg, { notes: drawn === null ? notes : [], theme, width });
  // フォントを埋め込むと、プレビューの外で開いても Ω や µ が化けない (core/render/fonts.ts)。
  const svg = withFonts ? embedFonts(finished, loadTexFonts(texFontFamilies(finished), texFontDir())) : finished;
  writeFileSync(svgPath, `${svg}\n`);
  console.log(`${job.label} → ${svgPath}`);
  reportNetlist(netlist);
  reportErrors(errors);
  reportNotices(shiftErrors(notices, job.line), debug);
  return errors.length;
}

async function main(argv: readonly string[]): Promise<number> {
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
  const cacheDir = cacheDirOf(parsed.value, process.env);
  const store = cacheDir === null || command === 'check' ? null : createDiskStore(cacheDir, texCacheKey(VERSION));
  const texOnly = emitsTex(parsed.value);
  const withFonts = embedsFonts(parsed.value);
  let failed = 0;

  try {
    if (outDir) mkdirSync(outDir, { recursive: true });

    // 同じ名前で 2 回書くと、先に書いたほうが黙って消える
    // (`foo.md` と `foo.yaml` を一緒に渡したときなど)。
    const written = new Map<string, string>();

    for (const target of targets.flatMap(collectFiles)) {
      const table = cards.tableFor(target);
      /** 手元のカードを有効にして組む。`--strict-cards` なら、手元のカードの型番を使った図を誤りに数える。 */
      const strictOf = (job: Job, used: readonly string[]): number => {
        if (!cards.strict || used.length === 0) return 0;
        reportProblem(strictCardsMessage(job.label, used));
        return 1;
      };
      for (const job of jobsFor(target, outDir)) {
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
        if (texOnly) {
          const { value, used } = withCardsUsed(table, () => emitTex(job));
          failed += value + strictOf(job, used);
        } else {
          // TeX の描画は非同期なので、組むところ (compileCircuit) にだけカードを渡す。
          const { value, used } = withCardsUsed(table, () => compileCircuit(job.source, { draw: DRAW_SVG }));
          failed += strictOf(job, used) + await runJob(job, withFonts, value, store);
        }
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

// CommonJS で束ねるのでトップレベル await は使えない。
// 待ってから終了コードを立てる (プロセスはこの Promise が片付くまで生きている)。
void main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
