import { describe, expect, test } from 'vitest';
import { turnPart } from '../edit/turn.ts';
import { applyRewrite } from '../edit/shared.ts';
import { compileCircuit } from '../index.ts';

/** 横に倒した電源の印 (`VCC: vcc 1,1 5V r90`)。字は倒さず、矢の先に置く。抵抗は、字が線を避けて動かないように離しておく。 */
const draw = (part: string): string => compileCircuit(['parts:', `  ${part}`, '  R1: resistor 3,6 5,6 1k', '  G1: ground 5,6', ''].join('\n')).svg ?? '';
const textOf = (svg: string, text: string): { readonly x: number; readonly y: number; readonly row: string } => {
  const row = [...svg.matchAll(/<text[^>]*>.*?<\/text>/gs)].map(([one]) => one).find((one) => one.replace(/<title>.*?<\/title>/g, '').replace(/<[^>]*>/g, '').includes(text)) ?? '';
  const [, x = 'NaN', y = 'NaN'] = /x="([-\d.]+)" y="([-\d.]+)"/.exec(row) ?? [];
  return { x: Number(x), y: Number(y), row };
};

describe('横に倒した電源の印', () => {
  test('r90 の vcc は字が右、r270 は左に来る。字は回さない', () => {
    const [up, right, left] = ['VCC: vcc 3,3 5V', 'VCC: vcc 3,3 5V r90', 'VCC: vcc 3,3 5V r270'].map((part) => textOf(draw(part), '5'));
    expect(right?.x).toBeGreaterThan(up?.x ?? Infinity);
    expect(left?.x).toBeLessThan(up?.x ?? -Infinity);
    expect(right?.row).not.toContain('rotate(');
    // 字の縦の真ん中は、印の線の高さの近く (上向きのときより下)。
    expect(right?.y).toBeGreaterThan(up?.y ?? Infinity);
  });

  test('vee は矢が下向きなので、r90 では左を向く', () => {
    expect(textOf(draw('VEE: vee 3,3 5V r90'), '5').x).toBeLessThan(textOf(draw('VEE: vee 3,3 5V r270'), '5').x);
  });

  test('升目で回すと、逆さを飛ばして一周する', () => {
    const source = 'parts:\n  VCC: vcc 3,3 5V\n';
    const steps = [1, 1, 1].reduce<string[]>((made, quarters) => {
      const from = made.at(-1) ?? source;
      const turned = turnPart(from, 'VCC', quarters);
      if (!turned.ok) throw new Error(turned.error.message);
      return [...made, applyRewrite(from, turned.value)];
    }, [source]);
    expect(steps.map((one) => /vcc .*/.exec(one)?.[0])).toEqual(['vcc 3,3 5V', 'vcc 3,3 r90 5V', 'vcc 3,3 r270 5V', 'vcc 3,3 5V'].map((line) => expect.stringMatching(new RegExp(`^${line}$|^${line.replace(/ (r\d+) 5V/, ' 5V $1')}$`))));
  });
});
