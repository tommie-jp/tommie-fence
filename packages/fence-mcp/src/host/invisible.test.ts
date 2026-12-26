import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { runDocument } from '../core/check.ts';
import { KINDS, packageOf } from '../core/kinds.ts';
import { readLocal } from './local.ts';

/**
 * **見えない字を、どのフェンスも黙って通さないか** (52 の docs/181)。
 *
 * 改行しない空白 (U+00A0) やソフトハイフン (U+00AD) は、Web やデータシートから貼ると紛れ込む。どの環境でも
 * 見えないので、書き手は図を見ても気づけない。回路図は字の関門で断り、ほかの 8 つは図を描いたうえでお知らせを出す
 * (fence-kit の `invisibleNotes`)。フェンスを足したときにつなぎ忘れないよう、9 つをここでまとめて見張る。
 */
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'fence-invisible-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/** その種類の例のうち、フェンスに `title:` のある最初の 1 本。題を差し替えて返す。`value` は YAML の値の字面。 */
function exampleWithTitle(kind: (typeof KINDS)[number], value: string): string {
  const directory = join(ROOT, 'packages', packageOf(kind), 'examples');
  for (const name of readdirSync(directory).filter((one) => one.endsWith('.md')).sort()) {
    const text = readFileSync(join(directory, name), 'utf8');
    if (!/^title:/mu.test(text)) continue;
    const path = join(scratch, `${kind}-${name}`);
    writeFileSync(path, text.replace(/^title:.*$/gmu, () => `title: ${value}`));
    return path;
  }
  throw new Error(`${kind} の例に title: がありません`);
}

const saidOf = (kind: (typeof KINDS)[number], value: string): string => {
  const { doc, context } = readLocal(exampleWithTitle(kind, value), kind);
  const figures = runDocument(doc, context).figures.filter((figure) => figure.kind === kind);
  expect(figures.length).toBeGreaterThan(0);
  return figures.flatMap(({ ran }) => [...ran.stdout, ...ran.stderr]).join('\n');
};

describe('見えない字', () => {
  test.each(KINDS)('%s は題の改行しない空白とソフトハイフンを名前で言う', (kind) => {
    const said = saidOf(kind, '"電源 a\u00a0b a\u00adb"');

    expect(said).toContain('(改行しない空白)');
    expect(said).toContain('(ソフトハイフン)');
  });

  test.each(KINDS.filter((kind) => kind !== 'circuit'))('%s は見える字 (欧文・ハングル・絵文字) には何も言わない', (kind) => {
    // 字形があるかどうかは見る側のフォントが決める。SVG を直に組むフェンスは断らず、お知らせも出さない。
    expect(saidOf(kind, '"Łódź 한 😀 👨\u200d👩\u200d👧 電源　基板"')).not.toContain('見えない字');
  });
});

/** 値の途中の `#` も、書き手には見えない切れ方をする (fence-kit の `swallowedNotes`)。同じく 9 つを見張る。 */
describe('YAML のコメントになった字', () => {
  test.each(KINDS)('%s は題が # で切れたことを言う', (kind) => {
    expect(saidOf(kind, '図01 LED #1 を光らせる')).toContain('#1 から後ろは YAML のコメントになり');
  });

  test.each(KINDS)('%s は引用符で囲んだ # と、空白を置いたコメントには何も言わない', (kind) => {
    expect(saidOf(kind, '"図01 LED #1"  # 説明')).not.toContain('YAML のコメント');
    expect(saidOf(kind, '図01 LED  # 説明')).not.toContain('YAML のコメント');
  });
});
