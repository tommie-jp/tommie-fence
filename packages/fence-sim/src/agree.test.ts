import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, test } from 'vitest';
import { extractCircuitFences } from 'circuit-fence/src/core';
import type { Engine } from './core/types.ts';
import { processEngine } from './engines/process.ts';
import { nativeVersion, testWasm } from './engines/testing.ts';
import { simulate } from './simulate.ts';

/**
 * 同じ回路を、機械の ngspice と束の中の WebAssembly 版で回して、答えを 1 つずつ比べる。
 * 版が違っても答えが変わらないことを見る (公開版は 44、束の中は 45.2。CI は 44 と、Ubuntu に入る版の 2 つで回す)。
 */
const markdown = readFileSync(new URL('../../circuit-fence/examples/26-spice.md', import.meta.url), 'utf8');
const [DIVIDER, LOWPASS, RISE, AMPLIFIER] = extractCircuitFences(markdown).map(({ source }) => source) as [string, string, string, string];

const CASES = {
  分圧: [DIVIDER.replace('spice:\n', 'spice:\n  in: V1\n'), ['op', 'tf', 'sens']],
  ローパス: [LOWPASS, ['ac dec 20 10 1M', 'noise dec 20 1 100M', 'pz', 'sp dec 20 10 1M']],
  立ち上がり: [RISE, ['tran 1u 500u']],
  増幅回路: [AMPLIFIER, ['op', 'ac dec 20 10 1M', 'tran 1u 20m', 'fft 1u 20m', 'dc temp -40 85 5', 'noise dec 20 10 1M', 'pz', 'tf', 'sens', 'disto dec 5 100 100k', 'sp dec 10 1k 1M']],
} as const satisfies Record<string, readonly [string, readonly string[]]>;

/** 数字の下の方は、版ではなく刻みの選び方で揺れる。0 に近い数は、比でなく差で見る。 */
const SHARE = 1e-4;
const FLOOR = 1e-15;
/** 比べても意味の無い数。RC ローパスの入口に直した雑音はどの周波数でも √(4kTR) なので、いちばん低い所は丸めで決まる。 */
const TIED = new Set(['ローパス inoise.minHz']);

async function answers(engine: Engine, source: string, analysis: string): Promise<Map<string, number | null>> {
  const { problems, operating, measured } = await simulate({ source, analysis }, engine);
  expect(problems).toEqual([]);
  return new Map([...operating, ...measured].map(({ key, value }) => [key, value]));
}

const same = (a: number | null | undefined, b: number | null | undefined): boolean =>
  a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= Math.max(FLOOR, SHARE * Math.max(Math.abs(a), Math.abs(b))));

const version = await nativeVersion();
describe.skipIf(version === null)(`ngspice ${version ?? ''} と WebAssembly 版で、答えが同じ`, () => {
  const [native, wasm] = [processEngine(), testWasm()];
  afterAll(() => Promise.all([native.dispose(), wasm.dispose()]));

  for (const [name, [source, analyses]] of Object.entries(CASES)) {
    test.each(analyses)(`${name} %s`, async (analysis) => {
      const [here, there] = [await answers(native, source, analysis), await answers(wasm, source, analysis)];
      expect(here.size).toBeGreaterThan(0);
      const different = [...new Set([...here.keys(), ...there.keys()])].filter((key) => !TIED.has(`${name} ${key}`) && !same(here.get(key), there.get(key)));
      expect(different.map((key) => `${key}: ${here.get(key)} / ${there.get(key)}`)).toEqual([]);
    });
  }
});
