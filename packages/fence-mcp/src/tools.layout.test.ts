import { describe, expect, it } from 'vitest';
import { collectLibrary } from './host/library.ts';
import { fileURLToPath } from 'node:url';
import { toolsOf } from './tools.ts';
import type { ToolResult } from './tools.ts';

/** 図の崩れの言い方。頼まれなければ件数だけ、`layout: true` なら場所と直し方。 */
const tools = toolsOf({
  library: collectLibrary(fileURLToPath(new URL('../../..', import.meta.url))),
  drawers: { png: () => Promise.resolve({ data: Buffer.from('png'), width: 10, height: 10 }) },
});
const run = (name: string, args: Record<string, unknown>): Promise<ToolResult> => {
  const found = tools.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`${name} がありません`);
  return Promise.resolve(found.run(args));
};
const said = (result: ToolResult): string => result.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');
type Report = {
  readonly ok: boolean;
  readonly notes: readonly string[];
  readonly layout?: { readonly findings: readonly { readonly kind: string; readonly said: string }[]; readonly notes: readonly string[] };
};
const report = (result: ToolResult): Report => result.structuredContent as Report;

/** 線が C1 の上を通る回路図。 */
const across = [
  'parts:', '  IN: port 1,2', '  R1: resistor 1,2 3,2 1k', '  C1: capacitor 5,1 5,3 1u', '  G1: ground 5,3',
  '  V1: port 5,1', '  OUT: port 7,2', 'wires:', '  - 3,2 -- 7,2',
].join('\n');
const clean = ['parts:', '  IN: port 1,1', '  R1: resistor 1,1 3,1 10k', '  C1: capacitor 3,1 3,3 100n', '  G1: ground 3,3', '  OUT: port 5,1', 'wires:', '  - 3,1 -- 5,1'].join('\n');
/** ワイパーから出た線が、ポテンショメータの値の字を通る (3 石ラジオの図で起きた)。 */
const wiper = [
  'parts:', '  IN: port 1,1', '  VR1: potentiometer 2,1 2,3 10k', '  G1: ground 2,3', '  C1: capacitor 3,3 4.5,3 1u', '  OUT: port 5,3',
  'wires:', '  - 1,1 -- 2,1', '  - VR1.w -| 3,3', '  - 4.5,3 -- 5,3', 'style:', '  pitch: 1.6',
].join('\n');
const COUNT = /図の崩れ .* が \d+ 件あります。fence_check に layout: true を付けると/;

describe('崩れの件数 (layout を頼まれないとき)', () => {
  it.each(['fence_check', 'fence_render'])('%s: 件数だけを文面と notes に言い、ok は変えない', async (name) => {
    for (const source of [across, wiper]) {
      const result = await run(name, { kind: 'circuit', source });
      expect(said(result)).toMatch(COUNT);
      expect(report(result).notes.some((note) => COUNT.test(note))).toBe(true);
      expect(report(result).ok).toBe(true);
      expect(said(result)).not.toContain('直し方 (');
    }
  });

  it.each(['fence_check', 'fence_render'])('%s: 崩れの無い図と、読めなかった所のある図では言わない', async (name) => {
    for (const source of [clean, `${across}\n  - 3,2 -- nowhere`]) {
      const result = await run(name, { kind: 'circuit', source });
      expect(said(result)).not.toContain('図の崩れ');
    }
  });

  it('fence_render: 描いた図の分だけを数える', async () => {
    const markdown = [across, clean].map((source) => `\`\`\`circuit\n${source}\n\`\`\``).join('\n\n');
    expect(said(await run('fence_render', { markdown, figure: 1 }))).toMatch(COUNT);
    expect(said(await run('fence_render', { markdown, figure: 2 }))).not.toContain('図の崩れ');
  });
});

describe('崩れの場所と直し方 (layout: true)', () => {
  it('1 件ごとに読める文を、終わりに直し方を言う。構造化した結果にも同じ物が載る', async () => {
    const result = await run('fence_check', { kind: 'circuit', source: across, layout: true });
    expect(said(result)).toContain('→ 線 3,2-7,2 が C1 の上を通っています');
    expect(said(result)).toContain('直し方 (wire-part): ');
    expect(said(result)).not.toMatch(COUNT);
    expect(report(result).layout?.findings.map((finding) => finding.said)).toContain('線 3,2-7,2 が C1 の上を通っています');
    expect(report(result).layout?.notes.some((note) => note.startsWith('直し方 (wire-part)'))).toBe(true);
  });

  it('値の字を通る線を言う', async () => {
    expect(said(await run('fence_check', { kind: 'circuit', source: wiper, layout: true }))).toContain('→ VR1 の値の字に 線 VR1.wiper-3,3 が重なっています');
  });

  it('崩れが無ければ、直し方も言わない', async () => {
    const result = await run('fence_check', { kind: 'circuit', source: clean, layout: true });
    expect(said(result)).toContain('崩れは見つかりませんでした');
    expect(said(result)).not.toContain('直し方');
  });
});
