import { describe, expect, it } from 'vitest';
import { DEFAULT_NAME, InputError, docOfArgs, kindOf, langOf, nameOf } from './input.ts';
import { LIMITS } from './limits.ts';

describe('道具の引数を文書に直す', () => {
  it('Markdown 1 本か、種類と中身の組を受ける', () => {
    expect(docOfArgs({ markdown: '# x' }).doc).toEqual({ whole: false, name: DEFAULT_NAME, markdown: '# x' });
    expect(docOfArgs({ kind: 'perf', source: 'parts: {}', name: 'led' }).doc)
      .toEqual({ whole: true, name: 'led', kind: 'perfboard', source: 'parts: {}' });
  });

  it('どちらも無い・両方ある・種類が無いのは誤り', () => {
    expect(() => docOfArgs({})).toThrow(InputError);
    expect(() => docOfArgs({ markdown: 'a', source: 'b' })).toThrow(InputError);
    expect(() => docOfArgs({ source: 'b' })).toThrow(InputError);
    expect(() => docOfArgs({ kind: 'pcb', source: 'b' })).toThrow(/知らない種類/);
  });

  it('長すぎる入力は読まない', () => {
    expect(() => docOfArgs({ markdown: 'a'.repeat(LIMITS.markdownChars + 1) })).toThrow(/長すぎます/);
    expect(() => docOfArgs({ kind: 'logic', source: 'a'.repeat(LIMITS.sourceChars + 1) })).toThrow(/長すぎます/);
  });

  it('名前は 1 行にして、長さを切る', () => {
    expect(nameOf(undefined)).toBe(DEFAULT_NAME);
    expect(nameOf('  \n ')).toBe(DEFAULT_NAME);
    expect(nameOf('a\nb')).toBe('a b');
    expect(nameOf('x'.repeat(500))).toHaveLength(LIMITS.nameChars);
  });

  it('種類は短い綴りも読む。lang は ja か en', () => {
    expect(kindOf(undefined)).toBeNull();
    expect(kindOf('bread')).toBe('breadboard');
    expect(langOf(undefined)).toBeUndefined();
    expect(docOfArgs({ markdown: '', lang: 'en' }).context.lang).toBe('en');
    expect(() => langOf('fr')).toThrow(InputError);
  });

  it('files は名前で引ける。無い名前は null。継いだ名前 (toString など) は引けない', () => {
    const { context } = docOfArgs({ markdown: '', files: { 'a.csv': 't,v\n0,1\n' } });
    const source = context.dataFor?.('scope');
    expect(source?.('a.csv')).toBe('t,v\n0,1\n');
    expect(source?.('b.csv')).toBeNull();
    expect(source?.('toString')).toBeNull();
  });

  it('files が無くても読み口は渡す。読めなかった名前を覚えて、files に渡すよう後で言う', () => {
    const { context } = docOfArgs({ markdown: '' });
    expect(context.lateNotes?.()).toEqual([]);
    expect(context.dataFor?.('graph')?.('01-bode.csv')).toBeNull();
    expect(context.dataFor?.('graph')?.('01-bode.csv')).toBeNull();
    const notes = context.lateNotes?.() ?? [];
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('data: の 01-bode.csv を受け取っていません');
    expect(notes[0]).toContain('files: {"01-bode.csv": "…中身…"}');

    // 別の名前で渡してあれば、受け取った名前も言う (綴りの違いに気づける)。
    const other = docOfArgs({ markdown: '', files: { 'other.s2p': '' } }).context;
    expect(other.dataFor?.('vna')?.('missing.s2p')).toBeNull();
    expect(other.lateNotes?.()[0]).toContain('受け取った名前: other.s2p');
    // 読めた名前は言わない。
    const given = docOfArgs({ markdown: '', files: { 'a.csv': 'x' } }).context;
    expect(given.dataFor?.('scope')?.('a.csv')).toBe('x');
    expect(given.lateNotes?.()).toEqual([]);
  });

  it('files は数と大きさに上限がある', () => {
    const many = Object.fromEntries(Array.from({ length: LIMITS.files + 1 }, (_, index) => [`f${index}.csv`, '']));
    expect(() => docOfArgs({ markdown: '', files: many })).toThrow(/個までです/);
    expect(() => docOfArgs({ markdown: '', files: { 'big.csv': 'a'.repeat(LIMITS.fileBytes + 1) } })).toThrow(/大きすぎます/);
  });
});
