import { afterEach, beforeEach, expect, test } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EMPTY_CARD_TABLE } from 'fence-kit';
import { createKicadFiller, createReportingFiller, fillFromIndex, indexDirectory, indexPath, kicadRefsMissing, openIndex } from './node.ts';

/** 本文が使う、内蔵にも手元の写しにも無い記号を、索引の元のライブラリから足す (CLI・VS Code・MCP)。S 式は手で書く。 */

const pin = '(pin input line (at 0 0 0) (length 2.54) (name "SDA") (number "1"))';
const LIB = `(kicad_symbol_lib (symbol "TMP1" (property "Description" "Sensor") (symbol "TMP1_1_1" ${pin})) (symbol "TMP2" (extends "TMP1")) (symbol "LOGO" (symbol "LOGO_1_1" (circle (center 0 0) (radius 1)))))`;
const FENCE = 'parts:\n  U1: kicad 5,4 My/TMP2\n  U2: kicad 8,4 My/NONE\n  U3: kicad 9,4 Timer/NE555P\n';

let root = '';
const cache = (): string => join(root, 'cache');
const build = (): void => {
  indexDirectory(join(root, 'symbols'), cache());
};
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'part-index-fill-'));
  mkdirSync(join(root, 'symbols'));
  writeFileSync(join(root, 'symbols', 'My.kicad_sym'), LIB);
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

test('足りない参照は、内蔵にも渡された表にも無い物だけ', () => {
  expect(kicadRefsMissing(FENCE, undefined)).toEqual(['My/TMP2', 'My/NONE']);
  expect(kicadRefsMissing(FENCE, { ...EMPTY_CARD_TABLE, kicad: { 'My/TMP2': { text: '' } } })).toEqual(['My/NONE']);
});

test('開いた索引から、記号と親を足す。手元の写しが先', () => {
  build();
  const index = openIndex(cache());
  if (index === null) throw new Error('索引が無い');
  try {
    const { cards, drawn, failed, absent } = fillFromIndex(index, ['My/TMP2', 'My/NONE'], undefined);
    expect(drawn).toEqual(['My/TMP2']);
    expect(failed).toEqual([]);
    expect(absent.map(({ ref }) => ref)).toEqual(['My/NONE']);
    expect(Object.keys(cards?.kicad ?? {}).sort()).toEqual(['My/TMP1', 'My/TMP2']);
    const own = { ...EMPTY_CARD_TABLE, kicad: { 'My/TMP1': { text: '手元の写し' } } };
    expect(fillFromIndex(index, ['My/TMP2'], own).cards?.kicad?.['My/TMP1']?.text).toBe('手元の写し');
    expect(fillFromIndex(index, ['My/NONE'], own).cards).toEqual({ ...own, kicadAbsent: ['My/NONE'] });
    expect(cards?.kicadAbsent).toEqual(['My/NONE']);
    // 写しと見分ける印。親 (`extends`) にも付く。
    expect(Object.values(cards?.kicad ?? {}).map(({ from }) => from)).toEqual(['library', 'library']);
    expect(fillFromIndex(index, ['My/TMP1', 'My/TMP2'], undefined, 1).drawn).toEqual(['My/TMP1']);
  } finally {
    index.close();
  }
});

test('索引が無ければ何もしない。足す物が無ければ索引を開かない', () => {
  const fill = createKicadFiller({ cache: cache() });
  const own = EMPTY_CARD_TABLE;
  expect(fill(FENCE, own)).toEqual({ cards: own, drawn: [], failed: [], absent: [], problem: null });
  // 壊れた索引でも、足す物の無い本文なら触らない。
  mkdirSync(join(cache(), 'kicad'), { recursive: true });
  writeFileSync(indexPath(cache()), '壊れた索引');
  expect(fill('parts:\n  U1: kicad 5,4 Timer/NE555P\n', own).problem).toBeNull();
  expect(fill(FENCE, own).problem).toContain('索引が読めません');
});

test('取り出した記号を覚える。索引を作り直したら、覚えた物を捨てる', () => {
  build();
  const fill = createKicadFiller({ cache: cache() });
  expect(fill(FENCE, undefined).drawn).toEqual(['My/TMP2']);
  // 元のライブラリを消しても、覚えた記号で描ける (索引は開かない)。
  rmSync(join(root, 'symbols'), { recursive: true });
  const again = fill(FENCE, undefined);
  expect(again.drawn).toEqual(['My/TMP2']);
  expect(again.cards?.kicad?.['My/TMP1']?.text).toContain('TMP1');
  expect(again.cards?.kicad?.['My/TMP1']?.from).toBe('library');
  expect(again.cards?.kicadAbsent).toEqual(['My/NONE']);

  // 記号を足して索引を作り直すと、無かった参照も引ける。
  mkdirSync(join(root, 'symbols'));
  writeFileSync(join(root, 'symbols', 'My.kicad_sym'), LIB.replace('(symbol "TMP2"', `(symbol "NONE" (symbol "NONE_1_1" ${pin})) (symbol "TMP2"`));
  build();
  const later = new Date(Date.now() + 5000);
  utimesSync(indexPath(cache()), later, later);
  expect(fill(FENCE, undefined).drawn).toEqual(['My/TMP2', 'My/NONE']);
});

test('CLI の口は、読んだ記号を 1 度だけ言う', () => {
  build();
  const said: string[] = [];
  const fill = createReportingFiller((line) => said.push(line), { cache: cache() });
  expect(Object.keys(fill(FENCE, undefined)?.kicad ?? {})).toContain('My/TMP2');
  fill(FENCE, undefined);
  expect(said).toHaveLength(2);
  expect(said[0]).toContain('My/NONE は、この機械の KiCad のライブラリから引けません');
  expect(said[0]).toContain('part-card search で探し直します');
  expect(said[1]).toContain('My/TMP2 は、この機械の KiCad のライブラリから読みました');
  expect(said[1]).toContain('part-card vendor-kicad');
});

test('ライブラリにあっても描けない記号 (ピンが無い) は、字だけ渡して、読んだとは言わない (わけはコアが言う)', () => {
  build();
  const fill = createKicadFiller({ cache: cache() });
  for (const _ of [1, 2]) {
    const { cards, drawn, absent } = fill('parts:\n  U1: kicad 5,4 My/LOGO\n', undefined);
    expect(Object.keys(cards?.kicad ?? {})).toEqual(['My/LOGO']);
    expect(drawn).toEqual([]);
    expect(absent).toEqual([]);
  }
});
