import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { guide } from '../core/guide.ts';
import { KINDS } from '../core/kinds.ts';
import { LIMITS } from '../core/limits.ts';
import { drawingDocOf, withFenceNotes } from './drawing.ts';
import { collectLibrary } from './library.ts';

/** 描き方の流儀 (electronics-drawing-skills の本文) を、手引き `drawing` として持つこと。 */
const root = fileURLToPath(new URL('../../../..', import.meta.url));
const library = collectLibrary(root);

describe('描き方の流儀 (drawing)', () => {
  it.each(['breadboard', 'perfboard'] as const)('%s: 先に「はじめの 1 枚」を見せ、流儀は節ごとに引かせる', (kind) => {
    const text = guide(library, { kind, doc: 'drawing' });
    expect(text.startsWith(`[${kind} / quickstart]`)).toBe(true);
    expect(text).toContain(`[${kind} / drawing]`);
    expect(text).toMatch(/- .*点検表.* \(\d+ 字\)/);
    expect(guide(library, { kind, doc: 'drawing', section: '点検表' })).toContain('- [ ]');
  });

  it.each(KINDS.filter((kind) => kind !== 'breadboard' && kind !== 'perfboard'))('%s: 流儀と点検表を、切らずに 1 回で返す', (kind) => {
    const text = guide(library, { kind, doc: 'drawing' });
    expect(text.startsWith(`[${kind} / drawing]`)).toBe(true);
    expect(text).not.toContain('長いので目次を返します');
    expect(text).toContain('点検表');
    expect(text).toContain('## 出典');
    expect(text.length).toBeLessThan(LIMITS.guideChars);
    // スキルの前置き (YAML) は、読み手に要らない。
    expect(text).not.toContain('\ndescription: ');
  });

  it.each(KINDS)('%s: 原本の名前と版を言い、文法は早見表が正だと断る', (kind) => {
    const doc = library[kind].docs.find(({ id }) => id === 'drawing');
    expect(doc?.title).not.toBe('');
    expect(doc?.text).toMatch(/electronics-drawing-skills の [a-z-]+ \d+\.\d+\.\d+/);
    expect(doc?.text).toContain('cheatsheet');
  });

  it('点検表だけを、節として選べる', () => {
    const text = guide(library, { kind: 'circuit', doc: 'drawing', section: '点検表' });
    expect(text).toContain('- [ ] 信号は左から右');
    expect(text).not.toContain('## 出典');
  });

  it('circuit の補足は、今の番地 (x,y) で書いた物に替わっている', () => {
    const text = guide(library, { kind: 'circuit', doc: 'drawing', section: 'circuit フェンス' });
    expect(text).toContain('resistor 14,1 14,3');
    const whole = guide(library, { kind: 'circuit', doc: 'drawing' });
    // 旧い綴り (a14) は check が断る。
    expect(whole).not.toContain('resistor a14');
    expect(whole).not.toContain('text a14f6');
  });

  it('早見表を返すとき、描き方の手引きがあると言う', () => {
    expect(guide(library, { kind: 'circuit' })).toMatch(/図の描き方の流儀と点検表は doc: drawing/);
    expect(guide(library, {})).toContain('doc: drawing');
  });

  it('依存が入っていなければ、直し方を言って止まる', () => {
    const empty = mkdtempSync(join(tmpdir(), 'fence-drawing-'));
    try {
      expect(() => drawingDocOf(empty, 'circuit')).toThrow(/npm ci/);
    } finally {
      rmSync(empty, { recursive: true });
    }
  });

  it.each(['node_modules', 'packages/fence-mcp/node_modules'])('依存が %s のどちらに入っても読む', (modules) => {
    const fake = mkdtempSync(join(tmpdir(), 'fence-drawing-'));
    const plugin = join(fake, modules, 'electronics-drawing-skills', 'plugins', 'readable-graph');
    try {
      mkdirSync(join(plugin, '.claude-plugin'), { recursive: true });
      mkdirSync(join(plugin, 'skills', 'readable-graph'), { recursive: true });
      writeFileSync(join(plugin, '.claude-plugin', 'plugin.json'), '{"version":"9.9.9"}');
      writeFileSync(join(plugin, 'skills', 'readable-graph', 'SKILL.md'), '---\nname: x\n---\n\n# 題\n\n本文\n');
      const doc = drawingDocOf(fake, 'graph');
      expect(doc.title).toBe('題');
      expect(doc.text).toContain('readable-graph 9.9.9');
    } finally {
      rmSync(fake, { recursive: true });
    }
  });

  it('差し替える節が原本から無くなったら、黙って旧い補足を残さずに止まる', () => {
    expect(() => withFenceNotes('# 題\n\n## 3. 補足\n', '# 目安\n\n## 1. circuit フェンスでの目安\n')).toThrow(/circuit フェンス/);
  });
});
