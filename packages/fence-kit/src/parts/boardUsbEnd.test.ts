import { describe, expect, test } from 'vitest';
import { boardChip, boardUsbPort } from './boardChip.ts';
import { boardBox } from './boardBox.ts';
import { lookupBoardPart } from './boards.ts';
import type { BoardPart } from './boards.ts';
import type { ChipPoint } from './chips.ts';

/** USB の口が 1 番ピンと反対の端にあるボード (部品カードの `usb-end: far`)。番号は資料のヘッダの順のまま。 */

const PITCH = 20;

const board = (name: string): BoardPart => {
  const found = lookupBoardPart(name);
  if (found === null) throw new Error(`${name} が表に無い`);
  return found;
};

/** 2 列のヘッダ。1 番は (0, 0)、1 列目を x の向きへ進み、折り返して 2 列目を戻る。 */
const header = ({ pins, rowSpan }: BoardPart): readonly ChipPoint[] => {
  const perRow = pins.length / 2;
  return [
    ...Array.from({ length: perRow }, (_, index) => ({ x: index * PITCH, y: 0 })),
    ...Array.from({ length: perRow }, (_, index) => ({ x: (perRow - 1 - index) * PITCH, y: rowSpan * PITCH })),
  ];
};

/** 資料の番号 (1 から) で引いたピンの名前。 */
const pinsAt = (name: string, ...numbers: readonly number[]): readonly (string | undefined)[] =>
  numbers.map((number) => board(name).pins[number - 1]);

const FAR = ['arduino-nano', 'esp32-devkitc', 'esp32-s3-devkitc-1'] as const;

describe('ピンの並び', () => {
  test('keeps the pin numbers of the Arduino Nano manual, with the analog pins from A0 next to AREF', () => {
    expect(board('arduino-nano')).toMatchObject({ rowSpan: 6, usb: 'mini-b', chip: 'ATmega328P', wireless: false });
    expect(pinsAt('arduino-nano', 1, 15, 16, 17, 18, 19, 26, 27, 30))
      .toEqual(['TX1', 'D12', 'D13', '3V3', 'AREF', 'A0', 'A7', '5V', 'VIN']);
  });

  test('numbers the ESP32-DevKitC J2 from 1 to 19 and J3 back from 38 to 20', () => {
    expect(board('esp32-devkitc')).toMatchObject({ rowSpan: 10, wireless: true });
    expect(pinsAt('esp32-devkitc', 1, 19, 20, 25, 38)).toEqual(['3V3', '5V', 'CLK', 'IO0', 'GND38']);
  });

  test('numbers the ESP32-S3-DevKitC-1 J1 from 1 to 22 and J3 back from 44 to 23', () => {
    expect(board('esp32-s3-devkitc-1')).toMatchObject({ rowSpan: 9, wireless: true });
    expect(pinsAt('esp32-s3-devkitc-1', 1, 4, 21, 22, 23, 31, 43)).toEqual(['3V3_1', 'IO4', '5V', 'GND22', 'GND23', 'IO0', 'TX']);
  });

  test.each([['arduino-nano', 30], ['esp32-devkitc', 38], ['esp32-s3-devkitc-1', 44]] as const)('names all pins of %s differently', (name, count) => {
    expect(new Set(board(name).pins).size).toBe(count);
    expect(board(name).pins).toHaveLength(count);
  });
});

describe('外形', () => {
  // 資料の基板の長さ (mm)。両端の縁の出とヘッダの長さの足し算が合うこと。
  test.each([['arduino-nano', 43.18], ['esp32-devkitc', 48.26], ['esp32-s3-devkitc-1', 62.74]] as const)('makes %s %f mm long', (name, length) => {
    expect((boardBox(header(board(name)), PITCH, board(name)).width / PITCH) * 2.54).toBeCloseTo(length, 1);
  });
});

describe('USB の口の端', () => {
  test.each(FAR)('puts the port of %s at the end away from pin 1', (name) => {
    const port = boardUsbPort(header(board(name)), PITCH, board(name));

    expect(port?.dir).toBe('right');
    expect(port?.x).toBeGreaterThan((board(name).pins.length / 2 - 1) * PITCH);
  });

  test('keeps the port of the Pico and the Tang Nano at the pin 1 end', () => {
    for (const name of ['pico', 'tang-nano-9k']) {
      expect(boardUsbPort(header(board(name)), PITCH, board(name))?.dir).toBe('left');
    }
  });

  test('turns the port to the other end when pin 1 turns, and to the bottom on a standing board', () => {
    const nano = board('arduino-nano');
    const points = header(nano);

    expect(boardUsbPort(points, PITCH, nano, 15)?.dir).toBe('left');
    expect(boardUsbPort(points.map(({ x, y }) => ({ x: y, y: x })), PITCH, nano)?.dir).toBe('down');
  });

  test('stops the port of the narrow Arduino Nano before the names of the end pins', () => {
    const nano = board('arduino-nano');
    const svg = boardChip({
      points: header(nano), names: nano.pins, definition: nano, pitch: PITCH, scale: 1,
      ink: { body: '#111111', pin: '#cccccc', chipText: '#ffffff', plate: '#ffffff', outside: '#111111', halo: '#ffffff', haloWidth: 2 },
    });
    const usb = /<rect x="([\d.]+)"[^>]*fill="#c9cfd8"/.exec(svg);

    expect(Number(usb?.[1])).toBeGreaterThan(14 * PITCH + 0.3 * PITCH);
  });
});
