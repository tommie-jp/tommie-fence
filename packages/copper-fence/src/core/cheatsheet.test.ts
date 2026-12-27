import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from 'yaml';
import { SHEET_TOP_KEYS, extractFences, wireColorNames } from 'fence-kit';
import { HAND_CUT, LIMITS, STYLE_RANGES, THEME_NAMES } from './limits.ts';
import { DEFAULT_CUT, DEFAULT_ER, DEFAULT_GROUND, DEFAULT_H, DEFAULT_SIZE, GROUNDS } from './model/board.ts';
import { F_MAX, F_MIN, formatHertz } from './model/microstrip.ts';
import { COPPER_KINDS, DEFAULT_DRILL, DEFAULT_PAD } from './parser/copper.ts';
import { KEYS as DEVICE_KEYS } from './parser/devices.ts';
import { NOTE_KINDS } from './parser/notes.ts';
import { isOrientWord } from './parser/orient.ts';
import { BOARD_KEYS } from './parser/parseFence.ts';
import { parsePartLine } from './parser/parts.ts';
import { EMPTY_STYLE } from './parser/style.ts';
import { ALIASES, LEADED_LOOKS, SMA_LOOKS, isMulti, multiLooks, multiPins, smdKeys, typeNames } from './parts/catalog.ts';
import { TOP_LEVEL_KEYS } from './types.ts';
import { extractCopperFences, renderCopper } from './index.ts';

/**
 * 早見表は**プロンプトに貼る前提**の 1 枚なので、載っている名前が実装から
 * 遅れていると、そのまま書けないフェンスを書かせることになる。
 * 実装の側の定数と突き合わせて載せ漏れを落とし、載せた例が読めることを見る
 * (breadboard-fence・logic-fence の cheatsheet.test.ts と同じ作り)。
 */
const CHEATSHEET = readFileSync(fileURLToPath(new URL('../../docs/02-cheatsheet.md', import.meta.url)), 'utf8');
const LINES = CHEATSHEET.split('\n');

/** 早見表に出てくる語。**語の単位で見る** (`led` が別の語の中で見つかって通らないように)。 */
const wordsOf = (text: string): Set<string> => new Set(text.split(/[^A-Za-z0-9_-]+/));
const WORDS = wordsOf(CHEATSHEET);

const listed = (name: string) => (word: string) => expect(WORDS.has(word), `${name}: ${word}`).toBe(true);
/** キーは `` `キー:` `` の形で載っていること。 */
const keyListed = (name: string) => (key: string) => expect(CHEATSHEET, `${name}: ${key}`).toContain(`\`${key}:\``);
const said = (what: string, text: string) => expect(CHEATSHEET, what).toContain(text);

/** 「かたち」の ````text の中の ```copper。 */
const SHAPE = extractFences(CHEATSHEET, 'text').flatMap((block) => extractCopperFences(block.source).map((fence) => fence.source));
/** 「かたち」と、```yaml の例の全部。**どれもそのまま 1 つのフェンスとして読める**。 */
const EXAMPLES: readonly string[] = [...SHAPE, ...extractFences(CHEATSHEET, 'yaml').map((block) => block.source)];
const numbered = EXAMPLES.map((source, index) => [index + 1, source] as const);

type Sheet = Record<string, unknown>;
const isMap = (value: unknown): value is Sheet => typeof value === 'object' && value !== null && !Array.isArray(value);
/** 例を YAML として読んだもの。`sheets:` の例は枚も 1 つずつ並べる。 */
const SHEETS: readonly Sheet[] = EXAMPLES.flatMap((source) => {
  const doc: unknown = parse(source);
  if (!isMap(doc)) return [];
  return [doc, ...(Array.isArray(doc.sheets) ? doc.sheets.filter(isMap) : [])];
});
/** 例のどこかでマップに書かれた項目の名前 (`board:` `style:` と、入れ子の機器)。 */
const mapKeys = (pick: (sheet: Sheet) => readonly unknown[]): string[] =>
  [...new Set(SHEETS.flatMap(pick).filter(isMap).flatMap((map) => Object.keys(map)))].sort();
const sorted = (names: readonly string[]): string[] => [...names].sort();

describe('docs/02-cheatsheet.md', () => {
  test('names every key the fence can carry', () => {
    TOP_LEVEL_KEYS.forEach(keyListed('最上位のキー'));
    SHEET_TOP_KEYS.forEach(keyListed('sheets: の図の外側のキー'));
    // 「かたち」は、承知 (`expect:`) と意図したつながり (`nets:`) を除く全部のキーを 1 度ずつ見せる。
    expect(sorted([...Object.keys(parse(SHAPE[0] ?? '') as Sheet), 'expect', 'nets'])).toEqual(sorted(TOP_LEVEL_KEYS));
  });

  test('shows every board item, ground and default', () => {
    expect(mapKeys((sheet) => [sheet.board])).toEqual(sorted(BOARD_KEYS));
    GROUNDS.forEach((ground) => said(`地の在りか: ${ground}`, `\`${ground}\``));
    said('既定の大きさ', `既定 ${DEFAULT_SIZE}`);
    said('既定の厚さ', `既定 ${DEFAULT_H}mm`);
    said('既定の比誘電率', `既定 ${DEFAULT_ER}`);
    said('既定の地', `${DEFAULT_GROUND} (既定)`);
    said('既定の溝', `既定 ${DEFAULT_CUT}mm`);
  });

  test('names every copper shape and its default', () => {
    COPPER_KINDS.forEach((kind) => said(`銅の形: ${kind}`, `| \`${kind}\` |`));
    said('島の既定の大きさ', `既定は ${DEFAULT_PAD}x${DEFAULT_PAD}mm`);
    said('via の既定の径', `既定は ${DEFAULT_DRILL}mm`);
  });

  test('names every part type and look', () => {
    typeNames().forEach(listed('部品の種類'));
    (['chip', 'leaded', 'sot'] as const).flatMap(smdKeys).forEach(listed('面実装の姿'));
    SMA_LOOKS.forEach(listed('SMA の姿'));
    for (const [type, looks] of Object.entries(LEADED_LOOKS)) {
      // 姿は種類と同じ行に載っていること (`capacitor/ceramic film …`)。
      const line = LINES.find((text) => [type, ...looks].every((word) => wordsOf(text).has(word)));
      expect(line, `${type} の姿: ${looks.join(' ')}`).toBeDefined();
    }
  });

  test('names every multi pin part with its looks and the order of its pins', () => {
    const multi = typeNames().filter(isMulti);
    expect(multi.length).toBeGreaterThan(0);
    for (const type of multi) {
      said(`${type} のピンの順`, `${type} (${multiPins(type).join(' ')}`);
      multiLooks(type).forEach(listed(`${type} の姿`));
    }
  });

  test('names every shorthand', () => {
    for (const [alias, name] of Object.entries(ALIASES)) {
      // `r=resistor` `q=tr=transistor` の形。1 字の略記が本文の別の字で通らないように `=` まで見る。
      expect(CHEATSHEET, `略記: ${alias}`).toMatch(new RegExp(`(?:^|[\\s=])${alias}=`, 'm'));
      said(`略記の先: ${name}`, name);
    }
  });

  test('names every side and every word that turns a part', () => {
    for (const side of ['left', 'right', 'top', 'bottom']) {
      expect(parsePartLine('J1', `sma ${side} 10`).ok, `辺: ${side}`).toBe(true);
      listed('辺')(side);
    }
    for (const word of ['r90', 'r180', 'r270', 'mirror']) {
      expect(isOrientWord(word), `向き: ${word}`).toBe(true);
      listed('向き')(word);
    }
  });

  test('reads every part line in the table of placements', () => {
    const rows = LINES.filter((line) => line.startsWith('|')).flatMap((line) => [...line.matchAll(/`([A-Z]\w*): ([^`]+)`/g)]);
    expect(rows.length).toBeGreaterThan(4);
    for (const [, id = '', text = ''] of rows) expect(parsePartLine(id, text).ok, `${id}: ${text}`).toBe(true);
  });

  test('shows every item of a device off the board', () => {
    expect(mapKeys((sheet) => (isMap(sheet.parts) ? Object.values(sheet.parts) : []))).toEqual(sorted(DEVICE_KEYS));
  });

  test('names every wire colour', () => {
    wireColorNames().forEach(listed('配線の色'));
  });

  test('shows every kind of note', () => {
    const kinds = SHEETS.flatMap((sheet) => (Array.isArray(sheet.notes) ? sheet.notes : []))
      .map((note: unknown) => (isMap(note) ? Object.keys(note)[0] ?? '' : String(note)).split(' ')[0] ?? '');
    expect(sorted([...new Set(kinds)])).toEqual(sorted(NOTE_KINDS));
  });

  test('shows every style key and names every theme', () => {
    expect(mapKeys((sheet) => [sheet.style])).toEqual(sorted(Object.keys(EMPTY_STYLE)));
    THEME_NAMES.forEach(listed('テーマ'));
    said('width の範囲', `${STYLE_RANGES.width.min}〜${STYLE_RANGES.width.max}`);
  });

  test('gives the limits the implementation has', () => {
    said('基板の辺', `${LIMITS.boardMin}〜${LIMITS.boardMax}mm`);
    said('基材の厚さ', `${LIMITS.hMin}〜${LIMITS.hMax}mm`);
    said('比誘電率', `${LIMITS.erMin}〜${LIMITS.erMax}`);
    said('幅・溝・大きさ', `${LIMITS.sizeMin}〜${LIMITS.sizeMax}mm`);
    said('周波数', `${formatHertz(F_MIN)}〜${formatHertz(F_MAX)}`);
    said('線路の点', `2〜${LIMITS.polylinePoints}`);
    said('箱のピン', `1〜${LIMITS.boxPins} 本`);
    said('機器のピン', `${LIMITS.pinNameLength} 字・${LIMITS.devicePins} 本まで`);
    said('基板の外', `${LIMITS.offBoard}mm まで`);
    said('機器の中心', `${LIMITS.offDevice}mm まで`);
    said('名前の長さ', `${LIMITS.idLength} 字まで`);
    said('値の長さ', `${LIMITS.labelLength} 字まで`);
    said('注釈の字', `${LIMITS.noteLength} 字・${LIMITS.noteLines} 行まで`);
    said('手で切れる細さ', `${HAND_CUT}mm 未満`);
    said(
      '数の上限',
      `形 ${LIMITS.copper}・部品 ${LIMITS.parts}・基板の外の機器 ${LIMITS.devices}・配線 ${LIMITS.wires}・注釈 ${LIMITS.notes}`,
    );
  });

  test('has examples to read', () => {
    expect(SHAPE).toHaveLength(1);
    expect(EXAMPLES.length).toBeGreaterThan(5);
  });

  test.each(numbered)('example %i reads without an error', (_, source) => {
    expect(renderCopper(source).errors).toEqual([]);
  });

  test.each(numbered)('example %i says nothing else either', (_, source) => {
    // 早見表の例はお知らせも ERC も出さない (見本が何か言われていると、それが正しい書き方に見える)。
    const { notices, erc } = renderCopper(source);
    expect([...notices, ...erc]).toEqual([]);
  });

  test('prints the netlist that check gives for the first example', () => {
    const netlist = renderCopper(SHAPE[0] ?? '').netlist.map((net) => `${net.name} : ${net.refs.join(', ')}`);
    expect(netlist.length).toBeGreaterThan(0);
    const printed = extractFences(CHEATSHEET, 'text').map((block) => block.source.trim().split('\n').map((line) => line.replace(/\s+:\s+/, ' : ')));
    expect(printed).toContainEqual(netlist);
  });

  test('the expect: example really takes the notice it names', () => {
    const block = extractFences(CHEATSHEET, 'text').map((one) => one.source).find((source) => source.startsWith('expect:'));
    expect(block).toBeDefined();
    const thin = `board: 40x20mm\ncopper:\n  L1: line 0,10 40,10 0.2mm\n${block ?? ''}`;
    const { errors, notices, erc } = renderCopper(thin);
    expect(errors).toEqual([]);
    expect(notices).toEqual([]);
    expect(erc.length).toBeGreaterThan(0);
    for (const one of erc) expect(one.expected, one.message).toBeDefined();
  });
});
