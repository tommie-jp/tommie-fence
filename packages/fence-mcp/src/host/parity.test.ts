import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { runDocument } from '../core/check.ts';
import { KINDS, packageOf } from '../core/kinds.ts';
import { readLocal } from './local.ts';

/**
 * **例の全部で、CLI の `check` と同じことを言うか** (計画の段階 1 の出口)。
 *
 * `cores.ts` と `circuit.ts` は CLI の言い方の写しを持っている。CLI の文面を変えた日に
 * 写しだけ古いまま残らないよう、各フェンスの `examples/` を両方に通して 1 字ずつ突き合わせる。
 *
 * CLI は**ソースから**回す (dist は CI ではこの試験の後に作られ、手元では古いことがある)。
 * 型を落として回すので Node 22.7 以上が要る。古い Node では飛ばす。
 */
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
const CAN_RUN_SOURCE = major > 22 || (major === 22 && minor >= 7);

/** CLI の `collectFiles` と同じ並び (1 段だけ・名前の順)。 */
const filesOf = (directory: string): string[] =>
  readdirSync(directory)
    .map((name) => join(directory, name))
    .filter((path) => statSync(path).isFile() && ['.md', '.markdown', '.yaml', '.yml'].includes(extname(path)))
    .sort();

const lines = (text: string): string => text.replace(/\n$/, '');

describe.skipIf(!CAN_RUN_SOURCE)('例の全部で CLI の check と同じことを言う', () => {
  let total = 0;

  /** 通る例と、わざと読めなく書いた例 (`examples/errors/`。読めなかった所の言い方を突き合わせる)。 */
  const cases = KINDS.flatMap((kind) => [[kind, 'examples'], [kind, 'examples/errors']] as const);

  test.each(cases)('%s の %s', (kind, place) => {
    const directory = join(ROOT, 'packages', packageOf(kind), place);
    const cli = spawnSync(process.execPath, [
      '--experimental-transform-types', '--disable-warning=ExperimentalWarning',
      join(ROOT, 'packages', packageOf(kind), 'src/cli/main.ts'), 'check', directory,
    ], { cwd: ROOT, encoding: 'utf8' });

    const files = filesOf(directory);
    if (place === 'examples') total += files.length;
    const figures = files.flatMap((file) => {
      const { doc, context } = readLocal(file, kind);
      // CLI は自分のフェンスだけを読む。こちらは 9 つ全部を読むので、同じ種類だけを比べる。
      return runDocument(doc, context).figures.filter((figure) => figure.kind === kind);
    });

    expect(figures.length).toBeGreaterThan(0);
    expect(figures.flatMap(({ ran }) => ran.stdout).join('\n')).toBe(lines(cli.stdout));
    expect(figures.flatMap(({ ran }) => ran.stderr).join('\n')).toBe(lines(cli.stderr));
    expect(figures.some(({ ran }) => ran.failed > 0) ? 1 : 0).toBe(cli.status);
  });

  test('examples/ の Markdown は 116 本ある — 図のある例 107 本と README 9 本 (減っていたら、突き合わせる置き場を見失っている)', () => {
    expect(total).toBeGreaterThanOrEqual(116);
  });
});
