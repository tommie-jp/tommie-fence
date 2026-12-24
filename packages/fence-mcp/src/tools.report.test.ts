import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collectLibrary } from './host/library.ts';
import { toolsOf } from './tools.ts';
import type { Host, ToolResult } from './tools.ts';

/**
 * 構造化した結果だけを見せる相手 (文面を落とす相手) に、要ることが届くか。
 * 文面にだけ言っていたこと (SVG・図が無い理由・描かなかった図・部品カードの誤り) は、相手に届かなかった。
 * TeX と PNG は偽物 (本物は `e2e.test.ts` で通す)。
 */
const library = collectLibrary(fileURLToPath(new URL('../../..', import.meta.url)));
const host: Host = {
  library,
  drawers: {
    png: (_svg, { scale }) => Promise.resolve({ data: Buffer.from('png'), width: 10 * scale, height: 10 * scale, scale }),
  },
};
const tools = toolsOf(host);
const runWith = (table: typeof tools, name: string, args: Record<string, unknown>): Promise<ToolResult> => {
  const found = table.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`${name} がありません`);
  return found.run(args);
};
const run = (name: string, args: Record<string, unknown>): Promise<ToolResult> => runWith(tools, name, args);
const said = (result: ToolResult): string => result.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');

type Rendered = {
  readonly ok: boolean;
  readonly notes: readonly string[];
  readonly figures: readonly { readonly ok: boolean; readonly rendered: boolean; readonly scale?: number; readonly svg?: string }[];
};
type Checked = { readonly ok: boolean; readonly notes: readonly string[]; readonly layout?: { readonly notes: readonly string[] } };
type Parts = { readonly total: number; readonly notes: readonly string[]; readonly parts: readonly { readonly source: string | null; readonly local: boolean }[] };

const PERF = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```'].join('\n');
/** 読めない行が 1 つある logic (描ける所は描かれる)。 */
const HALF = 'time: 1ms/div\nlanes:\n  CLK: clock 1kHz\n';
const CARD = [
  'models: [XYZ123]',
  'package: dip8',
  'role: 試験の IC',
  'pins: [IN, OUT, NC1, GND, NC2, NC3, NC4, VCC]',
  'source: 試験のための作り物',
].join('\n');
const graph = library.graph.examples.find(({ text }) => /^data: /m.test(text));

describe('fence_render の構造化した結果', () => {
  it('svg は、文面の後ろの文字と同じ物を figures[].svg にも入れる', async () => {
    const result = await run('fence_render', { markdown: PERF, format: 'svg' });
    expect(result.content.map(({ type }) => type)).toEqual(['text', 'text']);
    const report = result.structuredContent as Rendered;
    expect(report.figures[0]?.svg).toContain('<svg');
    expect(result.content[1]).toEqual({ type: 'text', text: report.figures[0]?.svg });
    // PNG のときは入れない (画像は content に載る)。
    const png = (await run('fence_render', { markdown: PERF })).structuredContent as Rendered;
    expect(png.figures[0]?.svg).toBeUndefined();
  });

  it('完成した図では、そのまま貼れるフェンスの全文を、結果の一番最後に置く', async () => {
    const LED = ['```bread', 'title: LED', 'board: half', 'parts:', '  V1:', '    type: device', '    at: top', '    label: 電源 5V', '    pins: ["+", "-"]',
      '  R1: resistor b5 b10 330', '  D1: led d10(A) d12(K) red', 'wires:', '  - V1.+ -- +t2 red', '  - V1.- -- -t3 black', '  - +t5 -- a5 red', '  - a12 -- -t12 black', '```'].join('\n');
    const report = (await run('fence_render', { markdown: LED })).structuredContent as Rendered & { readonly answer?: string };
    expect(report.notes.join('\n')).toContain('この図で完成です');
    expect(Object.keys(report).at(-1)).toBe('answer');
    expect(report.answer).toContain(LED);
    // まだ直す所のある図には付けない (直す前の物を貼られる)。
    const broken = (await run('fence_render', { markdown: LED.replace('+t5 -- a5', '+t5 -- a6') })).structuredContent as { readonly answer?: string };
    expect(broken.answer).toBeUndefined();
  });

  it('図が 1 つも無いときは、理由を notes に言う (fence_check も同じ)', async () => {
    for (const name of ['fence_render', 'fence_check']) {
      const result = await run(name, { markdown: '# 図の無い文書\n\n文だけ。\n' });
      const report = result.structuredContent as Checked;
      expect(report.ok).toBe(false);
      expect(report.notes.length).toBeGreaterThan(0);
      // 文面に言う理由と同じ文が、notes にある。
      for (const note of report.notes) expect(said(result)).toContain(note);
    }
  });

  it('描かずに残した図があることを notes に言う', async () => {
    const many = Array.from({ length: 6 }, () => PERF).join('\n\n');
    const report = (await run('fence_render', { markdown: many, scale: 1 })).structuredContent as Rendered;
    expect(report.figures).toHaveLength(4);
    expect(report.notes).toContainEqual(expect.stringContaining('この文書の図は 6 枚です。ほかの図は figure に番号 (1〜6) を書いて描きます'));
    // 全部描いたときは言わない。
    expect(((await run('fence_render', { markdown: PERF })).structuredContent as Rendered).notes).toEqual([]);
  });

  it('読めなかった所を除いて描いた図は、欠けた図だと文面と notes に言う', async () => {
    const result = await run('fence_render', { kind: 'logic', source: HALF });
    const report = result.structuredContent as Rendered;
    expect(report.ok).toBe(false);
    expect(report.figures[0]).toMatchObject({ ok: false, rendered: true });
    expect(report.notes).toContainEqual(expect.stringMatching(/^図 1: 読めなかった所 \(\d+ 件\) を除いて描いています/));
    expect(said(result)).toContain('を除いて描いています。線や部品の欠けた図なので');
  });

  it('上限に収めるために倍率を下げたら、焼いた倍率と理由を言う', async () => {
    const capped = toolsOf({
      ...host,
      drawers: { ...host.drawers, png: () => Promise.resolve({ data: Buffer.from('png'), width: 2576, height: 1000, scale: 2.345 }) },
    });
    const result = await runWith(capped, 'fence_render', { markdown: PERF, scale: 4 });
    const report = result.structuredContent as Rendered;
    expect(report.figures[0]?.scale).toBe(2.35);
    expect(report.notes).toContainEqual(expect.stringMatching(/^図 1: 倍率 4 では上限 .* を越えるので、2\.35 倍で焼きました$/));
    expect(said(result)).toMatch(/図 1: PNG 2576×1000 \(倍率 4 では上限/);
    // 頼んだ倍率で焼けたら、何も足さない。
    const plain = await run('fence_render', { markdown: PERF, scale: 2 });
    expect((plain.structuredContent as Rendered).figures[0]?.scale).toBe(2);
    expect((plain.structuredContent as Rendered).notes).toEqual([]);
    expect(said(plain)).toMatch(/図 1: PNG 20×20$/m);
  });

  it('小数 3 桁の倍率で、下げずに焼けたら「下げた」と言わない', async () => {
    // 丸めた倍率 (1.33) を、丸める前の頼まれた倍率 (1.333) と比べると、下げていないのに「下げた」になる。
    const asked = toolsOf({
      ...host,
      drawers: { ...host.drawers, png: (_svg, options) => Promise.resolve({ data: Buffer.from('png'), width: 20, height: 20, scale: options.scale }) },
    });
    const result = await runWith(asked, 'fence_render', { markdown: PERF, scale: 1.333 });
    const report = result.structuredContent as Rendered;
    expect(report.notes).toEqual([]);
    expect(report.figures[0]?.scale).toBe(1.333);
    expect(said(result)).toMatch(/図 1: PNG 20×20$/m);
  });
});

describe('data: のファイルを受け取っていないとき', () => {
  it('files に渡すと言う (CLI や VS Code の話をしない)。渡されていれば言わない', async () => {
    expect(graph).toBeDefined();
    const markdown = graph?.text ?? '';
    const name = /^data: (.+)$/m.exec(markdown)?.[1]?.trim() ?? '';

    const missing = await run('fence_check', { markdown });
    const note = `data: の ${name} を受け取っていません。files に「名前 → 中身」で渡すと読みます`;
    expect((missing.structuredContent as Checked).notes).toContainEqual(expect.stringContaining(note));
    expect(said(missing)).toContain(note);
    expect(said(missing)).not.toContain('この宿主では');

    // 名前の違うファイルを渡したときは、受け取った名前も言う。
    const other = await run('fence_check', { markdown, files: { 'other.csv': 'x,y\n1,2\n' } });
    expect((other.structuredContent as Checked).notes).toContainEqual(expect.stringContaining('受け取った名前: other.csv'));

    const given = await run('fence_check', { markdown, files: { [name]: library.graph.files[name] ?? '' } });
    expect((given.structuredContent as Checked).notes.join('\n')).not.toContain('受け取っていません');
    expect(said(given)).not.toContain('受け取っていません');
  });

  it('fence_compare は files を受けないので、files の話をしない', async () => {
    const result = await run('fence_compare', { markdown: `${graph?.text ?? ''}\n\n${PERF}` });
    expect(said(result)).not.toContain('files に');
  });
});

describe('fence_check の layout', () => {
  it('まとめの行は、構造化した結果の layout.notes にも載る', async () => {
    const result = await run('fence_check', { markdown: PERF, layout: true });
    const layout = (result.structuredContent as Checked).layout;
    expect(layout).toBeDefined();
    expect(layout?.notes.length).toBeGreaterThan(0);
    for (const note of layout?.notes ?? []) expect(said(result)).toContain(note);
  });
});

describe('fence_parts の構造化した結果', () => {
  it('部品カードの誤りを notes に言う', async () => {
    const result = await run('fence_parts', { query: 'MYCHIP99', cards: { 'x.part.yaml': 'hello' } });
    const report = result.structuredContent as Parts;
    expect(report.total).toBe(0);
    expect(report.notes).toContainEqual(expect.stringMatching(/^x\.part\.yaml:\d+: 誤り: /));
    // 見つからなかったときの探し方も、文面と同じ文を載せる。
    expect(report.notes.length).toBeGreaterThan(1);
    for (const note of report.notes) expect(said(result)).toContain(note);
  });

  it('正しい部品カードは、source も返す', async () => {
    const report = (await run('fence_parts', { query: 'XYZ123', cards: { 'xyz.part.yaml': CARD } })).structuredContent as Parts;
    expect(report.parts[0]).toMatchObject({ local: true, source: '試験のための作り物' });
  });

  it('query を省いた一覧は、more の読み方を notes に言う', async () => {
    const report = (await run('fence_parts', {})).structuredContent as Parts;
    expect(report.notes).toContainEqual(expect.stringContaining('more'));
  });
});
