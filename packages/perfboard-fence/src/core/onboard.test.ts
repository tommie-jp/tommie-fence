import { describe, expect, test } from 'vitest';
import { renderPerfboard } from './index.ts';
import { parseFence } from './parser/parseFence.ts';
import { spellPart } from './write/spellPart.ts';

/**
 * ボードに載った部品 (52 の docs/170。breadboard と同じ決め)。`U1: tang-nano-9k c3` は 1 番が l3、2 番が l4、3 番が l5。
 */
const fence = (...lines: string[]): string => ['board: 40x20', ...lines, ''].join('\n');
const messages = (list: readonly { readonly message: string }[]): string => list.map((one) => one.message).join('\n');
/** 凡例の見本を除いた図 (ボードの LED だけを数える)。 */
const withoutLegend = (svg: string): string => svg.replace(/<g class="led-legend">.*?<\/g>/s, '');

describe('onboard parts of a board on a perfboard', () => {
  test('draws the front parts by default, and only what onboard= names when it is written', () => {
    const plain = renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3'));
    expect(plain.errors).toEqual([]);
    expect(plain.svg).toContain('>S1<');
    expect(plain.svg).not.toContain('TF (裏)');

    const chosen = renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3 onboard=TF'));
    expect(chosen.errors).toEqual([]);
    expect(chosen.svg).toContain('TF (裏)');
    expect(chosen.svg).not.toContain('>S1<');
  });

  test('marks the back slot in the figure language (lang: en, or the lang option)', () => {
    const yaml = renderPerfboard(['lang: en', fence('parts:', '  U1: tang-nano-9k c3 onboard=TF')].join('\n'));
    expect(yaml.errors).toEqual([]);
    expect(yaml.svg).toContain('TF (back)');
    expect(yaml.svg).not.toContain('裏');
    expect(renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3 onboard=TF'), { lang: 'en' }).svg).toContain('TF (back)');
  });

  test('refuses an unknown name with the names it knows', () => {
    expect(messages(renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3 onboard=SD')).errors)).toContain('S1 S2 LED TF none');
  });

  test('tells when a wire ends in the hole of a header pin an onboard part also uses', () => {
    const { errors, notices } = renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3 onboard=none', 'wires:', '  - l5 -- a30 green'));
    expect(errors).toEqual([]);
    expect(messages(notices)).toContain('U1.IO36 はボードに載った TF にもつながっています');
    expect(messages(notices)).not.toContain('U1.IO37');
  });

  test('adds the note of the onboard part: pin 3 (IO75) of the 20K is the BOOT of the BL616', () => {
    // 20K を c3 に置くと、3 番 (IO75) の穴は k5。
    const { errors, notices } = renderPerfboard(fence('parts:', '  U1: tang-nano-20k c3 onboard=none', 'wires:', '  - k5 -- a30 green'));
    expect(errors).toEqual([]);
    expect(messages(notices)).toContain('U1.IO75 はボードに載った UPDATE にもつながっています');
    expect(messages(notices)).toContain('BL616 の起動の切り替え (BOOT)');
  });

  test('keeps onboard= when the part line is written back', () => {
    const part = parseFence(fence('parts:', '  U1: tang-nano-9k c3 onboard=TF')).doc.parts[0];
    expect(part === undefined ? null : spellPart(part)).toBe('U1: tang-nano-9k c3 onboard=TF');
  });

  test('lights the LEDs named in led=, whatever the order of the tags', () => {
    const lamps = (line: string): number => withoutLegend(renderPerfboard(fence('parts:', `  U1: ${line}`)).svg).split('fill="#ffb000"').length - 1;
    expect(lamps('tang-nano-20k c3')).toBe(0);
    expect(lamps('tang-nano-20k c3 led=0,2,3')).toBe(3);
    expect(lamps('tang-nano-20k c3 led=5 onboard=LED')).toBe(1);
  });

  test('refuses led= it cannot draw: unknown numbers, bits, hidden LEDs, boards without LEDs, written twice', () => {
    const errorOf = (line: string): string => messages(renderPerfboard(fence('parts:', `  U1: ${line}`)).errors);
    expect(errorOf('tang-nano-20k c3 led=6')).toContain('0 1 2 3 4 5');
    expect(errorOf('tang-nano-20k c3 led=101100')).toContain('led=0,2,3');
    expect(errorOf('tang-nano-20k c3 led=0 onboard=TF')).toContain('onboard=');
    expect(errorOf('pico2 c3 led=0')).toContain('番号の付いた LED がありません');
    expect(errorOf('tang-nano-20k c3 led=0 led=1')).toContain('2 回');
  });

  test('draws blink= and led=none, and refuses a number in both or a second blink=', () => {
    const draw = (line: string) => renderPerfboard(fence('parts:', `  U1: ${line}`));
    const off = (line: string): number => withoutLegend(draw(line).svg).split('fill="#3d444d"').length - 1;
    expect(off('tang-nano-20k c3 blink=2,3 led=0')).toBe(3);
    expect(off('tang-nano-20k c3 led=none')).toBe(6);
    expect(off('tang-nano-20k c3')).toBe(0);
    expect(messages(draw('tang-nano-20k c3 led=2 blink=2').errors)).toContain('両方');
    expect(messages(draw('tang-nano-20k c3 blink=1 blink=2').errors)).toContain('blink= が 2 回');
    expect(messages(draw('pico2 c3 blink=0').errors)).toContain('番号の付いた LED がありません');
  });

  test('keeps blink= and led=none when the part line is written back', () => {
    for (const line of ['U1: tang-nano-20k c3 led=0,4 blink=2,3', 'U1: tang-nano-20k c3 blink=1', 'U1: tang-nano-20k c3 led=none']) {
      const part = parseFence(fence('parts:', `  ${line}`)).doc.parts[0];
      expect(part === undefined ? null : spellPart(part)).toBe(line);
    }
  });

  test('keeps led= when the part line is written back', () => {
    const part = parseFence(fence('parts:', '  U1: tang-nano-20k c3 led=0,2')).doc.parts[0];
    expect(part === undefined ? null : spellPart(part)).toBe('U1: tang-nano-20k c3 led=0,2');
  });

  test('draws the RGB LED in the colour of rgb=, with a legend that names it in words', () => {
    const draw = (line: string, ...rest: string[]) => renderPerfboard(fence('parts:', `  U1: ${line}`, ...rest));
    const red = draw('tang-nano-20k c3 rgb=red');
    expect(red.errors).toEqual([]);
    expect(withoutLegend(red.svg)).toContain('fill="#ff0000"');
    expect(red.svg).toContain('>RGB LED 赤 (#ff0000)<');
    // rgb= だけの図では、番号の付いた LED を暗く塗らない。
    expect(withoutLegend(red.svg)).not.toContain('fill="#3d444d"');
    expect(red.svg).not.toContain('>消灯<');
    expect(draw('tang-nano-20k c3 rgb=red', 'lang: en').svg).toContain('>RGB LED red (#ff0000)<');
    // 16 進は色あいだけを描き (いちばん大きい成分を 255 に)、凡例には書いた値を出す。
    const dim = draw('tang-nano-20k c3 rgb=#1F0000 led=0');
    expect(dim.errors).toEqual([]);
    expect(withoutLegend(dim.svg)).toContain('fill="#ff0000"');
    expect(dim.svg).toContain('>RGB LED #1f0000<');
    expect(dim.svg).toContain('>点灯<');
    expect(draw('tang-nano-20k c3 rgb=off').svg).toContain('>RGB LED 消灯<');
    expect(draw('tang-nano-20k c3').svg).not.toContain('RGB LED');
  });

  test('refuses rgb= it cannot draw and says what can be written', () => {
    const errorOf = (line: string): string => messages(renderPerfboard(fence('parts:', `  U1: ${line}`)).errors);
    expect(errorOf('tang-nano-20k c3 rgb=lime')).toContain('red green blue yellow cyan magenta white orange');
    expect(errorOf('tang-nano-20k c3 rgb=#fff')).toContain('6 桁の 16 進');
    expect(errorOf('tang-nano-20k c3 rgb=red rgb=blue')).toContain('rgb= が 2 回');
    expect(errorOf('tang-nano-9k c3 rgb=red')).toContain('RGB LED がありません');
    expect(errorOf('tang-nano-20k c3 onboard=S1 rgb=red')).toContain('onboard= に WS2812 を足します');
  });

  test('keeps rgb= when the part line is written back', () => {
    for (const line of ['U1: tang-nano-20k c3 rgb=red', 'U1: tang-nano-20k c3 led=0 blink=1 rgb=#ff8000', 'U1: tang-nano-20k c3 rgb=off']) {
      const part = parseFence(fence('parts:', `  ${line}`)).doc.parts[0];
      expect(part === undefined ? null : spellPart(part)).toBe(line);
    }
  });
});

describe('legend of the LED states', () => {
  const draw = (part: string, ...rest: string[]) => renderPerfboard(fence('parts:', `  U1: ${part}`, ...rest));
  const yOf = (svg: string, text: string): number => Number(new RegExp(`y="([\\d.]+)"[^>]*>${text}<`).exec(svg)?.[1]);
  const heightOf = (svg: string): number => Number(/height="([\d.]+)"/.exec(svg)?.[1]);

  test('appears only when led= or blink= is written, with the states in use', () => {
    expect(draw('tang-nano-20k c3').svg).not.toContain('LED の表示');
    const { svg, errors } = draw('tang-nano-20k c3 blink=0');
    expect(errors).toEqual([]);
    expect(svg).toContain('>点滅<');
    expect(svg).toContain('>消灯<');
    expect(svg).not.toContain('>点灯<');
    expect(draw('tang-nano-20k c3 blink=0', 'lang: en').svg).toContain('>blinking<');
  });

  test('sits between the figure and the parts list, and makes the canvas taller', () => {
    const listed = draw('tang-nano-20k c3 blink=0', 'notes:', '  - parts').svg;
    expect(yOf(listed, 'LED の表示')).toBeLessThan(yOf(listed, '部品'));
    const plain = heightOf(draw('tang-nano-20k c3').svg);
    expect(heightOf(draw('tang-nano-20k c3 blink=0').svg)).toBeGreaterThanOrEqual(plain + 40);
  });
});
