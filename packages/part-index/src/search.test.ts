import { describe, expect, test } from 'vitest';
import { kicadRefsIn, searchPlan, termsOf } from './index.ts';

describe('termsOf', () => {
  test('続けて書いた日本語を訳語に切り、つなぎの字と長音の有無は見ない', () => {
    expect(termsOf('温度センサー').groups).toEqual([['temperature'], ['sensor']]);
    expect(termsOf('温度のセンサ').groups).toEqual([['temperature'], ['sensor']]);
    expect(termsOf('ｵﾍﾟｱﾝﾌﾟ').groups[0]).toContain('operational amplifier');
  });

  test('入門書の定番 (UJT・ダイアック・真空管など) も、日本語で探せる', () => {
    expect(termsOf('ユニジャンクショントランジスタ')).toEqual({ named: null, groups: [['unijunction', 'UJT'], ['transistor']], unknown: [] });
    expect(termsOf('トンネルダイオード').groups).toEqual([['tunnel'], ['diode']]);
    // KiCad の記号に「クリスタル」の付くイヤホンは無いので、1 語としてイヤホンを探す。
    expect(termsOf('クリスタルイヤホン').groups).toEqual([['earphone']]);
    for (const word of ['ダイアック', '真空管', '太陽電池', 'フォトレジスタ']) expect(termsOf(word).unknown).toEqual([]);
  });

  test('ネオン管とランプは、それぞれの英語で探す', () => {
    expect(termsOf('ネオン管')).toEqual({ named: null, groups: [['neon']], unknown: [] });
    expect(termsOf('ネオンランプ').groups).toEqual([['neon'], ['lamp']]);
  });

  test('日本語に続けた英字と、離して書いた英字は、書いたまま', () => {
    expect(termsOf('I2C温度').groups).toEqual([['i2c'], ['temperature']]);
    expect(termsOf('NE555 タイマ')).toEqual({ named: 'NE555', groups: [['NE555'], ['timer']], unknown: [] });
    expect(termsOf('タイマ').named).toBeNull();
  });

  test('表に無い日本語は、その所だけを返す', () => {
    expect(termsOf('温度ほげ').unknown).toEqual(['ほげ']);
  });
});

describe('searchPlan', () => {
  test.each([
    ['', '探す言葉を書きます'], ['   ', '探す言葉を書きます'], ['\0', '探す言葉を書きます'], ['ほげ', '「ほげ」は訳語の表に無い日本語'],
    ['a'.repeat(201), '長すぎます'], ['a b c d e f g h i', '多すぎます'],
  ])('探せない言葉 %j は理由を言う', (query, said) => {
    const plan = searchPlan(query);
    expect(plan.ok ? '' : plan.error).toContain(said);
  });

  test('値はすべて ? で渡し、字を SQL に混ぜない', () => {
    const plan = searchPlan('x"y\' %_', { library: "a' OR 1=1", pins: 8, limit: 5000 });
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.rows).not.toContain('x"y');
    expect(plan.rows).not.toContain('1=1');
    expect(plan.values).toContain('%\\%\\_%');
    expect(plan.order.at(-1)).toBe(100);
  });
});

test('kicadRefsIn は、kicad の行の参照だけを、内蔵を除いて返す', () => {
  const text = '# a/b\n  U1: kicad 5,4 Timer/NE555P\n  U2: kicad 5,4 My/X-1  # c/d\n  U3: { type: kicad, at: "5,4", value: "My/X#2" }\n  U4: kicad 1,2 https://x/y\n  U5: kicad 5,4 My/X-1';
  expect(kicadRefsIn(text)).toEqual(['My/X-1', 'My/X#2']);
});

test('kicadRefsIn は、kicad の並んだ長い行でも止まらない', () => {
  const started = performance.now();
  expect(kicadRefsIn(`${'kicad '.repeat(60_000)}My/X`)).toEqual(['My/X']);
  expect(kicadRefsIn(`kicad ${'a/'.repeat(100_000)}`)).toEqual([]);
  expect(performance.now() - started).toBeLessThan(1_000);
});
