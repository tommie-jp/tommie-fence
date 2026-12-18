import { describe, expect, test } from 'vitest';
import { buildCircuit } from '../model/circuit.ts';
import { noteFontTex, noteSourceLine } from '../notes.ts';
import { parseFence } from '../parser/parseFence.ts';
import { generateTex } from './generate.ts';
import type { NoteOverlay, StyleSpec } from '../types.ts';

// 刻印は既定で付く (`stamp: off` で消す)。付くと注釈の差し込みの並びの末尾に
// 1 つ増えるので、刻印を見ない試験では**書かれていなければ外して**比べる。
// 既定で付くことは「generateTex のバージョン刻印」で確かめる。
const unstamped = (style: StyleSpec): StyleSpec => ({ ...style, stamp: style.stamp ?? false });

/** 既定の段の TeX 名。表から引く — 段をずらしてもテストが古びないように。 */
const NORMAL = noteFontTex('normal', false);

/** 目印を置いた行から座標を拾う。既定の段で組まれている。 */
const MARKED_AT = new RegExp(
  `circuitnotemark, font=${NORMAL.replace(/\\/g, '\\\\')}\\] at \\((-?[\\d.]+),(-?[\\d.]+)\\)`,
  'g',
);

// 注釈は generateTex を通した出力で見る。図に出るかどうかが確かめたいことで、
// 描く関数を単体で呼んでも「回路の上に重なっているか」は分からない。
const generate = (...rows: string[]) => {
  const { doc } = parseFence(`${rows.join('\n')}\n`);
  if (doc === null) throw new Error('YAML を読めませんでした');
  return generateTex(buildCircuit(doc).circuit, { style: unstamped(doc.style) });
};

/** 書き出す `.tex` のほう。フェンスに無いフォントとパッケージが使える。 */
const generateLatex = (...rows: string[]) => {
  const { doc } = parseFence(`${rows.join('\n')}\n`);
  if (doc === null) throw new Error('YAML を読めませんでした');
  return generateTex(buildCircuit(doc).circuit, { style: unstamped(doc.style), target: 'latex' });
};

/**
 * 注釈・書き出しの字だけの並び。部品の ID と値の目印 (箱に入れた目印) は除く。
 * TeX の目印が出てくる順に、素の目印 (`{X};`) だけを拾う。
 */
const noteMarks = (output: { readonly tex: string; readonly notes: readonly NoteOverlay[] }): NoteOverlay[] => {
  const marks = [...output.tex.matchAll(/\{\\makebox\[[0-9.]+pt\]\{\\makebox\[0pt\]\[l\]\{\\textcolor\[HTML\]\{FE00FE\}\{X\}\}\}\}|(?<=\{)X(?=\};)/g)];
  return output.notes.filter((_note, index) => !marks[index]?.[0].startsWith('{'));
};

describe('generateTex の注釈', () => {
  const RC = ['parts:', '  R1: resistor 1,1 3,1 10k', '  C1: capacitor 3,1 3,3 100n'];

  test('draws the mark around the middle of the part it points at', () => {
    const { tex } = generate(...RC, 'notes:', '  - circle R1');

    // a1 と a3 の真ん中。番地の間隔は 2cm なので x = 2。
    expect(tex).toContain('\\draw[circuitnotered] (2,0) circle (0.9);');
  });

  test('draws the mark on the cell when the note points at a cell', () => {
    const { tex } = generate(...RC, 'notes:', '  - circle 2,2');

    expect(tex).toContain('\\draw[circuitnotered] (2,-2) circle (0.9);');
  });

  test('declares only the colours it uses', () => {
    const { tex } = generate(...RC, 'notes:', '  - circle R1 blue');

    expect(tex).toContain('\\definecolor{circuitnoteblue}{HTML}{4C8EDA}');
    expect(tex).not.toContain('circuitnotered');
  });

  test('declares no colour at all when there are no notes', () => {
    const { tex } = generate(...RC);

    expect(tex).not.toContain('\\definecolor');
  });

  // 注釈は図の上に重ねる印なので、回路にも分岐の黒丸にも隠れないようにする。
  test('draws the notes after the circuit', () => {
    const { tex } = generate(...RC, 'wires:', '  - 3,1 -- 4,1', 'notes:', '  - circle R1');

    expect(tex.indexOf('\\draw[circuitnotered]')).toBeGreaterThan(tex.indexOf('to[R'));
    expect(tex.indexOf('\\draw[circuitnotered]')).toBeGreaterThan(tex.indexOf('node[circ]'));
  });

  test('carries the line of the note back for the TeX log', () => {
    const { tex, lineMap } = generate(...RC, 'notes:', '  - circle R1');
    const at = tex.split('\n').findIndex((line) => line.startsWith('\\draw[circuitnotered]')) + 1;

    expect(lineMap.get(at)).toBe(5);
  });
});

describe('generateTex の注釈の字', () => {
  const R = ['parts:', '  R1: resistor 1,1 3,1 10k'];

  // フェンスの TeX には日本語のフォントが無く、渡すとプロセスごと落ちる。
  // 字は渡さず、置き場所だけを目印として描かせる。
  test('leaves the text out of the fence TeX and marks the place instead', () => {
    const output = generate(...R, 'notes:', '  - text 1,2: ここで分圧する');
    const { tex } = output;

    expect(tex).not.toContain('ここで分圧する');
    expect(tex).toContain('\\definecolor{circuitnotemark}{HTML}{FE00FE}');
    expect(tex).toContain(`\\node[anchor=west, inner sep=0, circuitnotemark, font=${NORMAL}] at (0,-2) {X};`);
    expect(noteMarks(output)).toEqual([{ text: 'ここで分圧する', color: '#000000', mono: false, bold: false, align: 'left', rotate: 0 }]);
  });

  // TeX は字を渡されていないので幅を知らない。取っておかないと図の縁で切れる。
  test('keeps room for the text the fence TeX cannot measure', () => {
    const { tex } = generate(...R, 'notes:', '  - text 1,2: ここで分圧する');
    const short = generate(...R, 'notes:', '  - text 1,2: ここ');

    const width = (source: string): number =>
      Number(/\\path \(0,[-\d.]+\) rectangle \(([\d.]+),/.exec(source)?.[1] ?? 0);
    expect(width(tex)).toBeGreaterThan(width(short.tex));
  });

  test('gives the colour of a note that has none to the SVG as the ink black', () => {
    const notes = noteMarks(generate(...R, 'notes:', '  - text 1,2 green: ここ'));

    expect(notes).toEqual([{ text: 'ここ', color: '#2ea043', mono: false, bold: false, align: 'left', rotate: 0 }]);
  });

  test('hands the texts over in the order the marks are drawn', () => {
    const notes = noteMarks(generate(...R, 'notes:', '  - text 1,2: いち', '  - circle R1', '  - text 3,2: に'));

    expect(notes.map((note) => note.text)).toEqual(['いち', 'に']);
  });

  // 書き出す `.tex` はフォントを積めるので、字は TeX に組ませる。
  test('writes the text itself into the TeX that goes to LaTeX', () => {
    const { tex, notes } = generateLatex(...R, 'notes:', '  - text 1,2: ここで分圧する');

    expect(tex).toContain('\\circuittext{ここで分圧する}');
    expect(tex).toContain('\\newfontfamily\\circuitunicode');
    expect(tex).not.toContain('circuitnotemark');
    expect(notes).toEqual([]);
  });

  test('leaves the font line out when the text needs no font of its own', () => {
    const { tex } = generateLatex(...R, 'notes:', '  - text 1,2: 10k pull down');

    expect(tex).toContain('{10k pull down}');
    expect(tex).not.toContain('\\newfontfamily');
  });

  test('colours the text in the TeX that goes to LaTeX', () => {
    const { tex } = generateLatex(...R, 'notes:', '  - text 1,2 blue: ここ');

    expect(tex).toContain('\\definecolor{circuitnoteblue}{HTML}{4C8EDA}');
    expect(tex).toContain(`anchor=west, inner sep=0, circuitnoteblue, font=${NORMAL}`);
  });
});

describe('generateTex の書き出し (source)', () => {
  const R = ['parts:', '  R1: resistor 1,1 3,1 10k', 'notes:', '  - source 1,2'];
  const write = (...rows: string[]) => {
    const source = `${rows.join('\n')}\n`;
    const { doc } = parseFence(source);
    if (doc === null) throw new Error('YAML を読めませんでした');
    return generateTex(buildCircuit(doc).circuit, { style: unstamped(doc.style), source });
  };

  test('writes the fence out as it was written in the Markdown', () => {
    const notes = noteMarks(write(...R));

    expect(notes.map((note) => note.text)).toEqual([
      '```circuit',
      'parts:',
      '  R1: resistor 1,1 3,1 10k',
      'notes:',
      '  - source 1,2',
      '```',
    ]);
  });

  // 書き写せる形であることが値打ちなので、書いていない字を混ぜない。
  test('adds nothing of its own to the lines it writes out', () => {
    const notes = noteMarks(write(...R));

    expect(notes.map((note) => note.text)).toContain('parts:');
    expect(notes.every((note) => !/^\s*\d+ /.test(note.text))).toBe(true);
  });

  test('組む字は等幅にする (字下げが意味を持つので)', () => {
    const notes = noteMarks(write(...R));

    expect(notes.every((note) => note.mono)).toBe(true);
  });

  // 格子の刻み (既定 2cm) で送ると、数行書いただけで図より書き出しが高くなる。
  test('packs the lines by the height of the type, not by the grid', () => {
    const { tex } = write(...R);
    const ys = [...tex.matchAll(MARKED_AT)].map(
      (match) => Number(match[2]),
    );

    expect(ys.length).toBeGreaterThan(1);
    const step = (ys[0] ?? 0) - (ys[1] ?? 0);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(1);
  });

  // 書き出しは字が続けて並ぶので、地の文と同じ行送りだと間が空いて読みにくい。
  test('packs the listing by its own, tighter line send', () => {
    const { tex } = write(...R);
    const ys = [...tex.matchAll(MARKED_AT)].map(
      (match) => Number(match[2]),
    );

    const step = (ys[0] ?? 0) - (ys[1] ?? 0);
    expect(step).toBeCloseTo(noteSourceLine('normal', null), 3);
  });

  test('sends the lines by the leading the note asks for', () => {
    const stepOf = (tex: string): number => {
      const ys = [...tex.matchAll(MARKED_AT)].map(
        (match) => Number(match[2]),
      );
      return (ys[0] ?? 0) - (ys[1] ?? 0);
    };
    const at = (words: string) => write('parts:', '  R1: resistor 1,1 3,1 10k', 'notes:', `  - source 1,2 ${words}`);

    expect(stepOf(at('tight').tex)).toBeCloseTo(noteSourceLine('normal', 'tight'), 3);
    expect(stepOf(at('loose').tex)).toBeCloseTo(noteSourceLine('normal', 'loose'), 3);
    expect(stepOf(at('tight').tex)).toBeLessThan(stepOf(at('loose').tex));
  });

  // 場所取りの矩形が送りに付いてこないと、詰めた図の下に空きが残る。
  test('takes room for the block the leading actually makes', () => {
    const bottomOf = (tex: string): number =>
      Number(/\\path \(0,(-?[\d.]+)\) rectangle/.exec(tex)?.[1] ?? 0);
    const at = (words: string) => write('parts:', '  R1: resistor 1,1 3,1 10k', 'notes:', `  - source 1,2 ${words}`);

    expect(bottomOf(at('tight').tex)).toBeGreaterThan(bottomOf(at('loose').tex));
  });

  test('takes room for the whole block, so the last line is not cut off', () => {
    const { tex } = write(...R);

    expect(tex).toMatch(/\\path \(0,-[\d.]+\) rectangle \([\d.]+,-?[\d.]+\);/);
  });

  // 書き出す `.tex` はフォントを積めるので、字は TeX に組ませる。
  test('writes the listing into the TeX that goes to LaTeX', () => {
    const source = `${R.join('\n')}\n`;
    const { doc } = parseFence(source);
    if (doc === null) throw new Error('YAML を読めませんでした');
    const { tex, notes } = generateTex(buildCircuit(doc).circuit, {
      style: unstamped(doc.style),
      target: 'latex',
      source,
    });

    expect(tex).toContain('\\texttt{parts:}');
    expect(notes).toEqual([]);
  });

  test('組む字が日本語を含むときだけ、等幅の日本語フォントを書く', () => {
    const withJapanese = ['parts:', '  R1: resistor 1,1 3,1', 'notes:', '  - source 1,2', '  - text 1,3: ここ'];
    const source = `${withJapanese.join('\n')}\n`;
    const { doc } = parseFence(source);
    if (doc === null) throw new Error('YAML を読めませんでした');
    const latex = (rows: typeof doc) =>
      generateTex(buildCircuit(rows).circuit, {
        style: unstamped(rows.style), target: 'latex', source,
      }).tex;

    expect(latex(doc)).toContain('\\newfontfamily\\circuitmono');
    expect(write(...R).tex).not.toContain('circuitmono');
  });
});

describe('generateTex の注釈の見た目', () => {
  const R = ['parts:', '  R1: resistor 1,1 3,1 10k'];

  test('sets the size the note asks for', () => {
    // 綴りは表から引く。段をずらしてもテストが古びない。
    for (const size of ['tiny', 'small', 'normal', 'large', 'huge'] as const) {
      const written = size === 'normal' ? '' : ` ${size}`;
      const { tex } = generate(...R, 'notes:', `  - text 1,2${written}: ここ`);

      expect(tex, size).toContain(`font=${noteFontTex(size, false)}`);
    }
  });

  test('gives every step a size of its own, so the five names are told apart', () => {
    const sizes = ['tiny', 'small', 'normal', 'large', 'huge'] as const;
    const drawn = sizes.map((size) => noteFontTex(size, false));

    expect(new Set(drawn).size).toBe(sizes.length);
  });

  // 目印は 1 文字なので、これが図に取っておく高さと幅の物差しになる。
  test('takes more room for a bigger note', () => {
    const box = (size: string): number => {
      const tex = generate(...R, 'notes:', `  - text 1,2 ${size}: ここ`).tex;
      return Number(/\\path \(0,[-\d.]+\) rectangle \(([\d.]+),/.exec(tex)?.[1] ?? 0);
    };

    expect(box('huge')).toBeGreaterThan(box('normal'));
    expect(box('normal')).toBeGreaterThan(box('tiny'));
  });

  test('sets bold as a font of its own and hands it to the SVG', () => {
    const output = generate(...R, 'notes:', '  - text 1,2 bold: ここ');

    expect(output.tex).toContain(`font=${noteFontTex('normal', true)}`);
    expect(noteMarks(output)[0]).toMatchObject({ bold: true });
  });

  // TeX は太さをフォントの名前 (cmbx8) で表すが、差し込むときにフォントごと
  // 入れ替えるのでその指定は消える。SVG の側に持ち直す。
  test('hands the alignment to the SVG, which the mark cannot show', () => {
    const notes = noteMarks(generate(...R, 'notes:', '  - text 1,2 right: ここ'));

    expect(notes[0]).toMatchObject({ align: 'right' });
  });

  // **回した字は伸びる向きも回る。** 横のぶんだけ取っておくと、縦に回した字が
  // 画布の外へ出て切れる (実機で「注釈が出ない」と言われて見つけた)。
  test('turns the room it keeps with the text, so a sideways note is not cut off', () => {
    const box = (words: string): readonly [number, number, number, number] => {
      const tex = generate(...R, 'notes:', `  - text 3,2 ${words}: ここに注釈`).tex;
      const found = /\\path \((-?[\d.]+),(-?[\d.]+)\) rectangle \((-?[\d.]+),(-?[\d.]+)\)/.exec(tex);
      return [Number(found?.[1] ?? 0), Number(found?.[2] ?? 0), Number(found?.[3] ?? 0), Number(found?.[4] ?? 0)];
    };

    const [flatLeft, , flatRight] = box('left');
    const flatWidth = flatRight - flatLeft;

    // 90 度は画面の下へ伸びる。TeX の y は上向きなので、下は y が小さいほう。
    const [downLeft, downBottom, downRight, downTop] = box('r90 left');
    expect(downRight - downLeft).toBeLessThan(flatWidth);
    expect(downTop - downBottom).toBeCloseTo(flatWidth, 2);
    expect(downBottom).toBeLessThan(-4);

    // 270 度は逆に上へ伸びる。
    const [, upBottom, , upTop] = box('r270 left');
    expect(upTop - upBottom).toBeCloseTo(flatWidth, 2);
    expect(upTop).toBeGreaterThan(-4);
  });

  // 目印は 1 文字で本物の字とは幅が違うので、寄せは TeX には決めさせない。
  // 場所だけは、字がどちらへ広がるかに合わせて取っておく。
  test('keeps the room on the side the text will grow to', () => {
    const span = (align: string): readonly [number, number] => {
      const tex = generate(...R, 'notes:', `  - text 3,2 ${align}: ここ`).tex;
      const found = /\\path \((-?[\d.]+),[-\d.]+\) rectangle \((-?[\d.]+),/.exec(tex);
      return [Number(found?.[1] ?? 0), Number(found?.[2] ?? 0)];
    };

    const [leftFrom, leftTo] = span('left');
    const [rightFrom, rightTo] = span('right');
    const [centreFrom, centreTo] = span('center');

    expect(leftFrom).toBe(4);
    expect(leftTo).toBeGreaterThan(4);
    expect(rightTo).toBe(4);
    expect(rightFrom).toBeLessThan(4);
    expect(centreFrom).toBeLessThan(4);
    expect(centreTo).toBeGreaterThan(4);
  });

  // 番地が字の左端になる、という決まりを目の子で正しくする
  // (inner sep があると 1/3 em ぶん右へずれる)。
  test('puts the text flush at the cell, with no padding of its own', () => {
    expect(generate(...R, 'notes:', '  - text 1,2: ここ').tex).toContain('inner sep=0');
  });

  // 書き出す `.tex` は TeX に字を組ませるので、寄せも TeX のアンカーで決まる。
  test('leaves the alignment to TeX in the TeX that goes to LaTeX', () => {
    expect(generateLatex(...R, 'notes:', '  - text 1,2 right: ここ').tex).toContain('anchor=east');
    expect(generateLatex(...R, 'notes:', '  - text 1,2 center: ここ').tex).toContain('anchor=center');
  });

  test('sets the same size and weight in the TeX that goes to LaTeX', () => {
    expect(generateLatex(...R, 'notes:', '  - text 1,2 huge bold: ここ').tex).toContain(
      `font=${noteFontTex('huge', true)}`,
    );
  });
});

describe('generateTex の枠 (box)', () => {
  const R = ['parts:', '  R1: resistor 1,1 3,1 10k'];

  // 番地の間隔は 2cm。a1 は (0,0)、c3 は (4,-4)。内側に余白を取って囲む。
  test('draws a frame around the corners it was given', () => {
    const { tex } = generate(...R, 'notes:', '  - box 1,1 3,3');

    expect(tex).toMatch(/\\draw\[circuitnotered, dashed, rounded corners=[\d.]+pt\] \(-0\.7,-4\.7\) rectangle \(4\.7,0\.7\);/);
  });

  test('takes the corners whichever way round they are written', () => {
    const forwards = generate(...R, 'notes:', '  - box 1,1 3,3').tex;
    const backwards = generate(...R, 'notes:', '  - box 3,3 1,1').tex;

    expect(backwards).toBe(forwards);
  });

  test('draws a frame around one cell when both corners are the same', () => {
    const { tex } = generate(...R, 'notes:', '  - box 2,2 2,2');

    expect(tex).toContain('(1.3,-2.7) rectangle (2.7,-1.3)');
  });

  test('declares the colour it uses', () => {
    const { tex } = generate(...R, 'notes:', '  - box 1,1 3,3 green');

    expect(tex).toContain('\\definecolor{circuitnotegreen}{HTML}{2EA043}');
    expect(tex).toContain('\\draw[circuitnotegreen, dashed');
  });

  // 枠には字が無いので、字を差し込む目印の色は要らない。
  test('declares no mark colour when there are no texts', () => {
    const { tex } = generate(...R, 'notes:', '  - box 1,1 3,3');

    expect(tex).not.toContain('circuitnotemark');
  });

  test('draws the same frame in the TeX that goes to LaTeX', () => {
    expect(generateLatex(...R, 'notes:', '  - box 1,1 3,3').tex).toContain('rectangle (4.7,0.7)');
  });

  test('carries the line of the note back for the TeX log', () => {
    const { tex, lineMap } = generate(...R, 'notes:', '  - box 1,1 3,3');
    const at = tex.split('\n').findIndex((line) => line.includes('rounded corners')) + 1;

    expect(lineMap.get(at)).toBe(4);
  });
});

describe('generateTex の指し棒 (arrow)', () => {
  const R = ['parts:', '  R1: resistor 1,1 3,1 10k'];

  test('draws an arrow between two cells', () => {
    const { tex } = generate(...R, 'notes:', '  - arrow 1,3 3,3');

    expect(tex).toContain('\\draw[circuitnotered, -{Stealth[length=3mm, width=3mm]}] (0,-4) -- (4,-4);');
  });

  // 先端の形は増やしたライブラリのもの。要るときだけ書く (約束 6)。
  test('loads the arrow tips only when an arrow is drawn', () => {
    expect(generate(...R, 'notes:', '  - arrow 1,3 3,3').tex).toContain('\\usetikzlibrary{arrows.meta}');
    expect(generate(...R, 'notes:', '  - circle R1').tex).not.toContain('arrows.meta');
  });

  // 部品を指す矢印は、印 (circle) と同じ丸の縁で止める。
  // 真ん中まで伸ばすと先端が記号の下に隠れる。
  test('stops the tip at the edge of the part it points at', () => {
    const { tex } = generate(...R, 'notes:', '  - arrow 2,3 R1');
    const found = /\] \((-?[\d.]+),(-?[\d.]+)\) -- \((-?[\d.]+),(-?[\d.]+)\);/.exec(tex);

    // R1 の真ん中は (2,0)。起点 c2 は (2,-4) なので、まっすぐ上を向く。
    expect(Number(found?.[3])).toBe(2);
    expect(Number(found?.[4])).toBeLessThan(0);
    expect(Number(found?.[4])).toBeGreaterThan(-4);
  });

  test('runs the whole way when both ends are cells', () => {
    const { tex } = generate(...R, 'notes:', '  - arrow 1,3 3,3');

    expect(tex).toContain('(0,-4) -- (4,-4)');
  });

  // 短い矢印で端を削りすぎると、向きが裏返って嘘の図になる。
  test('keeps the arrow pointing the right way when it is short', () => {
    const { tex } = generate(...R, 'notes:', '  - arrow 2,2 R1');
    const found = /\] \((-?[\d.]+),(-?[\d.]+)\) -- \((-?[\d.]+),(-?[\d.]+)\);/.exec(tex);
    const [, x1, y1, x2, y2] = [...(found ?? [])].map(Number);

    // 起点 b2 は (2,-2)、指す先 R1 の真ん中は (2,0)。上を向いたままにする。
    expect(Number(y2)).toBeGreaterThan(Number(y1));
    expect(Number(x1)).toBe(Number(x2));
  });

  test('declares the colour it uses', () => {
    const { tex } = generate(...R, 'notes:', '  - arrow 1,3 3,3 orange');

    expect(tex).toContain('\\definecolor{circuitnoteorange}{HTML}{D29922}');
  });

  test('draws the same arrow in the TeX that goes to LaTeX', () => {
    expect(generateLatex(...R, 'notes:', '  - arrow 1,3 3,3').tex).toContain('-{Stealth[length=3mm, width=3mm]}');
  });

  test('carries the line of the note back for the TeX log', () => {
    const { tex, lineMap } = generate(...R, 'notes:', '  - arrow 1,3 3,3');
    const at = tex.split('\n').findIndex((line) => line.includes('Stealth')) + 1;

    expect(lineMap.get(at)).toBe(4);
  });
});
