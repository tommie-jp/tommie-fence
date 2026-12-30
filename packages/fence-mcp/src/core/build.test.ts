import { describe, expect, it } from 'vitest';
import { buildLabel, jstOf } from './build.ts';

describe('版の行に添える日時', () => {
  it('どの時間帯で書かれていても、日本時間の分までにする', () => {
    expect(jstOf('2026-12-30T06:35:01+09:00')).toBe('2026-12-30 06:35 JST');
    expect(jstOf('2026-12-29T21:35:01Z')).toBe('2026-12-30 06:35 JST');
    expect(jstOf('2026-12-31T10:00:00-05:00')).toBe('2027-01-01 00:00 JST');
  });

  it('読めない日時は出さない (時間帯が無いと、組んだ機械によってずれる)', () => {
    for (const text of ['', 'unknown', '2026-12-30', '2026-12-30T06:35:01', '2026-13-99T06:35:01Z']) expect(jstOf(text), text).toBeNull();
  });

  it('日時が無ければ、ハッシュだけにする', () => {
    expect(buildLabel('37b4198d4', '2026-12-30T06:35:01+09:00')).toBe('2026-12-30 06:35 JST、git 37b4198d4');
    expect(buildLabel('37b4198d4-dirty', '')).toBe('git 37b4198d4-dirty');
    expect(buildLabel()).toBe('git dev');
  });
});
