import { describe, expect, test } from 'vitest';
import { renderBreadboard } from './index.ts';
import { parseFence } from './parser/parseFence.ts';
import { spellPart } from './write/spellPart.ts';

/**
 * ボードに載った部品 (52 の docs/170)。Tang Nano のスイッチ・LED・裏の TF の口を目印として描く。
 * 部品の行の `onboard=` で描く物を選び、ヘッダと取り合うピンに線を挿したら知らせる。
 */
const fence = (...lines: string[]): string => ['board: full', ...lines, ''].join('\n');
const messages = (errors: readonly { readonly message: string }[]): string => errors.map((error) => error.message).join('\n');
/** 凡例の見本を除いた図 (ボードの LED だけを数える)。 */
const withoutLegend = (svg: string): string => svg.replace(/<g class="led-legend">.*?<\/g>/s, '');

describe('onboard parts of a board', () => {
  test('draws the front parts by default and leaves the back slot out', () => {
    const { errors, svg } = renderBreadboard(fence('parts:', '  U1: tang-nano-20k @ b5'));
    expect(errors).toEqual([]);
    expect(svg).toContain('>S1<');
    expect(svg).toContain('>WS2812<');
    expect(svg).not.toContain('TF (裏)');
  });

  test('draws only what onboard= names, the back slot included', () => {
    const { errors, svg } = renderBreadboard(fence('parts:', '  U1: tang-nano-9k @ b5 onboard=TF,s1'));
    expect(errors).toEqual([]);
    expect(svg).toContain('TF (裏)');
    expect(svg).toContain('>S1<');
    expect(svg).not.toContain('>S2<');
    expect(renderBreadboard(fence('parts:', '  U1: tang-nano-9k @ b5 onboard=none')).svg).not.toContain('>S1<');
  });

  test('marks the back slot in the figure language (lang: en, or the lang option)', () => {
    const yaml = renderBreadboard(['lang: en', fence('parts:', '  U1: tang-nano-9k @ b5 onboard=TF')].join('\n'));
    expect(yaml.errors).toEqual([]);
    expect(yaml.svg).toContain('TF (back)');
    expect(yaml.svg).not.toContain('裏');
    expect(renderBreadboard(fence('parts:', '  U1: tang-nano-9k @ b5 onboard=TF'), { lang: 'en' }).svg).toContain('TF (back)');
  });

  test('refuses an unknown name with the names it knows, and onboard= on a board without onboard parts', () => {
    const unknown = renderBreadboard(fence('parts:', '  U1: tang-nano-20k @ b5 onboard=SD'));
    expect(messages(unknown.errors)).toContain('S1 S2 LED WS2812 UPDATE TF none');
    expect(messages(renderBreadboard(fence('parts:', '  U1: pico2 @ b5 onboard=LED')).errors)).toContain('オンボードの部品がありません');
    expect(messages(renderBreadboard(fence('parts:', '  U1: tang-nano-9k @ b5 onboard=TF onboard=S1')).errors)).toContain('2 回');
  });

  test('tells when a wire plugs into a header pin that an onboard part also uses, drawn or not', () => {
    const { errors, notices } = renderBreadboard(fence(
      'parts:',
      '  U1: tang-nano-9k @ b5 onboard=none',
      'wires:',
      '  - U1.IO36 -- a40 green',
      '  - j6 -- a45 green',
    ));
    expect(errors).toEqual([]);
    // 名前で書いた IO36 (3 番) と、穴で書いた j6 (1 番は h5 なので、h6 の IO37 と同じ列) の両方を見る。
    expect(messages(notices)).toContain('U1.IO36 はボードに載った TF にもつながっています');
    expect(messages(notices)).toContain('U1.IO37 はボードに載った TF にもつながっています');
    expect(messages(notices)).not.toContain('U1.IO38');
  });

  test('adds the note of the onboard part: pin 3 (IO75) of the 20K is the BOOT of the BL616', () => {
    const { errors, notices } = renderBreadboard(fence('parts:', '  U1: tang-nano-20k @ b5', 'wires:', '  - U1.IO75 -- a40 green'));
    expect(errors).toEqual([]);
    expect(messages(notices)).toContain('U1.IO75 はボードに載った UPDATE にもつながっています');
    expect(messages(notices)).toContain('BL616 の起動の切り替え (BOOT)');
  });

  test('says nothing when no wire touches a shared pin', () => {
    const { errors, notices } = renderBreadboard(fence('parts:', '  U1: tang-nano-9k @ b5', 'wires:', '  - U1.IO25 -- a40 green'));
    expect(errors).toEqual([]);
    expect(notices).toEqual([]);
  });

  test('refuses a wire to an onboard part and says it is only a landmark', () => {
    const { errors } = renderBreadboard(fence('parts:', '  U1: tang-nano-20k @ b5', 'wires:', '  - U1.S1 -- a40 green'));
    expect(messages(errors)).toContain('オンボードの部品');
  });

  test('keeps onboard= when the part line is written back', () => {
    const part = parseFence(fence('parts:', '  U1: tang-nano-9k @ b5 onboard=TF')).doc.parts[0];
    expect(part === undefined ? null : spellPart(part)).toBe('U1: tang-nano-9k @ b5 onboard=TF');
  });

  test('lights the LEDs named in led=, whatever the order of the tags', () => {
    const lamps = (line: string): number => withoutLegend(renderBreadboard(fence('parts:', `  U1: ${line}`)).svg).split('fill="#ffb000"').length - 1;
    expect(lamps('tang-nano-20k @ b5')).toBe(0);
    expect(lamps('tang-nano-20k @ b5 led=0,2,3')).toBe(3);
    expect(lamps('tang-nano-20k @ b5 led=5 onboard=LED')).toBe(1);
  });

  test('refuses led= it cannot draw: unknown numbers, bits, hidden LEDs, boards without LEDs, written twice', () => {
    const errorOf = (line: string): string => messages(renderBreadboard(fence('parts:', `  U1: ${line}`)).errors);
    expect(errorOf('tang-nano-20k @ b5 led=6')).toContain('0 1 2 3 4 5');
    expect(errorOf('tang-nano-20k @ b5 led=101100')).toContain('led=0,2,3');
    expect(errorOf('tang-nano-20k @ b5 led=0 onboard=TF')).toContain('onboard=');
    expect(errorOf('pico2 @ b5 led=0')).toContain('番号の付いた LED がありません');
    expect(errorOf('tang-nano-20k @ b5 led=0 led=1')).toContain('2 回');
  });

  test('draws blink= and led=none, and refuses a number in both or a second blink=', () => {
    const draw = (line: string) => renderBreadboard(fence('parts:', `  U1: ${line}`));
    const off = (line: string): number => withoutLegend(draw(line).svg).split('fill="#3d444d"').length - 1;
    expect(off('tang-nano-20k @ b5 blink=2,3 led=0')).toBe(3);
    expect(off('tang-nano-20k @ b5 led=none')).toBe(6);
    expect(off('tang-nano-20k @ b5')).toBe(0);
    expect(messages(draw('tang-nano-20k @ b5 led=2 blink=2').errors)).toContain('両方');
    expect(messages(draw('tang-nano-20k @ b5 blink=1 blink=2').errors)).toContain('blink= が 2 回');
    expect(messages(draw('pico2 @ b5 blink=0').errors)).toContain('番号の付いた LED がありません');
  });

  test('keeps blink= and led=none when the part line is written back', () => {
    for (const line of ['U1: tang-nano-20k @ b5 led=0,4 blink=2,3', 'U1: tang-nano-20k @ b5 blink=1', 'U1: tang-nano-20k @ b5 led=none']) {
      const part = parseFence(fence('parts:', `  ${line}`)).doc.parts[0];
      expect(part === undefined ? null : spellPart(part)).toBe(line);
    }
  });

  test('keeps led= when the part line is written back', () => {
    const part = parseFence(fence('parts:', '  U1: tang-nano-20k @ b5 led=0,2')).doc.parts[0];
    expect(part === undefined ? null : spellPart(part)).toBe('U1: tang-nano-20k @ b5 led=0,2');
  });

  test('draws the RGB LED in the colour of rgb=, with a legend that names it in words', () => {
    const draw = (line: string, ...rest: string[]) => renderBreadboard(fence('parts:', `  U1: ${line}`, ...rest));
    const red = draw('tang-nano-20k @ b5 rgb=red');
    expect(red.errors).toEqual([]);
    expect(withoutLegend(red.svg)).toContain('fill="#ff0000"');
    expect(red.svg).toContain('>RGB LED 赤 (#ff0000)<');
    // rgb= だけの図では、番号の付いた LED を暗く塗らない。
    expect(withoutLegend(red.svg)).not.toContain('fill="#3d444d"');
    expect(red.svg).not.toContain('>消灯<');
    expect(draw('tang-nano-20k @ b5 rgb=red', 'lang: en').svg).toContain('>RGB LED red (#ff0000)<');
    // 16 進は色あいだけを描き (いちばん大きい成分を 255 に)、凡例には書いた値を出す。
    const dim = draw('tang-nano-20k @ b5 rgb=#1F0000 led=0');
    expect(dim.errors).toEqual([]);
    expect(withoutLegend(dim.svg)).toContain('fill="#ff0000"');
    expect(dim.svg).toContain('>RGB LED #1f0000<');
    expect(dim.svg).toContain('>点灯<');
    expect(draw('tang-nano-20k @ b5 rgb=off').svg).toContain('>RGB LED 消灯<');
    expect(draw('tang-nano-20k @ b5').svg).not.toContain('RGB LED');
  });

  test('refuses rgb= it cannot draw and says what can be written', () => {
    const errorOf = (line: string): string => messages(renderBreadboard(fence('parts:', `  U1: ${line}`)).errors);
    expect(errorOf('tang-nano-20k @ b5 rgb=lime')).toContain('red green blue yellow cyan magenta white orange');
    expect(errorOf('tang-nano-20k @ b5 rgb=#fff')).toContain('6 桁の 16 進');
    expect(errorOf('tang-nano-20k @ b5 rgb=red rgb=blue')).toContain('rgb= が 2 回');
    expect(errorOf('tang-nano-9k @ b5 rgb=red')).toContain('RGB LED がありません');
    expect(errorOf('tang-nano-20k @ b5 onboard=S1 rgb=red')).toContain('onboard= に WS2812 を足します');
  });

  test('keeps rgb= when the part line is written back', () => {
    for (const line of ['U1: tang-nano-20k @ b5 rgb=red', 'U1: tang-nano-20k @ b5 led=0 blink=1 rgb=#ff8000', 'U1: tang-nano-20k @ b5 rgb=off']) {
      const part = parseFence(fence('parts:', `  ${line}`)).doc.parts[0];
      expect(part === undefined ? null : spellPart(part)).toBe(line);
    }
  });
});

describe('legend of the LED states', () => {
  const draw = (part: string, ...rest: string[]) => renderBreadboard(fence('parts:', `  U1: ${part}`, ...rest));
  const yOf = (svg: string, text: string): number => Number(new RegExp(`y="([\\d.]+)"[^>]*>${text}<`).exec(svg)?.[1]);
  const heightOf = (svg: string): number => Number(/height="([\d.]+)"/.exec(svg)?.[1]);

  test('appears only when led= or blink= is written, with the states in use', () => {
    expect(draw('tang-nano-20k @ b5').svg).not.toContain('LED の表示');
    const { svg, errors } = draw('tang-nano-20k @ b5 blink=0');
    expect(errors).toEqual([]);
    expect(svg).toContain('>点滅<');
    expect(svg).toContain('>消灯<');
    expect(svg).not.toContain('>点灯<');
    expect(draw('tang-nano-20k @ b5 blink=0', 'lang: en').svg).toContain('>blinking<');
  });

  test('sits between the figure and the parts list, and makes the canvas taller', () => {
    const listed = draw('tang-nano-20k @ b5 blink=0').svg;
    expect(yOf(listed, 'LED の表示')).toBeLessThan(yOf(listed, '部品'));
    // 部品欄を消しても凡例は残る。
    const alone = draw('tang-nano-20k @ b5 blink=0', 'parts-list: none').svg;
    expect(alone).toContain('>LED の表示<');
    expect(alone).not.toContain('>部品<');
    const plain = heightOf(draw('tang-nano-20k @ b5').svg);
    expect(heightOf(draw('tang-nano-20k @ b5 blink=0').svg)).toBeGreaterThanOrEqual(plain + 40);
  });
});
