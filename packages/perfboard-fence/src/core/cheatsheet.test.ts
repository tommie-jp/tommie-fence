import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { LANGS, LED_COLORS, SHEET_TOP_KEYS, USB_CABLE_TYPE, partSizes, usbKinds, wireColorNames } from 'fence-kit';
import { LABEL_CASES, LABEL_SIDES, LIMITS, STYLE_RANGES, THEME_NAMES } from './limits.ts';
import { DEFAULT_BOARD_SIZE, DEFAULT_H, DEFAULT_MATERIAL, MATERIALS, OFF_BOARD_REACH, SILK_WORDS } from './model/board.ts';
import { catalogBoards } from './model/catalog.ts';
import { parseDevice } from './parser/devices.ts';
import { parseNoteLine } from './parser/notes.ts';
import { parseFence } from './parser/parseFence.ts';
import { EMPTY_STYLE, parseStyle } from './parser/style.ts';
import { ORIENTATIONS } from './parts/orient.ts';
import { isAxial, knownNames, resolveTypeName, variantTable } from './parts/types.ts';
import { landNames, plateNames } from './render/finish.ts';
import { TOP_LEVEL_KEYS } from './types.ts';

/**
 * 早見表は**プロンプトに貼る前提**の 1 枚なので、載っている名前が実装から
 * 遅れていると、そのまま書けないフェンスを書かせることになる。
 * 実装の側の定数と突き合わせて、載せ漏れを落とす (breadboard の同名のテストと同じ役目)。
 *
 * **型番ごとの表 (DIP のピンの名前・3 ピンの穴の順・モジュール) は見ない。**
 * 早見表はそれを写さず、文法リファレンスの表 (`npm run rows` が書き出す) を指しているため。
 */
const CHEATSHEET = readFileSync(fileURLToPath(new URL('../../docs/02-cheatsheet.md', import.meta.url)), 'utf8');
const LINES = CHEATSHEET.split('\n');

/**
 * 見出しの行の番号。**コードブロックの中の `# …` は見出しに数えない**
 * (YAML のコメントが行頭に来る)。
 */
const HEADINGS: readonly number[] = (() => {
  const found: number[] = [];
  let fence: string | null = null;
  LINES.forEach((line, index) => {
    const marker = /^`{3,}/.exec(line)?.[0];
    if (fence === null && marker !== undefined) fence = marker;
    else if (fence !== null && line.trim() === fence) fence = null;
    else if (fence === null && /^#+ /.test(line)) found.push(index);
  });
  return found;
})();

/**
 * 見出し 1 つぶんの本文。**語は置かれた節で確かめる** — `left` や `size` のように
 * 別の節にも出る語を 1 枚まるごとから探すと、載せ漏れを見逃す。
 * 見出しを変えたらここも変える (見つからなければ落ちる)。
 */
function section(heading: string): string {
  const start = HEADINGS.find((index) => LINES[index] === heading);
  if (start === undefined) throw new Error(`早見表に見出しがありません: ${heading}`);
  const level = heading.indexOf(' ');
  const end = HEADINGS.find((index) => index > start && (LINES[index] ?? '').indexOf(' ') <= level);
  return LINES.slice(start + 1, end).join('\n');
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 語として載っているか。`switch` が `switch-nc` に、`seg7` が `seg7x4` に紛れないよう、前後を見る。 */
const named = (name: string, body: string = CHEATSHEET) => (word: string) =>
  expect(new RegExp(`(?<![\\w-])${escaped(word)}(?![\\w-])`).test(body), `${name}: ${word}`).toBe(true);

/** 綴りそのままで載っているか (`title:` や `部品 200 個` のような、字の並び)。 */
const listed = (name: string, body: string = CHEATSHEET) => (text: string) =>
  expect(body, `${name}: ${text}`).toContain(text);

/**
 * 断りの文が挙げる綴り。**書ける語の一覧を外へ出していない所**は、断りの文の
 * 末尾の括弧から拾う (この基板の断りは、書ける綴りを必ず並べる)。
 * 文の形が変わって拾えなくなったら、黙って通さずに落とす。
 */
function offered(message: string): readonly string[] {
  const tail = /\(([^()]*)\)\s*$/.exec(message)?.[1] ?? '';
  const words = tail.match(/[a-z][a-z0-9-]*/g) ?? [];
  if (words.length < 2) throw new Error(`断りの文から綴りを拾えません: ${message}`);
  return words;
}

const refusal = (parsed: { readonly ok: boolean; readonly error?: { readonly message: string } }): string => {
  if (parsed.ok || parsed.error === undefined) throw new Error('断られるはずの綴りが読めました');
  return parsed.error.message;
};

/** フェンス全体を読ませて、その語を含む断りを 1 つ取る。 */
const fenceRefusal = (source: string, part: string): string => {
  const found = parseFence(source).errors.find((error) => error.message.includes(part));
  if (found === undefined) throw new Error(`断りが出ませんでした: ${part}`);
  return found.message;
};

const BOARD = section('## 基板 (`board:`)');
const PARTS = section('## 部品 (`parts:`)');
const NOTES = section('## 注釈 (`notes:`)');
const STYLE = section('## 見た目 (`style:`)');

const ALIASES = knownNames().filter((name) => resolveTypeName(name) !== name);

describe('docs/02-cheatsheet.md', () => {
  test('names every key the fence can carry', () => {
    TOP_LEVEL_KEYS.map((key) => `${key}:`).forEach(listed('最上位のキー'));
    SHEET_TOP_KEYS.map((key) => `${key}:`).forEach(listed('複数の基板のキー', section('## 複数の基板 (`sheets:` / `links:`)')));
    LANGS.forEach(named('lang'));
  });

  test('names every part type that can be drawn', () => {
    const types = section('### 種類');
    knownNames().filter((name) => !ALIASES.includes(name)).forEach(named('部品の種類', types));
    // 数を選ぶ種類は正規表現で読むので、表の外。
    ['dipN', 'sipN'].forEach(named('部品の種類', types));
    named('部品の種類', PARTS)(USB_CABLE_TYPE);
  });

  test('names every shorthand with the type it folds to', () => {
    expect(ALIASES.length).toBeGreaterThan(0);
    ALIASES.map((alias) => `${alias}=${resolveTypeName(alias)}`).forEach(named('略記', section('### 略記 (読んだ直後に正式名へ畳む)')));
  });

  test('names every look on the row of its type', () => {
    const rows = section('### 姿 (`種類/姿`)').split('\n').filter((line) => line.startsWith('| `'));
    for (const [type, looks] of variantTable()) {
      // `dip4`〜`dip40` は 1 行にまとめてある。
      const shown = /^dip\d+$/.test(type) ? 'dipN' : type;
      const row = rows.find((line) => (line.split('|')[1] ?? '').includes(`\`${shown}\``));
      expect(row, `${shown} の姿の行`).toBeDefined();
      looks.map((look) => `\`${look}\``).forEach(listed(`${shown} の姿`, row ?? ''));
    }
  });

  test('names every orientation word', () => {
    ORIENTATIONS.forEach(named('向き', section('### 向き')));
  });

  test('names every LED colour and every axial part', () => {
    Object.keys(LED_COLORS).map((color) => `\`${color}\``).forEach(listed('LED の色', section('### 値と末尾の語')));
    knownNames().filter(isAxial).map((type) => `\`${type}\``).forEach(listed('軸物', section('## 落とし穴')));
  });

  test('names every board it knows, with its holes', () => {
    const rows = BOARD.split('\n').filter((line) => line.startsWith('| `'));
    for (const board of catalogBoards()) {
      const row = rows.find((line) => line.startsWith(`| \`${board.key}\``));
      expect(row, `${board.key} の行`).toBeDefined();
      [`${board.cols}x${board.rows}`, ...board.aliases.map((alias) => `(\`${alias}\`)`)]
        .forEach(listed(board.key, row ?? ''));
    }
  });

  test('names every word and default of board:', () => {
    offered(fenceRefusal('board:\n  nope: 1\n', '知らない board の項目')).map((key) => `${key}:`).forEach(listed('board の項目', BOARD));
    SILK_WORDS.forEach(named('silk', BOARD));
    MATERIALS.forEach(named('material', BOARD));
    plateNames().forEach(named('基板の色', BOARD));
    landNames().forEach(named('ランドの色', BOARD));
    [
      `既定の ${DEFAULT_BOARD_SIZE}`,
      `上限 ${LIMITS.cols}x${LIMITS.rows}`,
      `既定 ${DEFAULT_H}mm`,
      `${DEFAULT_MATERIAL} (既定)`,
    ].forEach(listed('board の既定と上限', BOARD));
    listed('基板の外へ出られる数', section('## 番地'))(`${OFF_BOARD_REACH} つ先`);
  });

  test('names every key of a device and of a USB cable', () => {
    const device = section('### 基板の外の機器 (マップ形式)');
    offered(refusal(parseDevice('X', { type: 'device', nope: 1 }))).map((key) => `\`${key}\``).forEach(listed('機器の項目', device));
    partSizes().forEach(named('size', device));

    const cable = section('### USB ケーブル (マップ形式)');
    const keys = /書ける項目は (.+?) です/.exec(
      fenceRefusal(`board: 25x15\nparts:\n  W1:\n    type: ${USB_CABLE_TYPE}\n    nope: 1\n`, 'USB ケーブルに書ける項目'),
    )?.[1]?.split(', ') ?? [];
    expect(keys.length).toBeGreaterThan(1);
    keys.map((key) => `${key}:`).forEach(listed('USB ケーブルの項目', cable));
    usbKinds().forEach(named('plug', cable));
    partSizes().forEach(named('size', cable));
  });

  test('names every wire colour', () => {
    wireColorNames().forEach(named('配線の色', section('## 配線 (`wires:`)')));
  });

  test('names every word a note can take', () => {
    offered(refusal(parseNoteLine('nope', null))).forEach(named('注釈の印', NOTES));
    offered(refusal(parseNoteLine('text a1 nope', 'x'))).forEach(named('注釈の語', NOTES));
    listed('注釈の字の上限', NOTES)(`${LIMITS.noteLength} 字・${LIMITS.noteLines} 行`);
  });

  test('names every style key, theme and label word', () => {
    Object.keys(EMPTY_STYLE).map((key) => `${key}:`).forEach(listed('style の項目', STYLE));
    const labels = parseStyle({ labels: { nope: 1 } }, null).errors[0]?.message ?? '';
    offered(labels).map((key) => `${key}:`).forEach(listed('labels の項目', STYLE));
    THEME_NAMES.forEach(named('テーマ', STYLE));
    LABEL_CASES.forEach(named('labels の case', STYLE));
    LABEL_SIDES.forEach(named('labels の sides', STYLE));
    listed('幅の範囲', STYLE)(`${STYLE_RANGES.width.min}〜${STYLE_RANGES.width.max}`);
  });

  test('states every limit', () => {
    [
      `基板 ${LIMITS.cols}x${LIMITS.rows}`,
      `部品 ${LIMITS.parts} 個`,
      `配線 ${LIMITS.wires} 本`,
      `\`points:\` ${LIMITS.points} 個`,
      `\`unused:\` ${LIMITS.unused} 個`,
      `\`shorted:\` ${LIMITS.shorted} 個`,
      `ピン ${LIMITS.devicePins} 本`,
      `名前は ${LIMITS.pinNameLength} 字`,
      `注釈 ${LIMITS.notes} 個`,
      `ID ${LIMITS.idLength} 字`,
      // 値と題は 1 つの句で書いてある。どちらかが変わったら、早見表を書き分ける。
      `値・題 ${LIMITS.labelLength} 字`,
      `値・題 ${LIMITS.titleLength} 字`,
    ].forEach(listed('上限', section('## 上限')));
  });
});
