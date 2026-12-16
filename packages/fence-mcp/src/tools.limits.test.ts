import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { clipText } from './core/check.ts';
import { LIMITS } from './core/limits.ts';
import { collectLibrary } from './host/library.ts';
import { toolsOf } from './tools.ts';
import type { ToolResult } from './tools.ts';

/**
 * 結果の長さの上限。**同じ誤りを何万行も繰り返した入力は、入力の何倍もの結果になる** (公開版に壊した入力を
 * 流して見つけた: 40 万字の入力に 280 万字の結果)。切ったときは、切ったことと元の数を必ず言う。
 */
const library = collectLibrary(fileURLToPath(new URL('../../..', import.meta.url)));
const tools = toolsOf({
  library,
  drawers: {
    tex: () => Promise.resolve({ ok: true, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>' }),
    png: () => Promise.resolve({ data: Buffer.from('png'), width: 1, height: 1 }),
  },
});
const run = (name: string, args: Record<string, unknown>): Promise<ToolResult> => {
  const found = tools.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`${name} がありません`);
  return found.run(args);
};
const said = (result: ToolResult): string => result.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');

type Report = { readonly ok: boolean; readonly figures: readonly { readonly ok: boolean; readonly errors: readonly string[] }[] };

/** 読めない行を `count` 行並べた回路図。1 行ごとに 1 件の「読めなかった所」になる。 */
const broken = (count: number): string => 'parts:\n'.repeat(count);

describe('結果の長さの上限', () => {
  it('clipText: 短ければそのまま。長ければ行の切れ目で切って、元の長さを言う', () => {
    const note = (length: number): string => `(${length} 字ありました)`;
    expect(clipText('あいう\nえお', 100, note)).toBe('あいう\nえお');
    expect(clipText('あいう\nえお\nかきく', 7, note)).toBe('あいう\nえお\n(10 字ありました)');
    // 切れ目の無い 1 行は、字数で切る。
    expect(clipText('あいうえおかきく', 3, note)).toBe('あいう\n(8 字ありました)');
  });

  it('fence_check: 件数の多い指摘は先頭だけを返し、残りの数を言う。まとめは本当の数を言う', async () => {
    const result = await run('fence_check', { kind: 'circuit', source: broken(5000) });
    const report = result.structuredContent as Report;
    const [figure] = report.figures;

    expect(report.ok).toBe(false);
    expect(figure?.errors).toHaveLength(LIMITS.listEntries + 1);
    expect(figure?.errors.at(-1)).toContain(`ほか ${5000 - LIMITS.listEntries} 件は省きました`);
    expect(said(result)).toContain('読めなかった所が 5000 件あります');
    expect(said(result)).toContain('この図の結果は長いので、ここで切りました');
    expect(said(result)).toMatch(/^版: fence-mcp /m);
    expect(said(result).length).toBeLessThan(LIMITS.figureChars + 1000);
    expect(JSON.stringify(report).length).toBeLessThan(20_000);
  });

  it('fence_check: 件数が上限までなら、何も省かない', async () => {
    const result = await run('fence_check', { kind: 'circuit', source: broken(LIMITS.listEntries) });
    const [figure] = (result.structuredContent as Report).figures;

    expect(figure?.errors).toHaveLength(LIMITS.listEntries);
    expect(said(result)).not.toContain('省きました');
    expect(said(result)).not.toContain('切りました');
  });

  it('fence_check: 図の多い文書は、全体の文面も切る。まとめと版は必ず最後に付く', async () => {
    const fence = ['```circuit', broken(800).trimEnd(), '```'].join('\n');
    const result = await run('fence_check', { markdown: Array(20).fill(fence).join('\n\n') });
    const lines = said(result).split('\n');

    expect(said(result)).toContain('結果が長いので、ここで切りました');
    expect(said(result).length).toBeLessThan(LIMITS.resultChars + 1000);
    expect(lines.at(-2)).toContain('図 20 枚を確かめました。読めなかった所が 16000 件あります');
    expect(lines.at(-1)).toMatch(/^版: /);
    expect((result.structuredContent as Report).figures).toHaveLength(20);
  });

  it('fence_render: 読めなかった所の多い図も、文面は 1 枚ぶんの上限まで', async () => {
    const result = await run('fence_render', { kind: 'circuit', source: broken(5000) });

    expect(said(result)).toContain('この図の結果は長いので、ここで切りました');
    expect(said(result).length).toBeLessThan(LIMITS.figureChars + 1000);
  });
});

/** 線が盤面を何度も横切る、読める基板図。崩れの件数は線の本数の 2 乗で増える。 */
const tangled = (count: number): string => {
  const holes = Array.from({ length: count }, (_, i) => `  - ${'abcdefghijklm'[i % 13]}${1 + (i % 39)} -- ${'nopqrstuvwxyz'[(i * 5) % 13]}${1 + ((i * 17) % 39)}`);
  return ['```perf', 'board:', '  size: 40x26', 'wires:', ...holes, '```'].join('\n');
};

describe('崩れの検査の上限', () => {
  type Layout = { readonly checked: number; readonly findings: readonly unknown[]; readonly total: number; readonly unseen: number };
  const layoutOf = (result: ToolResult): Layout => (result.structuredContent as { readonly layout: Layout }).layout;

  it('件数は上限まで。届いたら残りの図は見ずに、省いた数と見ていない枚数を言う', async () => {
    const result = await run('fence_check', { markdown: Array(10).fill(tangled(120)).join('\n\n'), layout: true });
    const layout = layoutOf(result);

    expect(layout.findings).toHaveLength(LIMITS.layoutFindings);
    expect(layout.total).toBeGreaterThan(LIMITS.layoutFindings);
    expect(layout.checked + layout.unseen).toBe(10);
    expect(layout.unseen).toBeGreaterThan(0);
    expect(said(result)).toContain(`残りの図 ${layout.unseen} 枚は見ていません`);
    expect(said(result)).toContain(`先頭の ${LIMITS.layoutFindings} 件だけ`);
  });

  it('上限に届かなければ、全部の図を見て、何も省かない', async () => {
    const result = await run('fence_check', { markdown: tangled(5), layout: true });
    const layout = layoutOf(result);

    expect(layout.unseen).toBe(0);
    expect(layout.findings).toHaveLength(layout.total);
    expect(said(result)).not.toContain('見ていません');
  });
});
