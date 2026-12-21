import { describe, expect, test } from 'vitest';
import { readLedStates } from './boardLit.ts';
import { readRgbColour, RGB_NAMES, rgbInk, rgbLabel } from './boardRgb.ts';

describe('readRgbColour', () => {
  test('reads the eight colour names, ignoring case', () => {
    expect(RGB_NAMES).toEqual(['red', 'green', 'blue', 'yellow', 'cyan', 'magenta', 'white', 'orange']);
    expect(readRgbColour('red')).toEqual({ ok: true, rgb: { colour: '#ff0000', name: 'red', written: 'red' } });
    expect(readRgbColour('Orange')).toEqual({ ok: true, rgb: { colour: '#ff8000', name: 'orange', written: 'orange' } });
  });

  test('stretches a hex colour so its largest channel is 255 (the figure shows the hue, not the brightness)', () => {
    expect(readRgbColour('#1f0000')).toEqual({ ok: true, rgb: { colour: '#ff0000', name: null, written: '#1f0000' } });
    expect(readRgbColour('#FF8000')).toEqual({ ok: true, rgb: { colour: '#ff8000', name: null, written: '#ff8000' } });
    expect(readRgbColour('#101010')).toEqual({ ok: true, rgb: { colour: '#ffffff', name: null, written: '#101010' } });
  });

  test('reads off and #000000 as an unlit LED', () => {
    expect(readRgbColour('off')).toEqual({ ok: true, rgb: { colour: null, name: null, written: 'off' } });
    expect(readRgbColour('#000000')).toEqual({ ok: true, rgb: { colour: null, name: null, written: '#000000' } });
  });

  test('refuses anything else and lists what can be written', () => {
    for (const written of ['', 'lime', '#fff', 'ff0000', '#ff00000', '#gg0000', 'red,blue']) {
      const read = readRgbColour(written);
      expect(read.ok, written).toBe(false);
      if (!read.ok) expect(read.message).toContain('red green blue yellow cyan magenta white orange');
    }
  });
});

describe('rgbInk', () => {
  test('keeps the lamp in the written hue and lightens the rays and the rim', () => {
    expect(rgbInk('#0000ff')).toEqual({ lamp: '#0000ff', ray: '#5959ff', rim: '#bfbfff' });
    expect(rgbInk('#ffffff')).toEqual({ lamp: '#ffffff', ray: '#ffffff', rim: '#ffffff' });
  });
});

describe('rgbLabel', () => {
  test('names the colour in words so the figure does not rely on colour alone', () => {
    expect(rgbLabel({ colour: '#ff0000', name: 'red', written: 'red' }, 'ja')).toBe('RGB LED 赤 (#ff0000)');
    expect(rgbLabel({ colour: '#ff0000', name: 'red', written: 'red' }, 'en')).toBe('RGB LED red (#ff0000)');
    expect(rgbLabel({ colour: '#ff0000', name: null, written: '#1f0000' }, 'ja')).toBe('RGB LED #1f0000');
    expect(rgbLabel({ colour: null, name: null, written: 'off' }, 'ja')).toBe('RGB LED 消灯');
    expect(rgbLabel({ colour: null, name: null, written: 'off' }, 'en')).toBe('RGB LED off');
  });
});

describe('readLedStates with rgb=', () => {
  test('reads rgb= on its own and leaves the numbered LEDs unstated', () => {
    expect(readLedStates('tang-nano-20k', { rgb: 'red' }, null)).toEqual({
      ok: true, leds: { lit: [], blink: [], unstated: true, rgb: { colour: '#ff0000', name: 'red', written: 'red' } },
    });
  });

  test('reads rgb= next to led= and blink=', () => {
    expect(readLedStates('tang-nano-20k', { led: '0', blink: '2', rgb: 'off' }, null)).toEqual({
      ok: true, leds: { lit: [0], blink: [2], rgb: { colour: null, name: null, written: 'off' } },
    });
  });

  test('leaves led= alone when rgb= is not written', () => {
    expect(readLedStates('tang-nano-20k', { led: '0,4' }, null)).toEqual({ ok: true, leds: { lit: [0, 4], blink: [] } });
  });

  test('refuses rgb= on a board without an RGB LED', () => {
    const read = readLedStates('tang-nano-9k', { rgb: 'red' }, null);
    expect(read).toMatchObject({ ok: false, token: 'red' });
    if (!read.ok) expect(read.message).toContain('tang-nano-9k には RGB LED がありません');
  });

  test('refuses rgb= when onboard= leaves the RGB LED out', () => {
    const read = readLedStates('tang-nano-20k', { rgb: 'red' }, ['S1', 'LED']);
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.message).toContain('onboard= に WS2812 を足します');
    expect(readLedStates('tang-nano-20k', { rgb: 'red' }, ['WS2812']).ok).toBe(true);
  });

  test('passes on the message for a colour it cannot read', () => {
    const read = readLedStates('tang-nano-20k', { rgb: 'lime' }, null);
    expect(read).toMatchObject({ ok: false, token: 'lime' });
  });
});
