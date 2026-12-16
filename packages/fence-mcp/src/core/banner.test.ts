import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collectLibrary } from '../host/library.ts';
import { bannerOf } from './banner.ts';
import type { Library } from './library.ts';
import { VERSION } from './version.ts';

const library = collectLibrary(fileURLToPath(new URL('../../../..', import.meta.url)));

describe('起動のときにログへ書く字', () => {
  it('版と動かしている所と、入っているスキルの版を 1 回ずつ言う', () => {
    const [first, second, ...rest] = bannerOf(library, 'Node v22, win32 x64, lang ja').split('\n');
    expect(first).toBe(`fence-mcp ${VERSION} (Node v22, win32 x64, lang ja)`);
    for (const skill of ['readable-schematic', 'breadboard-wiring', 'perfboard-wiring', 'copper-board', 'instrument-screen', 'readable-graph']) {
      expect(second?.match(new RegExp(`${skill} \\d+\\.\\d+\\.\\d+`, 'g'))).toHaveLength(1);
    }
    expect(rest).toEqual([]);
    expect(`${first}${second}`).toMatch(/^[\x20-\x7e]+$/);
  });

  it('スキルが無ければ、無いと言う', () => {
    const bare = Object.fromEntries(Object.entries(library).map(([kind, one]) => [kind, { ...one, docs: [] }])) as unknown as Library;
    expect(bannerOf(bare, 'x')).toContain('drawing skills: none');
  });
});
