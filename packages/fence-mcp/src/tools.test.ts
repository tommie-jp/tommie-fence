import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LIMITS } from './core/limits.ts';
import { collectLibrary } from './host/library.ts';
import { readLocal } from './host/local.ts';
import { toolsOf } from './tools.ts';
import type { Host, Tool, ToolResult } from './tools.ts';

/** 道具の表を、SDK を通さずに直に呼ぶ。TeX と PNG は偽物 (本物は `e2e.test.ts` で通す)。 */
const root = fileURLToPath(new URL('../../..', import.meta.url));
const library = collectLibrary(root);

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" width="10" height="10"></svg>';
const drawn: string[] = [];
const host: Host = {
  library,
  drawers: {
    tex: (tex) => {
      drawn.push(tex);
      return Promise.resolve({ ok: true, svg: SVG });
    },
    png: (_svg, { scale }) => Promise.resolve({ data: Buffer.from('png'), width: 10 * scale, height: 10 * scale }),
  },
};

const tool = (tools: readonly Tool[], name: string): Tool => {
  const found = tools.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`${name} がありません`);
  return found;
};
const said = (result: ToolResult): string => result.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');

const PERF = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```'].join('\n');
/** 自前では描けず TeX に任せる回路図 (取り出していない刻み (pitch 1.1) のボード。52 の docs/185)。 */
const TEX_ONLY = ['```circuit', 'parts:', '  U1: xor 6,4', 'style:', '  wire-width: 1.6', '```'].join('\n');
const example = (kind: 'circuit' | 'perfboard', index = 0): string => library[kind].examples[index]?.text ?? '';

describe('道具の表', () => {
  const tools = toolsOf(host);

  it('道具は 6 つ。公開版 (手元の口が無い) には path が現れない', () => {
    expect(tools.map(({ name }) => name)).toEqual(['fence_guide', 'fence_examples', 'fence_check', 'fence_compare', 'fence_parts', 'fence_render']);
    expect(Object.keys(tool(tools, 'fence_check').inputSchema)).not.toContain('path');
    expect(Object.keys(tool(toolsOf({ ...host, local: readLocal }), 'fence_check').inputSchema)).toContain('path');
  });

  it('fence_check: 文面と、同じ中身の構造化した結果を返す', async () => {
    const result = await tool(tools, 'fence_check').run({ markdown: example('perfboard'), name: 'x' });
    expect(result.isError).toBeUndefined();
    expect(said(result)).toContain('ネットリスト:');
    expect(said(result)).toMatch(/^版: fence-mcp \d+\.\d+\.\d+ \/ .*perfboard-fence \d/m);
    const report = result.structuredContent as { ok: boolean; figures: { netlist: unknown[] }[] };
    expect(report.ok).toBe(true);
    expect(report.figures[0]?.netlist.length).toBeGreaterThan(0);
  });

  it('fence_check: 読めないフェンスは誤りではなく結果 (ok が false)', async () => {
    const result = await tool(tools, 'fence_check').run({ kind: 'perf', source: 'parts: [' });
    expect(result.isError).toBeUndefined();
    expect((result.structuredContent as { ok: boolean }).ok).toBe(false);
    expect(said(result)).toContain('読めなかった所が');
  });

  it('引数の誤りは isError で返す (例外にしない)', async () => {
    const check = tool(tools, 'fence_check');
    expect((await check.run({})).isError).toBe(true);
    expect((await check.run({ markdown: PERF, source: 'x' })).isError).toBe(true);
    expect((await check.run({ source: 'x' })).isError).toBe(true);
    expect((await check.run({ markdown: 3 })).isError).toBe(true);
    expect(said(await check.run({ kind: 'pcb', source: 'x' }))).toContain('引数を読めませんでした');
    // 公開版は path を引数に持たない。渡されても落として、渡し方を言う。
    expect(said(await check.run({ path: '/etc/passwd' }))).toContain('markdown');
    expect((await tool(tools, 'fence_guide').run({ kind: 'logic', doc: 'nope' })).isError).toBe(true);
  });

  it('fence_render: 自前で描ける回路図は TeX を回さない (52 の docs/185)', async () => {
    drawn.length = 0;
    const result = await tool(tools, 'fence_render').run({ markdown: example('circuit'), figure: 1 });
    expect(result.content.map(({ type }) => type)).toEqual(['text', 'image']);
    expect(drawn).toHaveLength(0);
  });

  it('fence_render: 文面の後に画像を返す。自前で描けない回路図は TeX を回す', async () => {
    drawn.length = 0;
    const result = await tool(tools, 'fence_render').run({ markdown: TEX_ONLY, figure: 1 });
    expect(result.content.map(({ type }) => type)).toEqual(['text', 'image']);
    expect(drawn).toHaveLength(1);
    expect(said(result)).toMatch(/図 1: PNG 20×20/);
    const report = result.structuredContent as { ok: boolean; total: number; figures: { rendered: boolean; link?: string }[] };
    expect(report.figures).toHaveLength(1);
    expect(report.figures[0]?.rendered).toBe(true);
    expect(report.figures[0]?.link).toMatch(/^https:\/\/tommie-jp\.github\.io\/tommie-fence\/#circuit\//);
  });

  it('fence_render: 図にできなかった理由は、文面と構造化した結果の両方に載る', async () => {
    const broken = toolsOf({ ...host, drawers: { ...host.drawers, png: () => Promise.reject(new Error('焼けない')) } });
    const result = await tool(broken, 'fence_render').run({ markdown: PERF });
    expect(result.isError).toBeUndefined();
    expect(result.content.map(({ type }) => type)).toEqual(['text']);
    expect(said(result)).toContain('PNG に焼けませんでした: 焼けない');
    const report = result.structuredContent as { ok: boolean; figures: { rendered: boolean; problems: string[] }[] };
    expect(report.ok).toBe(false);
    expect(report.figures[0]).toMatchObject({ rendered: false, problems: ['PNG に焼けませんでした: 焼けない'] });
  });

  /** Gemini から描かせたゲルマラジオ。pitch 1.2 だと、L1 の値 `240 µH` のすぐ右に VC1 の名前が来る。 */
  const radio = (pitch: string): string => [
    'title: ゲルマニウムラジオ (1N60 検波)',
    'style:',
    `  pitch: ${pitch}`,
    'parts:',
    '  ANT: antenna 2,2',
    '  L1: inductor 2,2 2,5 240uH',
    '  VC1: capacitor-var 4,2 4,5 20p-270p',
    '  D1: diode 4,2 7,2 1N60',
    '  R1: resistor 8,2 8,5 100k',
    '  EP1: earphone 10,2 10,5',
    '  GND1: ground 2,5',
    'wires:',
    '  - 2,2 -- 4,2',
    '  - 2,5 -- 4,5 -- 8,5 -- 10,5',
    '  - 7,2 -- 8,2 -- 10,2',
  ].join('\n');
  type Labelled = { ok: boolean; figures: { ok: boolean; notices: string[]; labels: string[] }[] };

  it('fence_check と fence_render: 回路図の値と隣の名前がつながって読めるとき、layout を頼まなくても言う', async () => {
    for (const name of ['fence_check', 'fence_render']) {
      const result = await tool(tools, name).run({ kind: 'circuit', source: radio('1.2') });
      const report = result.structuredContent as Labelled;
      // 読めなかった所ではないので、ok は変えない。
      expect(report.ok).toBe(true);
      expect(report.figures[0]?.labels).toEqual([expect.stringMatching(/^L1 の値 と VC1 の名前 \(間 0(\.\d)?px\)$/)]);
      expect(said(result)).toMatch(/字が重なるか、つながって読める所が 1 か所あります \(図では 1 つの語に見えます\): L1 の値 と VC1 の名前 \(間 0(\.\d)?px\)/);
      expect(said(result)).toContain('部品の間を空けます (番地を離すか、style: の pitch を大きくします)');
    }
  });

  it('fence_check: 間の空いた図には言わない。ほかの種類の図の labels は空', async () => {
    const wide = await tool(tools, 'fence_check').run({ kind: 'circuit', source: radio('2') });
    expect((wide.structuredContent as Labelled).figures[0]?.labels).toEqual([]);
    expect(said(wide)).not.toContain('つながって読める');
    const perf = await tool(tools, 'fence_check').run({ markdown: PERF });
    expect((perf.structuredContent as Labelled).figures[0]?.labels).toEqual([]);
  });

  it('fence_check: 重なった字は「重なり」で言い、layout を頼むと崩れの検査にも caption と caption-gap が出る', async () => {
    // 縦の部品を 0.4 番地だけ離して並べると、左の部品の値に右の部品の名前が乗る。
    const close = ['parts:', '  R1: resistor 1,1 1,3 10k', '  R2: resistor 1.4,1 1.4,3 22k'].join('\n');
    const result = await tool(tools, 'fence_check').run({ kind: 'circuit', source: close, layout: true });
    const report = result.structuredContent as Labelled & { layout: { findings: { kind: string; a: string; b: string }[] } };
    expect(report.ok).toBe(true);
    expect(report.figures[0]?.labels).toEqual([
      expect.stringMatching(/^R1 の値 と R2 の名前 \(重なり [\d.]+px\)$/), expect.stringMatching(/^R1 の値 と R2 の値 \(重なり [\d.]+px\)$/),
    ]);
    expect(report.layout.findings.filter(({ kind, b }) => kind === 'caption' && /^(caption|value):/.test(b)).map(({ a, b }) => `${a} × ${b}`))
      .toEqual(['value:R1 × caption:R2', 'value:R1 × value:R2']);
    const joined = await tool(tools, 'fence_check').run({ kind: 'circuit', source: radio('1.2'), layout: true });
    expect((joined.structuredContent as typeof report).layout.findings.map(({ kind, a, b }) => `${kind} ${a} × ${b}`))
      .toContain('caption-gap value:L1 × caption:VC1');
  });

  it('fence_render: svg は文字で返し、画像は返さない', async () => {
    const result = await tool(tools, 'fence_render').run({ markdown: PERF, format: 'svg' });
    expect(result.content.map(({ type }) => type)).toEqual(['text', 'text']);
    expect(said(result)).toContain('<svg');
    // 画像を返していない回には、画像が見えない相手のための手を言わない。
    expect(said(result)).not.toContain('画像が利用者に見えない');
  });

  it('fence_render: 画像を返したら、画像が見えない相手のための手を文面に 1 行言う (Gemini で画像が利用者に届かなかった)', async () => {
    const result = await tool(tools, 'fence_render').run({ markdown: PERF });
    expect(result.content.map(({ type }) => type)).toEqual(['text', 'image']);
    const text = said(result).split('\n');
    const told = text.filter((line) => line.includes('画像が利用者に見えないクライアントもある'));
    expect(told).toEqual(['画像が利用者に見えないクライアントもあるので、見えていないときは playground のリンクを返事に載せるか、format: svg で呼び直します。']);
    // まとめの行と版の行の間。構造化した結果の notes には載せない (会話の中の画面にも出るため)。
    expect(text.at(-1)).toMatch(/^版: /);
    expect(text.at(-2)).toBe(told[0]);
    expect((result.structuredContent as { notes: string[] }).notes).toEqual([]);
  });

  it('fence_render: リンクを作れない図 (長すぎる) では、svg で呼び直す手だけを言う', async () => {
    const long = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', `# ${'x'.repeat(LIMITS.linkChars)}`, '```'].join('\n');
    const result = await tool(tools, 'fence_render').run({ markdown: long });
    expect((result.structuredContent as { figures: { link?: string }[] }).figures[0]?.link).toBeUndefined();
    expect(said(result)).toContain('画像が利用者に見えないクライアントもあるので、見えていないときは format: svg で呼び直します。');
  });

  it('fence_render: 1 枚も描けなかった回には言わない', async () => {
    const broken = toolsOf({ ...host, drawers: { ...host.drawers, png: () => Promise.reject(new Error('焼けない')) } });
    expect(said(await tool(broken, 'fence_render').run({ markdown: PERF }))).not.toContain('画像が利用者に見えない');
  });

  it('fence_render: standalone の svg は、circuit に下地を敷いて線の色を決め、フォントを埋める', async () => {
    const inked = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" width="10" height="10"><path stroke="currentColor"/></svg>';
    const fonts: string[] = [];
    const standalone = toolsOf({
      ...host,
      drawers: {
        ...host.drawers,
        tex: () => Promise.resolve({ ok: true, svg: inked }),
        fonts: (svg) => {
          fonts.push(svg);
          return `${svg}<!--fonts-->`;
        },
      },
    });
    const render = tool(standalone, 'fence_render');
    const plain = said(await render.run({ markdown: TEX_ONLY, figure: 1, format: 'svg' }));
    expect(plain).toContain('currentColor');
    expect(fonts).toEqual([]);

    const alone = said(await render.run({ markdown: TEX_ONLY, figure: 1, format: 'svg', standalone: true }));
    expect(alone).not.toContain('currentColor');
    expect(alone).toMatch(/<svg[^>]*><rect x="0" y="0" width="10" height="10" fill="#[0-9a-f]+"\/>/i);
    expect(alone).toContain('<!--fonts-->');
    expect(fonts).toHaveLength(1);

    // circuit でない図は、もとから単体で見られる。フォントも埋めない。
    const perf = await render.run({ markdown: PERF, format: 'svg', standalone: true });
    expect(said(perf)).toBe(said(await render.run({ markdown: PERF, format: 'svg' })));
    expect(fonts).toHaveLength(1);
  });

  it('fence_render: 図の多い文書は先頭の 4 枚だけ描き、残りの描き方を言う', async () => {
    const many = Array.from({ length: 6 }, () => PERF).join('\n\n');
    const result = await tool(tools, 'fence_render').run({ markdown: many, scale: 1 });
    expect(result.content.filter(({ type }) => type === 'image')).toHaveLength(4);
    expect(said(result)).toContain('この文書の図は 6 枚です');
    expect((await tool(tools, 'fence_render').run({ markdown: many, figure: 7 })).isError).toBe(true);
  });

  it('手元版: path でファイルを読み、隣のデータも読む', async () => {
    const local = toolsOf({ ...host, local: readLocal });
    const name = library.vna.examples[0]?.name ?? '';
    const path = `${root}/packages/vna-fence/examples/${name}.md`;
    const result = await tool(local, 'fence_check').run({ path });
    expect(result.isError).toBeUndefined();
    expect((result.structuredContent as { ok: boolean }).ok).toBe(true);
    expect((await tool(local, 'fence_check').run({ path, markdown: PERF })).isError).toBe(true);
    expect((await tool(local, 'fence_check').run({ path: `${root}/package.json` })).isError).toBe(true);
  });
});

describe('思わぬ失敗', () => {
  const broken: Host = Object.defineProperty({ ...host }, 'library', { get: () => { throw new Error('/srv/secret/path'); } });

  it('手元版は文面を見せ、公開版 (onFailure を渡す) は文面を相手に返さない', async () => {
    const shown = await tool(toolsOf(broken), 'fence_guide').run({ kind: 'vna' });
    expect(said(shown)).toContain('/srv/secret/path');

    const failures: unknown[] = [];
    const hidden = toolsOf(Object.defineProperty({ ...host, onFailure: (error: unknown) => failures.push(error) }, 'library', {
      get: () => { throw new Error('/srv/secret/path'); },
    }));
    const result = await tool(hidden, 'fence_guide').run({ kind: 'vna' });
    expect(result.isError).toBe(true);
    expect(said(result)).toBe('道具の中で失敗しました');
    expect(failures).toHaveLength(1);
  });
});
