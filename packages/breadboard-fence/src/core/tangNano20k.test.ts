import { describe, expect, test } from 'vitest';
import { renderBreadboard } from './index.ts';
import { createBoard } from './model/board.ts';
import { formatAddress } from './model/address.ts';
import { parseFence } from './parser/parseFence.ts';
import { placeParts } from './placement/place.ts';

/**
 * Tang Nano 20K。**列の間は 20.32 mm = 8 ピッチ**、2×20 ピン。スピーカーの 2 つの穴
 * (MAX98357A の出力) はヘッダの外のパッドで、Pico の SWD と同じく線の端としてだけ指す (`U1.SPEAKER_P`)。
 */
const fence = (...lines: string[]): string => ['board: full', ...lines, ''].join('\n');

const netOf = (netlist: readonly { readonly refs: readonly string[] }[], ref: string): readonly string[] =>
  netlist.find((net) => net.refs.includes(ref))?.refs ?? [];

describe('Tang Nano 20K', () => {
  test('sits across the gap eight pitches wide, pin 1 at the USB end of the lower row', () => {
    const result = placeParts(parseFence(fence('parts:', '  U1: tang-nano-20k @ b5')).doc.parts, createBoard('full'));
    const pins = result.parts[0]?.pins ?? [];
    const hole = (name: string): string => {
      const address = pins.find((pin) => pin.name === name)?.address;
      return address === undefined || address === null ? '' : formatAddress(address);
    };

    expect(result.errors).toEqual([]);
    expect(pins).toHaveLength(40);
    // 下の列は 1〜20 番を右へ、上の列は 21〜40 番を左へ戻る。b↔h が 8 ピッチ。
    expect([hole('IO73'), hole('GND20'), hole('IO52'), hole('5V')]).toEqual(['h5', 'h24', 'b24', 'b5']);
    expect([hole('IO56'), hole('IO54')]).toEqual(['b11', 'b12']);
  });

  test('wires a speaker to the two speaker pads, each in its own net', () => {
    const { errors, netlist, svg } = renderBreadboard(fence(
      'parts:',
      '  U1: tang-nano-20k @ b5',
      '  SP1: speaker a40 a44 8Ω',
      'wires:',
      '  - U1.SPEAKER_P -- a40 orange',
      '  - U1.SPEAKER_N -- a44 blue',
    ));

    expect(errors).toEqual([]);
    expect(netOf(netlist, 'U1.SPEAKER_P')).toEqual(expect.arrayContaining(['U1.SPEAKER_P', 'SP1.1']));
    expect(netOf(netlist, 'U1.SPEAKER_N')).toEqual(expect.arrayContaining(['U1.SPEAKER_N', 'SP1.2']));
    expect(netOf(netlist, 'U1.SPEAKER_P')).not.toContain('U1.SPEAKER_N');
    expect(svg).toContain('GW2AR');
  });
});
