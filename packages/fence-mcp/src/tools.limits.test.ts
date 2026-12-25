import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { capped, clipText } from './core/check.ts';
import { checkLines } from './core/input.ts';
import { LIMITS } from './core/limits.ts';
import { collectLibrary } from './host/library.ts';
import { TOO_LARGE_RESULT, toolsOf } from './tools.ts';
import type { ToolResult } from './tools.ts';

/**
 * 結果の長さの上限。**同じ誤りを何万行も繰り返した入力は、入力の何倍もの結果になる** (公開版に壊した入力を
 * 流して見つけた: 40 万字の入力に 280 万字の結果)。切ったときは、切ったことと元の数を必ず言う。
 */
const library = collectLibrary(fileURLToPath(new URL('../../..', import.meta.url)));
const tools = toolsOf({
  library,
  drawers: {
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

/**
 * 公開版をメモリ不足で落とせた入力 (52 の docs/213)。どれも小さな要求から、大きすぎる結果か重すぎる計算を組ませる形で、
 * 入口 (1 行の長さ・枚数)、途中 (件数・1 件の字数)、出口 (結果全体の字数) のどこかで止める。
 */
describe('小さな要求で大きな結果を組ませない', () => {
  it('1 行が長すぎる文書は、何行めかを言って断る (markdown も source も)', async () => {
    const long = `${'```'}${' '.repeat(LIMITS.lineChars)}x`;
    const checked = await run('fence_check', { markdown: `# 題\n\n${long}\n` });
    expect(checked.isError).toBe(true);
    expect(said(checked)).toContain(`markdown の 3 行めが長すぎます (${long.length} 字。1 行は ${LIMITS.lineChars} 字まで)`);
    const source = await run('fence_check', { kind: 'circuit', source: `#${' '.repeat(LIMITS.lineChars)}x\n` });
    expect(said(source)).toContain('source の 1 行めが長すぎます');
    // 上限ちょうどの行は通す。
    expect(() => checkLines(`a\n${'x'.repeat(LIMITS.lineChars)}\nb`, 'markdown')).not.toThrow();
  });

  it('指摘は 1 件の字数も切る (入力の字をそのまま文に入れる指摘がある)', () => {
    const [entry] = capped([`読めません: ${'#'.repeat(LIMITS.entryChars * 3)}`]);
    expect(entry?.length).toBeLessThan(LIMITS.entryChars + 60);
    expect(entry).toContain('長いので切りました');
    expect(capped(['短い'])).toEqual(['短い']);
  });

  it('壊れた部品カードの誤りは、何万件あっても数件しか言わない (fence_parts も fence_check も)', async () => {
    // `]` を 6 万個並べたカード 1 枚が、6 万件・10 MB の知らせになっていた。
    const cards = { 'evil.part.yaml': ']'.repeat(60_000) };
    const parts = await run('fence_parts', { query: 'x', cards });
    const checked = await run('fence_check', { markdown: PERF_ONE, cards });
    for (const result of [parts, checked]) {
      expect(JSON.stringify(result).length).toBeLessThan(40_000);
      expect(JSON.stringify(result)).toContain('YAML の誤りは、ほかに');
    }
  });

  it('基板の枚数は上限まで描き、越えた分は描かずにそう言う', async () => {
    const source = ['board: 5x7cm', 'sheets:', ...Array.from({ length: 40 }, (_, index) => `  - name: s${index}`)].join('\n');
    const result = await run('fence_check', { kind: 'perfboard', source });
    expect(said(result)).toContain('基板が 40 枚あります。1 つの図に描けるのは 12 枚までです');
    expect((result.structuredContent as Report).ok).toBe(false);
  });

  it('結果の字の合計が上限を越えたら、送らずに短く断る (欄ごとの上限を置き忘れた所の、最後の守り)', async () => {
    // ピンの多いボードを 200 個置いた回路図は、1 枚でピンの表が 0.7 MB になる。図を並べれば、上限を越える。
    const board = ['```circuit', 'parts:', ...Array.from({ length: 200 }, (_, index) => `  U${index}: tang-nano-9k ${index * 20},5`), '```'].join('\n');
    const result = await run('fence_check', { markdown: Array.from({ length: 6 }, () => board).join('\n\n') });
    if (result.isError === true) expect(said(result)).toBe(TOO_LARGE_RESULT);
    expect(JSON.stringify(result).length).toBeLessThan(LIMITS.outputChars + 10_000);
  }, 60_000);

  it('大きすぎる SVG は PNG に焼かない', async () => {
    // 120x120 穴の基板は、SVG が 1 MB を越える。
    const result = await run('fence_render', { kind: 'perfboard', source: 'board: 120x120\nstyle:\n  width: 4000\n' });
    expect(said(result)).toContain('図が大きすぎて PNG に焼けません');
    expect(result.content.some((part) => part.type === 'image')).toBe(false);
  }, 60_000);
});

/** 部品 1 つのユニバーサル基板の図。 */
const PERF_ONE = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```'].join('\n');
