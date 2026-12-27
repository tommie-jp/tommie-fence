import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { Kind } from '../core/kinds.ts';
import { collectLibrary } from './library.ts';

/**
 * **略記は、AI が読む手引きの「はじめの 1 枚」と例に出さない** (52 の docs/223 の A4)。
 * 略記 (`r` `c` `pot`) は人がスマホで打つための綴りで、読み続けるが教えない。例に 1 つでも混ざると、
 * 書き手が 2 つの綴りを見て、どちらが正かを推し量ることになる。
 */
const ALIASES: Partial<Record<Kind, readonly string[]>> = {
  circuit: ['r', 'c', 'l', 'd', 'i', 'v', 'dc', 'ac', 'gnd', 'op', 'ec', 'pot', 'ldr', 'ntc', 'ptc', 'xtal', 'cfilter', 'scr', 'bat', 'sw', 'btn'],
  breadboard: ['r', 'c', 'l', 'd', 'ec', 'ecap', 'pot', 'ldr', 'ntc', 'ptc', 'xtal', 'scr', 'btn', 'pushbutton'],
  perfboard: ['r', 'c', 'l', 'd', 'q', 'tr', 'ec', 'ecap', 'pot', 'reg', 'ldr', 'ntc', 'ptc', 'xtal', 'scr', 'btn'],
};

const library = collectLibrary(join(import.meta.dirname, '../../../..'));

const TAGS: Partial<Record<Kind, string>> = { circuit: 'circuit', breadboard: 'bread(?:board)?', perfboard: 'perf(?:board)?' };

/** その種類のフェンスの `parts:` の中の行。例の頁には、ほかの種類のフェンスも並んでいる (回路図の `ecap` は正式名)。 */
const partLines = (text: string, kind: Kind): string[] =>
  [...text.matchAll(new RegExp('^`{3,}' + `${TAGS[kind]}[^\\n]*\\n([\\s\\S]*?)` + '^`{3,}', 'gm'))].flatMap(([, body = '']) => {
    let inside = false;
    return body.split('\n').filter((line) => {
      if (/^\S/.test(line)) inside = line.startsWith('parts:');
      return inside;
    });
  });

/** 部品の行 (`R1: r a5 a10 10k`) のうち、種類が略記の物。 */
const aliasLines = (text: string, kind: Kind, aliases: readonly string[]): string[] => {
  const line = new RegExp(`^\\s+[\\w-]+:\\s+"?(?:${aliases.join('|')})\\s`);
  return partLines(text, kind).filter((one) => line.test(one));
};

describe.each(Object.entries(ALIASES) as [Kind, readonly string[]][])('%s', (kind, aliases) => {
  const tag = { circuit: 'circuit', breadboard: 'bread', perfboard: 'perf' }[kind as 'circuit'];
  const fenced = (type: string): string => `\`\`\`${tag}\nparts:\n  R1: ${type} a5 a10 10k\n\`\`\`\n`;

  test('見分ける式は、略記の行に当たり、正式名の行に当たらない', () => {
    expect(aliasLines(fenced('r'), kind, aliases)).toHaveLength(1);
    expect(aliasLines(fenced('resistor'), kind, aliases)).toHaveLength(0);
  });

  test('はじめの 1 枚に略記が無い', () => {
    const quick = library[kind].docs.find((doc) => doc.id === 'quickstart');
    expect(quick).toBeDefined();
    expect(aliasLines(quick?.text ?? '', kind, aliases)).toEqual([]);
  });

  test('例の部品の行を実際に読んでいる', () => {
    expect(library[kind].examples.flatMap((one) => partLines(one.text, kind)).length).toBeGreaterThan(20);
  });

  test('例に略記が無い', () => {
    expect(library[kind].examples.flatMap((one) => aliasLines(one.text, kind, aliases).map((line) => `${one.name}: ${line}`))).toEqual([]);
  });
});
