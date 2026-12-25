import { describe, expect, it } from 'vitest';
import { KINDS } from 'fence-check';
import type { FindingRow } from 'fence-check';
import { fixLines, sayFinding } from './hints.ts';

const row = (kind: FindingRow['kind'], a: string, b: string): FindingRow => ({
  file: 'a.md', line: 3, fence: 'circuit', title: null, sheet: null, kind, a, b, amount: 2, unit: 'px', grade: 'sure',
});

describe('崩れを読める文にする', () => {
  it('線・名前の字・値の字・胴を、記号ではなく言葉で呼ぶ', () => {
    expect(sayFinding(row('wire-part', 'wire(3,2-7,2)', 'C1'))).toBe('線 3,2-7,2 が C1 の上を通っています');
    expect(sayFinding(row('caption', 'value:VR1', 'wire(VR1.wiper-3,3)'))).toBe('VR1 の値の字に 線 VR1.wiper-3,3 が重なっています');
    expect(sayFinding(row('caption', 'caption:C1', 'C1(body)'))).toBe('C1 の名前の字に C1 の胴 が重なっています');
  });

  it('ピンの上を通る線は、回路図ではピンの先、ブレッドボードでは穴と言う', () => {
    const passed = row('wire-pin', 'wire(U1.pin 6-2,5)', 'U1.TRIG');
    expect(sayFinding(passed)).toBe('線 U1.pin 6-2,5 が U1.TRIG のピンの先を通っています。つながって見えますが、つながっていません');
    expect(sayFinding({ ...passed, fence: 'breadboard' })).toContain('穴の上');
  });

  it('fence-check の項目の全部に、文と直し方がある', () => {
    for (const kind of KINDS) {
      expect(sayFinding(row(kind, 'wire(a1-a9)', 'R1'))).toContain('線 a1-a9');
      expect(fixLines([row(kind, 'a', 'b')])[0]).toMatch(new RegExp(`^ {2}直し方 \\(${kind}\\): .+`));
    }
  });

  it('直し方は項目ごとに 1 行だけ。件が無ければ何も言わない', () => {
    const lines = fixLines([row('crossing', 'a', 'b'), row('crossing', 'c', 'd'), row('overlap', 'a', 'c')]);
    expect(lines.filter((line) => line.includes('直し方'))).toHaveLength(2);
    expect(lines.at(-1)).toContain('もう一度 layout: true');
    expect(fixLines([])).toEqual([]);
  });
});
