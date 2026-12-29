import { existsSync, lstatSync, lutimesSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { slimEngine } from '../../scripts/bundle.mjs';
import type { Engine, PlotName } from '../core/types.ts';
import { findBare } from '../core/vectors.ts';
import { engineOf, isEngineChoice } from './auto.ts';
import { processEngine, processVersion, sweepStale, troubleOf } from './process.ts';
import { readRaw } from './raw.ts';
import { nativeVersion } from './testing.ts';
import { wasmEngine } from './wasm.ts';

/**
 * エンジンの契約。**WebAssembly 版では常に、ネイティブ版は ngspice のある機械でだけ**回す (無ければ飛ばしたと出る。
 * 版を指して頼まれていれば落ちる: `testing.ts`)。
 */
const worker = new URL('./wasmWorker.mjs', import.meta.url);
const DIVIDER = '* t\nV1 in 0 DC 5\nR1 in out 2000\nR2 out 0 3000\n.op\n.end\n';
const LOWPASS = '* t\nV1 in 0 DC 0 AC 1\nR1 in out 1000\nC1 out 0 1e-7\n.ac dec 10 10 1000000\n.end\n';
const RISE = '* t\nV1 in 0 PULSE(0 1 0 1e-9 1e-9 1 2)\nR1 in out 1000\nC1 out 0 1e-7\n.tran 1e-6 5e-4 0 1e-6\n.end\n';
/** 相手のいない節点を持つ、解けない回路。 */
const BROKEN = '* t\nV1 a 0 DC 1\nV2 a 0 DC 2\n.op\n.end\n';

function contract(name: string, engine: Engine): void {
  describe(`エンジンの契約: ${name}`, () => {
    afterAll(() => engine.dispose());

    test('回す前に言う版が、回した結果の版と同じ', async () => {
      const ran = await engine.run(DIVIDER, { timeoutMs: 20_000, maxValues: 1_000_000 });
      expect(ran).toMatchObject({ ok: true, version: await engine.version() });
    });

    const vectorsOf = async (deck: string, plot?: PlotName) => {
      const result = await engine.run(deck, { timeoutMs: 20_000, maxValues: 1_000_000, ...(plot === undefined ? {} : { plot }) });
      if (!result.ok) throw new Error(result.message);
      return result.vectors;
    };
    const run = async (deck: string) => new Map((await vectorsOf(deck)).map((vector) => [vector.name, vector]));

    test('直流の分圧', async () => {
      const vectors = await run(DIVIDER);
      expect(vectors.get('v(out)')?.real[0]).toBeCloseTo(3, 9);
      expect(vectors.get('i(v1)')?.real[0]).toBeCloseTo(-0.001, 9);
    });

    test('交流は複素数で返り、先頭が周波数', async () => {
      const vectors = await run(LOWPASS);
      expect([...vectors.keys()][0]).toBe('frequency');
      const out = vectors.get('v(out)');
      const at = vectors.get('frequency')?.real.findIndex((f) => Math.abs(f - 1000) < 1e-6) ?? -1;
      const x = 2 * Math.PI * 1000 * 1000 * 1e-7;
      expect(out?.real[at]).toBeCloseTo(1 / (1 + x * x), 9);
      expect(out?.imag?.[at]).toBeCloseTo(-x / (1 + x * x), 9);
    });

    test('過渡解析', async () => {
      const vectors = await run(RISE);
      const [time, out] = [vectors.get('time')?.real as Float64Array, vectors.get('v(out)')?.real as Float64Array];
      const at = time.findIndex((t) => t >= 1e-4);
      expect(out[at]).toBeCloseTo(1 - Math.exp(-(time[at] as number) / 1e-4), 3);
    });

    test('雑音の密度と、部品ごとの分', async () => {
      const vectors = await vectorsOf(LOWPASS.replace(/^\.ac.*$/m, '.noise v(out) V1 dec 5 10 1000000 1'));
      // 1 kΩ の熱雑音 √(4kTR) は 27 ℃ で 4.07 nV/√Hz。
      expect(vectors[0]?.name).toBe('frequency');
      expect((findBare(vectors, 'onoise_spectrum')?.real[0] ?? 0) * 1e9).toBeCloseTo(4.07, 2);
      expect((findBare(vectors, 'inoise_spectrum')?.real[0] ?? 0) * 1e9).toBeCloseTo(4.07, 2);
      expect((findBare(vectors, 'onoise_r1')?.real[0] ?? 0) * 1e9).toBeCloseTo(4.07, 2);
    });

    test('ひずみの 2 枚の表を、名前で選ぶ。続けて回しても取り違えない', async () => {
      const decks = '* t\nV1 in 0 DC 0.6 AC 0.001 DISTOF1 0.001\nR1 in out 100\nD1 out 0 DM\n.model DM D (IS=1e-14)\n.disto dec 1 100 1000\n.end\n';
      const size = async (plot: PlotName): Promise<number> => {
        const out = (await vectorsOf(decks, plot)).find(({ name }) => name === 'v(out)');
        return Math.hypot(out?.real[0] ?? 0, out?.imag?.[0] ?? 0);
      };
      const [second, third] = [await size('disto1'), await size('disto2')];
      expect(second).toBeGreaterThan(third * 10);
      expect(third).toBeGreaterThan(0);
      expect(await size('disto1')).toBe(second);
    });

    test('極と零点・伝達関数・感度', async () => {
      const poles = await vectorsOf(LOWPASS.replace(/^\.ac.*$/m, '.pz in 0 out 0 vol pz'));
      expect(findBare(poles, 'pole(1)')?.real[0]).toBeCloseTo(-1e4, 3);
      const transfer = await vectorsOf(DIVIDER.replace('.op', '.tf v(out) V1'));
      expect(findBare(transfer, 'transfer_function')?.real[0]).toBeCloseTo(0.6, 6);
      const slopes = await vectorsOf(DIVIDER.replace('.op', '.sens v(out)'));
      expect(findBare(slopes, 'r1')?.real[0]).toBeCloseTo(-5 * 3000 / 5000 ** 2, 6);
    });

    test('2 つの電源と温度の掃引は、1 つめを振り切るたびに 2 つめが進む', async () => {
      const vectors = await vectorsOf('* t\nV1 in 0 DC 5\nR1 in out 1000\nD1 out 0 DM\n.model DM D (IS=1e-14)\n.dc V1 0 2 1 temp -40 85 62.5\n.end\n');
      expect([...(vectors[0]?.real ?? [])]).toEqual([0, 1, 2, 0, 1, 2, 0, 1, 2]);
      const out = vectors.find(({ name }) => name === 'v(out)')?.real ?? new Float64Array();
      // 温度が上がると、順方向電圧は下がる。
      expect(out[2]).toBeGreaterThan(out[5] as number);
      expect(out[5]).toBeGreaterThan(out[8] as number);
    });

    test('始めの値から回し始める', async () => {
      const out = (await run('* t\nR1 out 0 1000\nC1 out 0 1e-6 IC=5\n.tran 1e-5 1e-3 0 1e-5 uic\n.end\n')).get('v(out)')?.real as Float64Array;
      expect(out[0]).toBeCloseTo(5, 1);
      expect(out.at(-1)).toBeCloseTo(5 * Math.exp(-1), 2);
    });

    test('解けない回路は失敗で返し、次の計算はふつうに回る', async () => {
      const failed = await engine.run(BROKEN, { timeoutMs: 1500, maxValues: 1_000_000 });
      expect(failed.ok).toBe(false);
      expect((await run(DIVIDER)).get('v(out)')?.real[0]).toBeCloseTo(3, 9);
    });

    test('動作点が解けず、途中の値で続けたときは、答えにしない', async () => {
      const loop = '* t\nV1 a 0 DC 5\nL1 a 0 0.01\nR1 a out 100000\nC1 out 0 1e-5\n.op\n.end\n';
      expect(await engine.run(loop, { timeoutMs: 5000, maxValues: 1_000_000 })).toMatchObject({ ok: false, reason: 'failed', message: expect.stringContaining('動作点') });
    });

    test('結果が大きすぎれば、読まずに断る', async () => {
      const fine = RISE.replace('.tran 1e-6 5e-4 0 1e-6', '.tran 1e-8 5e-4 0 1e-8');
      expect(await engine.run(fine, { timeoutMs: 20_000, maxValues: 1000 })).toMatchObject({ ok: false, reason: 'large' });
    });

    test('時間切れで止める', async () => {
      // 記録は終わりだけにする (全部を残すと、速い機械では先に大きさの上限に届く)。
      const long = RISE.replace('.tran 1e-6 5e-4 0 1e-6', '.tran 1e-9 1 0.999 1e-9');
      expect(await engine.run(long, { timeoutMs: 300, maxValues: 1_000_000 })).toMatchObject({ ok: false, reason: 'timeout' });
    });
  });
}

contract('WebAssembly 版', wasmEngine({ worker, runsPerThread: 2 }));
const native = await nativeVersion();
if (native === null) test.skip('ネイティブ版 (この機械には ngspice が無い)', () => undefined);
else contract(`ネイティブ版 ${native}`, processEngine());

test('WebAssembly 版は、致命的なエラーのあとスレッドを立て直し、次の計算を回す', async () => {
  const engine = wasmEngine({ worker });
  try {
    const options = { timeoutMs: 5_000, maxValues: 1_000_000 };
    const fatal = await engine.run('* t\nV1 in 0 DC 1\nD1 in 0 DM\n.model DM D (IS=1e-14 FOO=3)\n.op\n.end\n', options);
    expect(fatal.ok).toBe(false);
    expect(await engine.run(DIVIDER, options)).toMatchObject({ ok: true });
  } finally {
    await engine.dispose();
  }
});

describe('エンジンの選び方と、読み取り', () => {
  test('ngspice が見つからなければ、そう言う', async () => {
    expect(await processVersion('no-such-ngspice')).toBeNull();
    expect(await processEngine({ command: 'no-such-ngspice' }).run(DIVIDER, { timeoutMs: 1000, maxValues: 1_000_000 })).toMatchObject({ ok: false, message: 'ngspice が見つかりません' });
    expect(isEngineChoice('wasm')).toBe(true);
    expect(isEngineChoice('ltspice')).toBe(false);
    expect((await engineOf('wasm', { worker })).name).toBe('wasm');
    expect((await engineOf('process', { worker })).name).toBe('process');
    expect((await engineOf('auto', { worker })).name).toBe(native === null ? 'wasm' : 'process');
  });

  test('.raw の見出しとバイナリを読む。書きかけや別の物は null', () => {
    const head = 'Title: t\nPlotname: AC Analysis\nFlags: complex\nNo. Variables: 2\nNo. Points: 2       \nVariables:\n\t0\tfrequency\tfrequency\tgrid=3\n\t1\tv(OUT)\tvoltage\nBinary:\n';
    const body = Buffer.alloc(64);
    [10, 0, 1, -0.5, 20, 0, 0.5, -0.25].forEach((value, index) => body.writeDoubleLE(value, index * 8));
    const vectors = readRaw(Buffer.concat([Buffer.from(head), body]));
    expect(vectors?.map(({ name }) => name)).toEqual(['frequency', 'v(out)']);
    expect([...(vectors?.[1]?.imag ?? [])]).toEqual([-0.5, -0.25]);
    expect(readRaw(Buffer.concat([Buffer.from(head), body.subarray(8)]))).toBeNull();
    expect(readRaw(Buffer.from('hello'))).toBeNull();
    expect(readRaw(Buffer.from('No. Points: 0\nBinary:\n'))).toBeNull();
  });

  test('ngspice の言い分から、エラーの行だけを残す。フォルダの名前は出さない', () => {
    expect(troubleOf('Circuit: * t\nError on line 2 of /tmp/x/deck.cir\nStack = 0 bytes.\nWarning: singular matrix\n', '/tmp/x'))
      .toBe('Error on line 2 of /deck.cir\nWarning: singular matrix');
  });

  test('配布物から半導体の工場のモデルを外せる (外せない版になったら止まる)', () => {
    // exports の条件を通さずに、束ねるときに読む `.mjs` を開く。
    const path = createRequire(import.meta.url).resolve('eecircuit-engine').replace(/\.umd\.js$/, '.mjs');
    const slim = slimEngine(readFileSync(path, 'utf8'));
    for (const model of ['SKY130 Spice File', 'GlobalFoundries', 'PTM65N', 'ASAP7 adapted from', 'predictive research model', 'BSIM-IMG 103.1.0 default-based']) expect(slim).not.toContain(model);
    expect(slim.length).toBeLessThan(10_500_000);
    expect(() => slimEngine('')).toThrow('WebAssembly の入り方');
  });
});

test('途中で止められて残ったフォルダは、古い物だけを片付ける', async () => {
  const root = mkdtempSync(join(tmpdir(), 'sweep-test-'));
  try {
    for (const name of ['fence-sim-old', 'fence-sim-new', 'other-old']) mkdirSync(join(root, name));
    const past = new Date(Date.now() - 3_600_000);
    for (const name of ['fence-sim-old', 'other-old']) utimesSync(join(root, name), past, past);
    await sweepStale(root);
    expect(['fence-sim-old', 'fence-sim-new', 'other-old'].map((name) => existsSync(join(root, name)))).toEqual([false, true, true]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('片付けはリンクをたどらず、フォルダでない物にも触れない', async () => {
  const root = mkdtempSync(join(tmpdir(), 'sweep-test-'));
  try {
    const past = new Date(Date.now() - 3_600_000);
    mkdirSync(join(root, 'victim'));
    writeFileSync(join(root, 'victim', 'keep.txt'), 'x');
    symlinkSync(join(root, 'victim'), join(root, 'fence-sim-link'));
    writeFileSync(join(root, 'fence-sim-file'), 'x');
    utimesSync(join(root, 'victim'), past, past);
    lutimesSync(join(root, 'fence-sim-link'), past, past);
    utimesSync(join(root, 'fence-sim-file'), past, past);
    await sweepStale(root);
    expect(lstatSync(join(root, 'fence-sim-link')).isSymbolicLink()).toBe(true);
    expect(existsSync(join(root, 'fence-sim-file'))).toBe(true);
    expect(existsSync(join(root, 'victim', 'keep.txt'))).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
