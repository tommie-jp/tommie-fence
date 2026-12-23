import { describe, expect, test } from 'vitest';
import { extractKicadSymbol, kicadParentOf, scanKicadLibrary } from './library.ts';
import { readKicadSymbol } from './symbol.ts';

/** 単一ファイルのライブラリから記号を逐語で切り出す (52 の docs/197 の段 B4)。入力は手で書いた物。 */

const LIB = `(kicad_symbol_lib
	(version 20251024)
	(generator "hand")
	(symbol "CHILD"
		(extends "BASE")
		(property "Description" "paren ( and \\"quote\\" )")
	)
	(symbol "BASE"
		(symbol "BASE_1_1"
			(pin input line (at 0 0 0) (length 2.54) (name "A") (number "1"))
		)
	)
	(symbol "LOOP" (extends "LOOP"))
	(symbol "ORPHAN" (extends "GONE"))
)
`;

describe('extractKicadSymbol', () => {
  test('記号と親を 1 字も変えずに、1 記号 1 ファイルの形にする', () => {
    const cut = extractKicadSymbol(LIB, 'CHILD');
    if (!cut.ok) throw new Error(cut.error);
    expect(cut.files.map((file) => file.name)).toEqual(['CHILD', 'BASE']);
    expect(cut.files[0]?.text).toBe(`${LIB.slice(0, LIB.indexOf('(symbol "CHILD"'))}${LIB.slice(LIB.indexOf('(symbol "CHILD"'), LIB.indexOf('\n\t(symbol "BASE"'))}\n)\n`);
    const read = readKicadSymbol('CHILD', (name) => cut.files.find((file) => file.name === name)?.text ?? null);
    expect(read.ok && read.value.pins.map((pin) => pin.name)).toEqual(['A']);
  });

  test.each([
    ['NONE', '記号 NONE がありません'], ['ORPHAN', 'ORPHAN の親 GONE がありません'],
    ['LOOP', 'LOOP の extends が深すぎるか、輪になっています'], ['../X', '記号の名前 "../X" は使えません (英数字と _ . + - # だけ)'],
  ])('%s は理由を言って断る', (name, error) => {
    expect(extractKicadSymbol(LIB, name)).toEqual({ ok: false, error });
  });

  test('CRLF のライブラリからも LF で切り出す', () => {
    expect(extractKicadSymbol(LIB.replaceAll('\n', '\r\n'), 'CHILD')).toEqual(extractKicadSymbol(LIB, 'CHILD'));
  });

  test('ライブラリでない字と、途中で切れた字を断る', () => {
    expect(scanKicadLibrary('EESchema-LIBRARY Version 2.4')).toContain('kicad_symbol_lib で始まっていません');
    expect(scanKicadLibrary(LIB.slice(0, -20))).toContain('途中で切れています');
  });

  test('1 記号 1 ファイルの字からも親を読む', () => {
    const cut = extractKicadSymbol(LIB, 'CHILD');
    expect(cut.ok && cut.files.map((file) => kicadParentOf(file.text))).toEqual(['BASE', undefined]);
  });
});
