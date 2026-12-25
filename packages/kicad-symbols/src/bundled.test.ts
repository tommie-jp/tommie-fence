import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { KICAD_FILES } from './bundled.gen.ts';
import { bundledKicadRefs, bundledKicadSymbol, kicadCardOf, kicadCardPinNames, KICAD_SOURCE } from './index.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('内蔵の記号', () => {
  test('束ねた表と SHA256SUMS は、symbols/ の写しから作り直した物と同じ', () => {
    expect(() => execFileSync(process.execPath, ['scripts/gen.mjs', '--check'], { cwd: root, stdio: 'pipe' })).not.toThrow();
  });

  test('束ねた字は、写したファイルと 1 文字も違わない', () => {
    const sums = readFileSync(`${root}/SHA256SUMS`, 'utf8').trim().split('\n').map((line) => line.split('  '));
    expect(sums).toHaveLength(Object.keys(KICAD_FILES).length);
    for (const [sum, path] of sums) {
      const key = (path ?? '').replace(/^symbols\//, '').replace('.kicad_symdir/', '/').replace(/\.kicad_sym$/, '');
      expect(createHash('sha256').update(KICAD_FILES[key] ?? '').digest('hex'), key).toBe(sum);
    }
  });

  test('出どころのコミットを持つ', () => {
    expect(KICAD_SOURCE.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  test.each(bundledKicadRefs())('%s は読め、ピンの番号が 1 から続くか、ピンの役の字 (B・C・E など) になっている', (ref) => {
    const read = bundledKicadSymbol(ref);
    if (!read.ok) throw new Error(read.error);
    const written = [...new Set(read.value.pins.map((pin) => pin.number))];
    // 型番の無い汎用のトランジスターは、パッドの番号が決まらないので字で書いてある。
    if (written.every((one) => /^[A-Z]\d?$/.test(one))) return;
    const numbers = written.map(Number).sort((a, b) => a - b);
    expect(numbers).toEqual(numbers.map((_n, index) => index + 1));
  });

  test.each(bundledKicadRefs().filter((ref) => kicadCardOf(ref) !== null))('%s のピンの数は、対応するカードと同じ', (ref) => {
    const read = bundledKicadSymbol(ref);
    if (!read.ok) throw new Error(read.error);
    const names = kicadCardPinNames(ref);
    expect(names, `カード ${kicadCardOf(ref)}`).not.toBeNull();
    expect(new Set(read.value.pins.map((pin) => pin.number)).size).toBe(names?.length);
  });

  test('内蔵に無い参照は理由を返す', () => {
    expect(bundledKicadSymbol('Timer/NOPE')).toEqual({ ok: false, error: '内蔵の記号に Timer/NOPE はありません' });
    expect(bundledKicadSymbol('Timer/NE555D').ok).toBe(false);
  });
});
