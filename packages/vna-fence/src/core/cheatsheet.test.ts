import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { LANGS, OUTSIDE_LIMITS, extractFences, formatHertzShort, wireColorNames } from 'fence-kit';
import { LIMITS, MEASURED_LABEL, STYLE_RANGES, THEME_NAMES } from './limits.ts';
import { DEFAULT_DEVICE, DEVICES, DEVICE_NAMES } from './model/device.ts';
import { DEFAULT_POINTS } from './model/sweep.ts';
import { PARASITES } from './parser/dut.ts';
import { DEFAULT_TRACES } from './parser/parseFence.ts';
import { EMPTY_STYLE } from './parser/style.ts';
import { DEFAULT_VF, SCALE_FORMS } from './parser/traces.ts';
import { FORMATS, THROUGH_FORMATS, TOP_LEVEL_KEYS } from './types.ts';
import { extractVnaFences, renderVna } from './index.ts';

/**
 * 早見表は**プロンプトに貼る前提**の 1 枚なので、載っている名前が実装から
 * 遅れていると、そのまま書けないフェンスを書かせることになる。
 * 実装の側の定数と突き合わせて載せ漏れを落とし、載せた例が読めることを見る
 * (scope-fence・spectrum-fence の cheatsheet.test.ts と同じ立て付け)。
 */
const CHEATSHEET = readFileSync(fileURLToPath(new URL('../../docs/02-cheatsheet.md', import.meta.url)), 'utf8');

/**
 * 語は `` `語` `` と**両側を閉じた形**で載っていること。vna は 1 字の語 (`r` `x` `z`) や
 * 短い語 (`cp` `rp` `h4`) が多く、頭だけ見ると別の語 (`rp` に対する `r`) で通ってしまう。
 */
const listed = (name: string) => (text: string) => expect(CHEATSHEET, `${name}: ${text}`).toContain(`\`${text}\``);
/** キーは `キー:` の形で載っていること。 */
const keyListed = (key: string) => expect(CHEATSHEET, `最上位のキー: ${key}`).toContain(`${key}:`);
/** 文や数がそのまま載っていること。 */
const stated = (name: string) => (text: string) => expect(CHEATSHEET, `${name}: ${text}`).toContain(text);

/** 「かたち」の ````text の中の ```vna と、```yaml の例の全部。 */
const examples = (): readonly string[] => [
  ...extractFences(CHEATSHEET, 'text').flatMap((block) => extractVnaFences(block.source).map((fence) => fence.source)),
  ...extractFences(CHEATSHEET, 'yaml').map((block) => block.source),
];

describe('docs/02-cheatsheet.md', () => {
  test('names every key the fence can carry', () => {
    TOP_LEVEL_KEYS.forEach(keyListed);
  });

  test('names every device with its range, and says which one is the default', () => {
    DEVICE_NAMES.forEach(listed('機種'));
    for (const { label, min, max } of Object.values(DEVICES)) {
      stated('機種の名前と範囲')(`${label} | ${formatHertzShort(min)}〜${formatHertzShort(max)}`);
    }
    stated('既定の機種')(`\`${DEFAULT_DEVICE}\` (既定)`);
    stated('点数の既定')(`点数を省くと ${DEFAULT_POINTS}`);
  });

  test('names every model word and parasitic', () => {
    // 置き方・素子・終わりの語は parser/dut.ts の中で字のまま比べている (定数が無い) ので、ここに並べる。
    ['series', 'shunt', 'R', 'L', 'C', 'line', 'open', 'short', 'vf'].forEach(listed('dut: の語'));
    PARASITES.forEach(listed('寄生分'));
  });

  test('names every trace format, the default traces and the scale forms', () => {
    ['S11', 'S21'].forEach(listed('S パラメータ'));
    FORMATS.forEach(listed('形式'));
    // S21 で描ける形式は 1 か所に並べてあること (残りは S11 だけ)。
    stated('S21 の形式')(THROUGH_FORMATS.map((format) => `\`${format}\``).join(' '));
    DEFAULT_TRACES.map((trace) => `${trace.param} ${trace.format}`).forEach(listed('既定のトレース'));
    // 尺度を書ける形式は、実装がエラー文に出す例と同じ綴りで載っていること。
    Object.values(SCALE_FORMS).map((form) => form.example).forEach(listed('尺度の例'));
    listed('TDR の速度係数')(`S11 tdr vf ${DEFAULT_VF}`);
    listed('位相の中心')('at');
  });

  test('names every note form, value unit and colour', () => {
    // 注釈の種類と値の単位も parser/notes.ts の中の字と正規表現なので、ここに並べる。
    ['- band ', '- mark ', '- text ', '- source', 'text below', 'text above'].forEach(stated('注釈の形'));
    ['-20dB', '45deg', '45°', '1.2ns', '50Ω', '50ohm'].forEach(listed('値の単位'));
    wireColorNames().forEach(listed('画面の外の字の色'));
    listed('画面の外の字の語')('bold');
  });

  test('names every style key, theme and language', () => {
    Object.keys(EMPTY_STYLE).forEach(listed('style の項目'));
    THEME_NAMES.forEach(listed('テーマ'));
    LANGS.forEach(listed('lang'));
    stated('width の範囲')(`${STYLE_RANGES.width.min}〜${STYLE_RANGES.width.max}`);
  });

  test('states the limits the implementation enforces', () => {
    const limits = CHEATSHEET.slice(CHEATSHEET.indexOf('\n## 上限\n'));
    const inLimits = (name: string, text: string) => expect(limits, `${name}: ${text}`).toContain(text);
    inLimits('掃引の点', `${LIMITS.points.min}〜${LIMITS.points.max}`);
    inLimits('掃引の上の端', formatHertzShort(LIMITS.frequencyMax));
    inLimits('トレース', `${LIMITS.traces} 本`);
    inLimits('マーカー', `${LIMITS.markers} つ`);
    inLimits('dut: の素子', `${LIMITS.dutElements} 個`);
    inLimits('data: の大きさ', `${LIMITS.dataBytes / 1e6} MB・${LIMITS.dataPoints} 点`);
    inLimits('data: の凡例の名前', `${LIMITS.dataLabel} 字`);
    inLimits('注釈の数', `${LIMITS.notes} 個`);
    inLimits('注釈の字', `${LIMITS.noteLength} 字`);
    inLimits('画面の外の字', `${OUTSIDE_LIMITS.length} 字・${OUTSIDE_LIMITS.lines} 行`);
    inLimits('題', `${LIMITS.titleLength} 字`);
    stated('data: の既定の名前')(MEASURED_LABEL);
  });

  test('has examples to read', () => {
    expect(examples().length).toBeGreaterThan(3);
  });

  test.each(examples().map((source, index) => [index + 1, source] as const))('example %i reads without an error', (_, source) => {
    expect(renderVna(source).errors).toEqual([]);
  });

  test.each(examples().map((source, index) => [index + 1, source] as const))('example %i says nothing else either', (_, source) => {
    // 早見表の例はお知らせも出さない (見本がお知らせを出していると、それが正しい書き方に見える)。
    // 残してよいのは 2 つ: `data:` はここでは読む口を渡していないので読めず、`expect:` で承知した物は想定どおり。
    const said = renderVna(source).notices
      .filter((notice) => notice.expected === undefined)
      .map((notice) => notice.message)
      .filter((message) => !message.startsWith('この宿主では '));
    expect(said).toEqual([]);
  });
});
