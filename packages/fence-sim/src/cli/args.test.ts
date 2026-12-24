import { describe, expect, test } from 'vitest';
import { USAGE, parseArgs } from './args.ts';

describe('引数', () => {
  test('値の差し替えと振る値を読む', () => {
    expect(parseArgs(['run', 'a.md', '--set', 'R1=2.2k', '--sweep', 'C1=1u,2.2u', '--figure', '2', '--analysis', 'op', '--engine', 'wasm', '--deck'])).toEqual({
      file: 'a.md', values: { R1: '2.2k' }, sweep: { C1: ['1u', '2.2u'] }, figure: 2, analysis: 'op', engine: 'wasm', deck: true,
    });
  });

  test('読めない引数は理由を返す', () => {
    expect(parseArgs([])).toBe(USAGE);
    for (const [argv, said] of [
      [['go'], '知らない命令'], [['run'], 'ファイルを書いて'], [['run', 'a', 'b'], '1 つだけ'], [['run', 'a', '--set'], '値がありません'],
      [['run', 'a', '--set', 'R1'], 'R3=2.2k'], [['run', 'a', '--engine', 'x'], 'auto / wasm / process'], [['run', 'a', '--figure', '0'], '1 からの番号'], [['run', 'a', '--x', '1'], '知らない引数'],
    ] as const) expect(parseArgs(argv)).toContain(said);
  });
});
