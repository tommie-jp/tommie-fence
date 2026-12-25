import { describe, expect, test } from 'vitest';
import { flipPart, turnPart } from './turn.ts';
import { applyRewrite } from './shared.ts';

/**
 * フロー形式の行に書く番地の名前 (`a1`〜`e9`)。番地 (`1,1`) は `,` を含み、フロー形式では
 * 区切りになるので、フロー形式の試験は名前で書く (旧い綴りの `a1` は、いまは名前に使える)。
 * 本文の**後ろ**に足すので、試験の行番号は変わらない。
 */
const P = `points: {${[...'abcde'].flatMap((row, y) => Array.from({ length: 9 }, (_, x) => `${row}${x + 1}: "${x + 1},${y + 1}"`)).join(', ')}}\n`;

const RC = [
  'parts:',
  '  R1: resistor 1,1 3,1 10k',
  '  C1: capacitor 3,3 5,3',
  '  Q1: npn 5,2',
  '  G1: ground 3,5',
  'wires:',
  '  - 3,1 -- 3,3',
  '',
].join('\n');

/** 向きの語で回す種類を集めたもの (2 端子は番地の順で回るので別)。 */
const TURNABLE = [
  'parts:',
  '  Q1: npn 2,2 2SC1815',
  '  U1: opamp 5,2 +up',
  '  G1: ground 8,2',
  '  T1: transformer 11,2',
  '  U2: dip8 2,5',
  '  VCC: vcc 5,5',
  '',
].join('\n');

const turned = (source: string, id: string, quarters: number) => {
  const result = turnPart(source, id, quarters);
  if (!result.ok) throw new Error(result.error.message);
  return { ...result.value, source: applyRewrite(source, result.value) };
};

describe('turnPart', () => {
  test('turns a two-terminal part clockwise about the end it is anchored by', () => {
    // a1 -> a3 は右向き。時計回りで下向き (a1 -> c1) になる。
    expect(turned(RC, 'R1', 1).source).toContain('  R1: resistor 1,1 1,3 10k');
  });

  test('turns it the other way when asked', () => {
    expect(turned(RC, 'C1', -1).source).toContain('  C1: capacitor 3,3 3,1');
  });

  test('comes back to where it started after four quarters', () => {
    // 端の周りを回るので、格子の縁に近い部品は途中で外へ出る (C1 は真ん中)。
    const once = turned(RC, 'C1', 1).source;
    const twice = turned(once, 'C1', 1).source;
    const thrice = turned(twice, 'C1', 1).source;

    expect(turned(thrice, 'C1', 1).source).toBe(RC);
  });

  test('leaves the value and everything else on the line alone', () => {
    expect(turned(RC, 'R1', 1).source).toContain('10k');
    expect(turned(RC, 'R1', 1).source).toContain('  Q1: npn 5,2');
  });

  test('says which connections the turn broke', () => {
    // a3 で配線とつながっていた端が離れる。
    expect(turned(RC, 'R1', 1).diff.lost.length).toBeGreaterThan(0);
  });

  test('slides a turn that would leave the grid back onto it', () => {
    // **縁に置いた記号も回せる。** 断ると「この部品は回らない」に見える
    // (ブレッドボードとユニバーサル基板と同じ手当て)。足りない分だけ寄せるので、載っている回し方は
    // 1 升も動かない。a1 → a3 を反時計回りに回すと上へ 2 出るので、2 下げる。
    expect(turned(RC, 'R1', -1).source).toContain('  R1: resistor 1,3 1,1 10k');
  });

  test('leaves the anchor alone when nothing had to be slid', () => {
    // 寄せないときはアンカーの綴りを書き換えない (名前で書かれていれば名前のまま)。
    const middle = 'parts:\n  R1: resistor 3,3 5,3 10k\n';

    expect(turned(middle, 'R1', 1).source).toContain('  R1: resistor 3,3 3,5 10k');
  });

  test('keeps a name written by points:, rather than sliding it into an address', () => {
    // 名前は場所を指す約束。番地に直すと名前が外れ、点を動かしても付いてこない。
    const named = 'points:\n  IN: 1,1\nparts:\n  R1: resistor IN 3,1 10k\n';
    const result = turnPart(named, 'R1', -1);

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error.message).toContain('格子の外');
  });

  test('writes the word on a multi-terminal part that had no orientation', () => {
    // 番地の順では回せないので、文法の語のほうを書く。型番はそのまま。
    expect(turned(TURNABLE, 'Q1', 1).source).toContain('  Q1: npn 2,2 r90 2SC1815');
  });

  test('advances the word that is already there', () => {
    const once = turned(TURNABLE, 'Q1', 1).source;

    expect(turned(once, 'Q1', 1).source).toContain('  Q1: npn 2,2 r180 2SC1815');
  });

  test('takes the word away again when the symbol comes back upright', () => {
    const thrice = turned(turned(turned(TURNABLE, 'Q1', 1).source, 'Q1', 1).source, 'Q1', 1).source;

    expect(turned(thrice, 'Q1', 1).source).toBe(TURNABLE);
  });

  test('turns a multi-terminal part the other way', () => {
    expect(turned(TURNABLE, 'Q1', -1).source).toContain('  Q1: npn 2,2 r270 2SC1815');
  });

  test('leaves the sign word alone, which is a different key', () => {
    expect(turned(TURNABLE, 'U1', 1).source).toContain('  U1: opamp 5,2 r90 +up');
  });

  test('turns ground, the one one-terminal symbol that can be turned', () => {
    expect(turned(TURNABLE, 'G1', 1).source).toContain('  G1: ground 8,2 r90');
  });

  test('refuses a symbol the table says cannot be turned', () => {
    // トランスは回すと巻線と鉄心がばらける (反転はできる)。
    const result = turnPart(TURNABLE, 'T1', 1);

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error.message).toContain('transformer');
  });

  test('refuses to turn a power rail upside down, whose up and down are its meaning', () => {
    // 半回転を頼むと、逆さを飛ばして横を向く (一周の途中は draw/railTurn.test.ts)。
    const half = turnPart(TURNABLE, 'VCC', 2);
    expect(half.ok && applyRewrite(TURNABLE, half.value)).toMatch(/VCC: vcc .*r270/);
  });

  test('does nothing for a whole circle, so no step is stacked', () => {
    const result = turnPart(TURNABLE, 'Q1', 4);

    expect(result.ok && result.value.edits).toEqual([]);
  });

  test('says so when there is no such part', () => {
    expect(turnPart(RC, 'R9', 1).ok).toBe(false);
  });

  test('refuses a fence it cannot read', () => {
    expect(turnPart('parts:\n  R1: [unclosed\n', 'R1', 1).ok).toBe(false);
  });
});

describe('flipPart', () => {
  const flipped = (source: string, id: string) => {
    const result = flipPart(source, id);
    if (!result.ok) throw new Error(result.error.message);
    return { ...result.value, source: applyRewrite(source, result.value) };
  };

  test('swaps the two ends, which is what polarity is written as', () => {
    expect(flipped(RC, 'R1').source).toContain('  R1: resistor 3,1 1,1 10k');
  });

  test('joins the same two cells, and only says which end is which changed', () => {
    // 極性のある部品 (ダイオード・電解コンデンサ) では、これが反転の意味そのもの。
    const { diff } = flipped(RC, 'R1');

    expect(diff.lost).toEqual([['C1.1', 'R1.2']]);
    expect(diff.gained).toEqual([['C1.1', 'R1.1']]);
  });

  test('comes back after two flips', () => {
    expect(flipped(flipped(RC, 'R1').source, 'R1').source).toBe(RC);
  });

  test('writes mirror on a multi-terminal part, keeping the model number', () => {
    expect(flipped(TURNABLE, 'Q1').source).toContain('  Q1: npn 2,2 mirror 2SC1815');
  });

  test('takes mirror away again on the second flip', () => {
    expect(flipped(flipped(TURNABLE, 'Q1').source, 'Q1').source).toBe(TURNABLE);
  });

  test('refuses to mirror a DIP, whose pin numbers would read backwards', () => {
    const result = flipPart(TURNABLE, 'U2');

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error.message).toContain('dip8');
  });

  test('refuses to mirror ground, which is symmetric and would not change', () => {
    expect(flipPart(TURNABLE, 'G1').ok).toBe(false);
  });
});

describe('名前で書かれた端 (レビューで出た穴)', () => {
  const named = [
    'points:',
    '  vin: 1,1',
    '  vout: 3,1',
    'parts:',
    '  R1: resistor vin vout 10k',
  ].join('\n');

  test('flips by swapping the spellings, so the names survive', () => {
    // 番地に書き換えると points: の名前が外れ、あとで点を動かしても部品が付いてこない。
    // ネットの差分は空なので、何も言わずに切れる。
    const result = flipPart(named, 'R1');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(applyRewrite(named, result.value)).toContain('R1: resistor vout vin 10k');
  });

  test('turns without touching the anchor, which does not move', () => {
    const result = turnPart(named, 'R1', 1);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const written = applyRewrite(named, result.value);

    expect(written).toContain('R1: resistor vin ');
    expect(written).not.toContain('resistor 1,1 ');
  });

  test('does nothing at all when asked to turn by a whole circle', () => {
    // 同じ字を書き戻す編集を返すと、呼ぶ側の「何も変わっていない」判定を素通りして、
    // 書類が汚れ・元に戻す段が積まれ・「動かしました」と言われる。
    const result = turnPart(named, 'R1', 0);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.edits).toEqual([]);
  });
});

// **1 行に並べた部品 (フロー形式) も、その部品の範囲に語を書く。**
// 前は語を足す場所が決まらないとして断っていた。ブレッドボードとユニバーサル基板は書けていたので揃える。
describe('向きの語を 1 行に並べた部品に書く', () => {
  const FLOW = 'parts: {Q1: npn b2 r90 2SC1815, G1: ground b8, U1: opamp b5}\n' + P;
  const flipped = (source: string, id: string) => {
    const result = flipPart(source, id);
    if (!result.ok) throw new Error(result.error.message);
    return { ...result.value, source: applyRewrite(source, result.value) };
  };

  test('足す語はその部品の範囲に入り、隣の部品の語を見ない', () => {
    expect(turned(FLOW, 'G1', 1).source).toBe('parts: {Q1: npn b2 r90 2SC1815, G1: ground b8 r90, U1: opamp b5}\n' + P);
  });

  test('最後の部品は } の手前に書く', () => {
    expect(turned(FLOW, 'U1', 1).source).toBe('parts: {Q1: npn b2 r90 2SC1815, G1: ground b8, U1: opamp b5 r90}\n' + P);
    expect(flipped(FLOW, 'U1').source).toBe('parts: {Q1: npn b2 r90 2SC1815, G1: ground b8, U1: opamp b5 mirror}\n' + P);
  });

  test('書いてある語はその場で差し替える', () => {
    expect(turned(FLOW, 'Q1', 1).source).toBe('parts: {Q1: npn b2 r180 2SC1815, G1: ground b8, U1: opamp b5}\n' + P);
  });

  // **区切りに付いた語** (`r90,`) も語として読む。読めないと 2 つ目を足してしまう。
  test('区切りの , や } に付いた語も差し替える', () => {
    const source = 'parts: {G1: ground b8 r90, U1: opamp b5 r90}\n' + P;
    expect(turned(source, 'G1', 1).source).toBe('parts: {G1: ground b8 r180, U1: opamp b5 r90}\n' + P);
    expect(turned(source, 'U1', -1).source).toBe('parts: {G1: ground b8 r90, U1: opamp b5}\n' + P);
  });
});

describe('向きの語を 1 行に並べた部品に書くとき、崩す形は断る', () => {
  test('鍵に空白を置いた形も、閉じ括弧の手前の語を差し替える', () => {
    expect(turned('parts: {G1 : ground b8 r90}\n' + P, 'G1', 1).source).toBe('parts: {G1 : ground b8 r180}\n' + P);
  });

  test('次の行へ続く項目は断る', () => {
    expect(turnPart('parts: {U1: opamp b5\n  r90, G1: ground b8}\n' + P, 'U1', 1).ok).toBe(false);
  });
});
