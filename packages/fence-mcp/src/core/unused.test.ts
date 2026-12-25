import { expect, test } from 'vitest';
import { checkDocument } from './check.ts';

const doubtsOf = (rest: string): readonly string[] => {
  const source = `parts:\n  U1: ic 5,5 NE555\n  R1: resistor 1,1 3,1 1k\nwires:\n  - 3,1 -| U1.TRIG\n  - 1,1 -- 1,9 -| U1.GND\n${rest}`;
  const [figure] = checkDocument({ whole: false, name: 'x.md', markdown: `\`\`\`circuit\n${source}\n\`\`\`` }).report.figures;
  expect(figure!.ok, source).toBe(true);
  return figure!.doubts;
};

test('回路図の unused: に書いた電源のピンは、空いていても言わない', () => {
  expect(doubtsOf('').some((one) => one.startsWith('U1.VCC'))).toBe(true);
  expect(doubtsOf('unused: [U1.VCC]').some((one) => one.startsWith('U1.VCC'))).toBe(false);
  expect(doubtsOf('unused: [U1.8]').some((one) => one.startsWith('U1.VCC'))).toBe(false);
});
