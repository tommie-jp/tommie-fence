import { expect, test } from 'vitest';
import { EMPTY_CARD_TABLE, withCards } from 'fence-kit';
import { gridMap } from './map.ts';
import { renderMapHtml } from './mapSvg.ts';

/** 円の中に棒と、上下左のピンを持つ記号 (`Transistor_BJT/2SC1815` と同じ並び)。 */
const PIN = (name: string, number: string, at: string): string =>
  `(pin passive line (at ${at}) (length 2.54) (name "${name}") (number "${number}"))`;
const BJT = {
  'My/BJT': {
    text: `(kicad_symbol_lib (symbol "BJT" (pin_names (offset 0) (hide yes))
      (symbol "BJT_0_1" (polyline (pts (xy -2.54 0) (xy 0.635 0)) (stroke (width 0)) (fill (type none)))
        (circle (center 1.27 0) (radius 2.8194) (stroke (width 0.254)) (fill (type none)))
        (arc (start 0 1) (mid 1 0) (end 0 -1) (stroke (width 0)) (fill (type none))))
      (symbol "BJT_1_1" ${PIN('B', '3', '-5.08 0 0')} ${PIN('C', '2', '2.54 5.08 270')} ${PIN('E', '1', '2.54 -5.08 90')})))`,
  },
};
const draw = (source: string): string =>
  withCards({ ...EMPTY_CARD_TABLE, kicad: BJT }, () => renderMapHtml(gridMap(source)));
const partOf = (html: string): string => html.slice(html.indexOf('class="cf-parts"'));

/** 升 (4,3) の中心と、KiCad の 2.54 mm (番地の 1/4)。 */
const [CX, CY, STEP] = [20 + 3 * 34, 32 + 2 * 34, 34 / 4];

test('KiCad の記号は箱でなく、記号の形で描く', () => {
  const part = partOf(draw('parts:\n  Q1: kicad 4,3 My/BJT'));
  expect(part).not.toContain('<rect class="cf-glyph"');
  expect(part).toContain('<circle class="cf-glyph-line"');
  expect(part.match(/<path class="cf-glyph-line"/g)?.length).toBe(2);
});

test('ピンの接続点は図と同じ所に出て、線の端もそこへ届く', () => {
  const html = draw('parts:\n  Q1: kicad 4,3 My/BJT\nwires:\n  - Q1.C -- 4.5,1');
  expect(partOf(html)).toMatch(/data-pin="Q1\.C" cx="8\.5" cy="-17"/);
  expect(partOf(html)).toMatch(/data-pin="Q1\.B" cx="-17" cy="0"/);
  expect(html).toContain(`points="${CX + STEP},${CY - 2 * STEP} `);
});

test('回した向きと反転も、形とピンに効く', () => {
  expect(partOf(draw('parts:\n  Q1: kicad 4,3 My/BJT r90'))).toMatch(/data-pin="Q1\.B" cx="0" cy="-17"/);
  expect(partOf(draw('parts:\n  Q1: kicad 4,3 My/BJT mirror'))).toMatch(/data-pin="Q1\.B" cx="17" cy="0"/);
});

test('内蔵の IC は、胴の矩形とピンの名前を記号のまま描く', () => {
  const part = partOf(renderMapHtml(gridMap('parts:\n  U1: kicad 5,4 Timer/NE555P')));
  expect(part).toContain('class="cf-glyph"');
  for (const name of ['TRIG', 'OUT', 'RESET']) expect(part).toContain(`>${name}<`);
});

test('見つからない記号でも落ちない', () => {
  expect(() => renderMapHtml(gridMap('parts:\n  U1: kicad 5,4 No/Such'))).not.toThrow();
});
