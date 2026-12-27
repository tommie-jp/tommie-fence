import { applyRewrite } from 'fence-kit';
import { expect, test } from 'vitest';
import { createCircuitEditor } from './fenceEditor.ts';

/** マップで KiCad の記号を置く (種類の綴りに参照を載せる)。 */

const editor = createCircuitEditor();
const SOURCE = 'parts:\n  R1: resistor 1,1 3,1 1k\n  U1: kicad 9,9 Timer/NE555P';
const LM358 = 'kicad Amplifier_Operational/LM358';

test('ユニットに分かれた記号は、空いた番号の 1 つ目のユニットの名前になる', () => {
  expect(editor.nextId(SOURCE, LM358)).toBe('U2A');
  expect(editor.nextId(SOURCE, 'kicad Timer/NE555P')).toBe('U2');
  expect(editor.nextId(`${SOURCE}\n  U2A: kicad 5,5 Amplifier_Operational/LM358`, LM358)).toBe('U3A');
});

test('無い記号には名前を付けない', () => {
  expect(editor.nextId(SOURCE, 'kicad No/Such')).toBeNull();
});

test('押した番地に、向きも込みで 1 行足す', () => {
  const placed = editor.addPart(SOURCE, { id: 'U2A', type: LM358, at: ['5,4'], turn: 1 });
  if (!placed.ok) throw new Error(placed.error.message);
  const after = applyRewrite(SOURCE, placed.value);
  expect(after).toMatch(/U2A: kicad 5,4 .*Amplifier_Operational\/LM358/);
  expect(after).toContain('r90');
  expect(editor.cellsOf(after, 'U2A')).toContain('5,4');
});

test('種類が kicad だけなら、今までどおり既定の記号で置く', () => {
  const id = editor.nextId(SOURCE, 'kicad');
  expect(id).not.toBeNull();
  expect(editor.addPart(SOURCE, { id: id ?? '', type: 'kicad', at: ['5,4'] }).ok).toBe(true);
});
