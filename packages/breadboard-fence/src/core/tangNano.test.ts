import { describe, expect, test } from 'vitest';
import { renderBreadboard } from './index.ts';
import { createBoard } from './model/board.ts';
import { formatAddress } from './model/address.ts';
import { parseFence } from './parser/parseFence.ts';
import { placeParts } from './placement/place.ts';
import { holesOf, partName, partPrefix } from './parts/catalog.ts';
import { lookupFootprint, placeableTypes } from './placement/footprints.ts';
import { applyRewrite } from 'fence-kit';
import { insertPart } from './edit/insert.ts';
import { createLayout } from './model/layout.ts';
import { boardBodyRect } from './render/boardPart.ts';

/**
 * Tang Nano 9K。**列の間は 22.8 mm = 9 ピッチ**なので、溝をまたぐと a↔h・b↔i・c↔j の
 * 3 組にだけ落ちる (Pico の 7 ピッチは全部の行で落ちる)。
 */
const fence = (...lines: string[]): string => ['board: full', ...lines, ''].join('\n');

const placed = (line: string) => {
  const result = placeParts(parseFence(fence('parts:', `  ${line}`)).doc.parts, createBoard('full'));
  const pins = result.parts[0]?.pins ?? [];
  const hole = (name: string): string => {
    const address = pins.find((pin) => pin.name === name)?.address;
    return address === undefined || address === null ? '' : formatAddress(address);
  };
  return { errors: result.errors.map((one) => one.message), pins, hole };
};

describe('種類', () => {
  test('is a board placed from one hole, named and prefixed like the pico', () => {
    expect(lookupFootprint('tang-nano-9k')?.kind).toBe('board');
    expect(placeableTypes()).toContain('tang-nano-9k');
    expect(holesOf('tang-nano-9k')).toBe(1);
    expect(partName('tang-nano-9k')).toBe('Tang Nano 9K');
    expect(partPrefix('tang-nano-9k')).toBe('U');
  });
});

describe('置き方', () => {
  test('puts pin 1 on the lower row and pin 48 on the upper row, nine pitches apart', () => {
    const { errors, pins, hole } = placed('U1: tang-nano-9k @ b5');

    expect(errors).toEqual([]);
    expect(pins).toHaveLength(48);
    // 下の列は 1〜24 番を右へ、上の列は 25〜48 番を左へ戻る。
    expect([hole('IO38'), hole('IO69'), hole('3V3'), hole('IO63')]).toEqual(['i5', 'i28', 'b28', 'b5']);
  });

  test('takes the three pairs a↔h, b↔i and c↔j from either side', () => {
    expect(placed('U1: tang-nano-9k @ a5').hole('IO38')).toBe('h5');
    expect(placed('U1: tang-nano-9k @ j5').hole('IO63')).toBe('c5');
    expect(placed('U1: tang-nano-9k @ i5').errors).toEqual([]);
  });

  test('refuses the rows with no partner and names the rows that work', () => {
    const { errors } = placed('U1: tang-nano-9k @ e5');

    expect(errors.join('\n')).toContain('9 ピッチ');
    expect(errors.join('\n')).toContain('b 行と i 行');
  });

  test('refuses a board that runs off the right edge', () => {
    expect(placed('U1: tang-nano-9k @ b50').errors.join('\n')).toContain('はみ出します');
  });

  test('moves a click on d to g to the recommended row of the same side', () => {
    const upper = insertPart(fence('parts:'), { id: 'U1', type: 'tang-nano-9k', at: [{ kind: 'hole', row: 'e', col: 5 }] });
    const lower = insertPart(fence('parts:'), { id: 'U1', type: 'tang-nano-9k', at: [{ kind: 'hole', row: 'f', col: 5 }] });

    expect(upper.ok && applyRewrite(fence('parts:'), upper.value)).toContain('tang-nano-9k b5');
    expect(lower.ok && applyRewrite(fence('parts:'), lower.value)).toContain('tang-nano-9k i5');
  });
});

describe('図', () => {
  test('draws the board with the HDMI connector at the far end and keeps the names of the legs', () => {
    const { errors, svg } = renderBreadboard(fence('parts:', '  U1: tang-nano-9k @ b5'));

    expect(errors).toEqual([]);
    expect(svg).toContain('GW1NR-9');
    expect(svg).toMatch(/>IO38 01<|>01 IO38</);
  });
});

describe('外形', () => {
  // 縁の出は実物どおり両端で違う: USB-C の側 1.0 ピッチ、HDMI の側 3.56 ピッチ (fence-kit の部品カードの reach-far:)。
  const layout = createLayout(createBoard('full'));
  const edges = (line: string) => {
    const part = placeParts(parseFence(fence('parts:', `  ${line}`)).doc.parts, createBoard('full')).parts[0];
    if (part === undefined) throw new Error('置けなかった');
    const xs = part.pins.flatMap((pin) => (pin.address === null ? [] : [layout.point(pin.address).x]));
    const body = boardBodyRect(part, layout);
    const one = part.pins.find((pin) => pin.name === 'IO38')?.address ?? null;
    const pinOneX = one === null ? NaN : layout.point(one).x;
    return {
      left: (Math.min(...xs) - body.x) / layout.pitch,
      right: (body.x + body.width - Math.max(...xs)) / layout.pitch,
      pinOneLeft: pinOneX === Math.min(...xs),
    };
  };

  test('keeps the USB-C end short and the HDMI end long', () => {
    const { left, right, pinOneLeft } = edges('U1: tang-nano-9k @ i5');
    expect(pinOneLeft).toBe(true);
    expect(left).toBeCloseTo(1.0);
    expect(right).toBeCloseTo(3.56);
  });

  test('moves the short end with pin 1 when the board is turned round (r180)', () => {
    const { left, right, pinOneLeft } = edges('U1: tang-nano-9k @ i5 r180');
    expect(pinOneLeft).toBe(false);
    expect(left).toBeCloseTo(3.56);
    expect(right).toBeCloseTo(1.0);
  });
});

describe('HDMI ケーブル (hdmi-cable)', () => {
  const cable = (...lines: string[]): string => fence('parts:', '  U1: tang-nano-9k @ b10', '  W2:', '    type: hdmi-cable', ...lines);

  test.each(['tang-nano-9k', 'tang-nano-20k'])('plugs into the HDMI end of %s and lists the cable as a part', (type) => {
    const { svg, errors, netlist } = renderBreadboard(fence('parts:', `  U1: ${type} @ b10`, '  W2:', '    type: hdmi-cable', '    from: U1.HDMI'));
    expect(errors).toEqual([]);
    expect(svg).toContain('cf-usb-cable');
    expect(svg).toContain('>HDMI – HDMI<');
    expect(svg).toContain('hdmi-cable');
    expect(netlist.flatMap((net) => net.refs).some((ref) => ref.startsWith('W2'))).toBe(false);
  });

  test('runs out of the end opposite the USB, to the right of the board', () => {
    const x = (source: string): number => Number(/class="cf-usb-cable"><line x1="([\d.]+)"/.exec(renderBreadboard(source).svg)?.[1]);
    const usb = x(fence('parts:', '  U1: tang-nano-9k @ b10', '  W1:', '    type: usb-cable', '    from: U1.USB'));
    expect(x(cable('    from: U1.HDMI'))).toBeGreaterThan(usb + 500);
  });

  test.each([
    [['    from: U1.USB'], '「部品の ID.HDMI」'],
    [['    from: U1.HDMI', '    plug: usb-c'], '書ける項目は'],
    [[], 'from: に挿す口'],
  ])('refuses %j', (lines, message) => {
    const { errors } = renderBreadboard(cable(...lines));
    expect(errors.map((one) => one.message).join('\n')).toContain(message);
  });

  test('refuses a board without an HDMI connector', () => {
    const { errors } = renderBreadboard(fence('parts:', '  MCU: pico2 @ h15', '  W2:', '    type: hdmi-cable', '    from: MCU.HDMI'));
    expect(errors.map((one) => one.message).join('\n')).toContain('MCU に HDMI の口がありません');
  });
});
