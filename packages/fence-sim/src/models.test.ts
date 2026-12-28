import { afterAll, describe, expect, test } from 'vitest';
import { givenKeys } from 'circuit-fence/src/core/spice/givenModel.ts';
import type { GivenKind } from 'circuit-fence/src/core/spice/givenModel.ts';
import { testEngine } from './engines/testing.ts';
import { reportOf } from './report.ts';
import { simulate } from './simulate.ts';

/** 渡された `.model` を、本物の ngspice に通す。 */

const engine = await testEngine();
afterAll(() => engine.dispose());

const diode = (name: string): string => `parts:\n  V1: vsource 1,1 1,5 5\n  R1: resistor 1,1 5,1 1k\n  D1: diode 5,1 5,5 ${name}\n  G1: ground 1,5\n  out: port 7,1\nwires:\n  - 5,1 -- 7,1\n  - 1,5 -- 5,5\nspice:\n  analysis: op\n`;
/** 3 つのピンを、負荷の抵抗とゲート (ベース) の抵抗でつなぐ。 */
const stage = (type: string, volts: number): string => {
  const [top, control, bottom] = /npn|pnp/.test(type) ? ['C', 'B', 'E'] : ['D', 'G', 'S'];
  return `parts:\n  V1: vsource ${volts > 0 ? '1,1 1,7' : '1,7 1,1'} 5\n  R1: resistor 1,1 5,1 1k\n  R2: resistor 3,1 3,4 100k\n  X1: ${type} 5,4 PART\n  G1: ground 1,7\n  out: port 8,1\nwires:\n  - 5,1 -- 8,1\n  - 5,1 -- X1.${top}\n  - 3,4 -- X1.${control}\n  - X1.${bottom} -- 5,7 -- 1,7\nspice:\n  analysis: op\n`;
};
const at = async (source: string, models: Record<string, string>) => {
  const result = await simulate({ source, models }, engine);
  expect(result.problems).toEqual([]);
  return result.operating.find(({ key }) => key === 'v.out')?.value as number;
};

test('渡した飽和電流のとおりに、順方向の電圧が変わる', async () => {
  const drop = (is: number): Promise<number> => at(diode('BAS16'), { BAS16: `.model BAS16 D(IS=${is} N=1)` });
  const [small, large] = [await drop(1e-14), await drop(1e-9)];
  // V = N·Vt·ln(I/IS)。10⁵ 倍で 5 × 59.5 mV (27 ℃)。電流の違いの分だけずれる。
  expect(small - large).toBeCloseTo(0.0259 * Math.log(1e5), 2);
});

test('返すネットリストと文面には、渡されたモデルの中身を載せない', async () => {
  const result = await simulate({ source: diode('BAS16'), models: { BAS16: '.model BAS16 D(IS=1.2345n N=1)' } }, engine);
  expect(result.ok).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/1\.2345/);
  expect(result.deck).toContain('* .model G_1_BAS16 D (渡されたモデル。中身は載せない)');
  expect(reportOf('題', result, true)).toContain('渡された BAS16 のモデルで回します');
});

test('値を振っても、渡したモデルのまま', async () => {
  const result = await simulate({ source: diode('BAS16'), models: { BAS16: '.model BAS16 D(IS=1n)' }, sweep: { R1: ['1k', '10k'] } }, engine);
  expect(result.rows).toHaveLength(2);
});

test('読めないモデルは、回す前に断る', async () => {
  const result = await simulate({ source: diode('BAS16'), models: { BAS16: '.model BAS16 D(IS=1n)\n.include /etc/passwd' } }, engine);
  expect(result).toMatchObject({ ok: false, deck: null, engine: null });
  expect(result.problems.join()).toContain('models の BAS16');
});

/**
 * **通す鍵の全部**を、ふつうの値で本物に読ませる。WebAssembly 版は、知らない鍵が 1 つでもあると返事をせずに止まる
 * (時間切れになる) ので、表に誤りがあればここで落ちる。
 */
describe('通す鍵は、どれも ngspice が受ける', () => {
  const D = 'IS=1n N=1.5 RS=0.5 TRS1=1m TRS2=1u TT=5n TTT1=1u TTT2=1n CJO=4p VJ=0.7 M=0.4 TM1=1u TM2=1n CTA=1u CTP=1u EG=1.11 XTI=3 KF=1e-16 AF=1 FC=0.5'
    + ' BV=100 IBV=1u NBV=1 NR=2 ISR=1n IKF=1 IKR=1 JSW=1e-15 NS=1 TCV=1u TLEV=0 TLEVC=0 TNOM=27 CJP=1p PHP=0.7 MJSW=0.33 FCS=0.5';
  const Q = 'IS=1e-14 IBC=1e-15 IBE=1e-15 BF=200 NF=1 VAF=100 IKF=0.2 ISE=1e-14 NE=1.5 BR=3 NR=1 VAR=20 IKR=0.1 ISC=1e-13 NC=2 RB=10 IRB=1m RBM=1 RE=0.1 RC=0.5'
    + ' CJE=10p VJE=0.75 MJE=0.33 TF=400p XTF=2 VTF=4 ITF=0.5 PTF=0 CJC=5p VJC=0.75 MJC=0.33 XCJC=0.5 TR=50n CJS=1p VJS=0.75 MJS=0.3 XTB=1.5 EG=1.11 XTI=3 KF=1e-16 AF=1 FC=0.5'
    + ' TNOM=27 RCO=1 GAMMA=1e-11 QCO=1e-15 VG=1.206 CN=2.42 D=0.87 NKF=0.5 ISS=1e-16 NS=1 TRE1=1u TRE2=1n TRB1=1u TRB2=1n TRC1=1u TRC2=1n';
  const MOS = 'VTO=1.5 KP=20u GAMMA=0.4 PHI=0.6 RD=0.1 RS=0.1 RSH=1 CBD=1p CBS=1p IS=1e-14 PB=0.8 CGSO=1n CGDO=1n CGBO=1n CJ=1m MJ=0.5 CJSW=1n MJSW=0.33 JS=1u TOX=100n LD=0.1u'
    + ' UO=600 FC=0.5 NSUB=1e15 TPG=1 NSS=1e10 TNOM=27 KF=1e-26 AF=1';
  const J = 'VTO=-2 BETA=1m LAMBDA=2m RD=1 RS=1 CGS=5p CGD=2p PB=1 IS=1e-14 B=1 FC=0.5 AF=1 KF=1e-18 TNOM=27 TCV=1u BEX=0.1 XTI=3 EG=1.11 N=1 M=0.5';
  const V = 'VTO=3 KP=20 PHI=0.6 LAMBDA=1m THETA=0.1 RD=10m RS=10m RG=3 TNOM=27 KF=1e-26 AF=1 RQ=0.1 VQ=1 MTRIODE=1 TCVTH=1m MU=-1.5 TEXP0=1.5 TEXP1=0.3 TRD1=1u TRD2=1n TRG1=1u TRG2=1n TRS1=1u TRS2=1n'
    + ' TRB1=1u TRB2=1n SUBSHIFT=0.1 KSUBTHRES=0.1 BV=100 IBV=1u NBV=1 RDS=1e7 RB=10m N=1 TT=50n EG=1.11 XTI=3 IS=1p VJ=0.8 FC=0.5 CJO=300p M=0.5 CGDMIN=10p CGDMAX=500p A=1 CGS=500p';
  const CASES: readonly (readonly [string, string, string])[] = [
    ['D', diode('PART'), `.model a D(${D})`], ['D LEVEL=3', diode('PART'), `.model a D(LEVEL=3 ${D})`],
    ['D の別の綴り', diode('PART'), '.model a D(CJ0=1p TRS=1u IK=1 CJSW=1p TREF=27)'],
    ['D の別の綴り 2', diode('PART'), '.model a D(CJ=1p MJ=0.4)'], ['D LEVEL=3 の別の綴り 2', diode('PART'), '.model a D(LEVEL=3 CJ=1p MJ=0.4)'],
    ['NPN', stage('npn', 5), `.model a NPN(LEVEL=1 ${Q})`], ['PNP', stage('pnp', -5), `.model a PNP(${Q})`],
    ['NPN の別の綴り', stage('npn', 5), '.model a NPN(IK=0.2 C2=1 VA=100 VB=20 C4=1 PE=0.75 ME=0.33 PC=0.75 MC=0.33 CCS=1p PS=0.75 MS=0.3 NK=0.5)'],
    ['NMOS 1', stage('nmos', 5), `.model a NMOS(LEVEL=1 LAMBDA=1m ${MOS})`], ['PMOS 1', stage('pmos', -5), `.model a PMOS(LAMBDA=1m ${MOS.replace('VTO=1.5', 'VTO=-1.5')})`],
    ['NMOS 2', stage('nmos', 5), `.model a NMOS(LEVEL=2 LAMBDA=1m UCRIT=1e4 UEXP=0.1 VMAX=1e5 NEFF=1 DELTA=0.1 XJ=0.1u NFS=1e10 ${MOS})`],
    ['NMOS 3', stage('nmos', 5), `.model a NMOS(LEVEL=3 VMAX=1e5 DELTA=0.1 XJ=0.1u NFS=1e10 THETA=0.1 ETA=0.1 KAPPA=0.2 ${MOS})`],
    ['MOS の別の綴り', stage('nmos', 5), '.model a NMOS(VT0=1.5 U0=600)'],
    ['NJF', stage('njfet', -5), `.model a NJF(${J})`], ['PJF', stage('pjfet', 5), `.model a PJF(LEVEL=1 ${J})`],
    ['JFET の別の綴り', stage('njfet', -5), '.model a NJF(VT0=-2 VTOTC=1m BETATCE=-0.5)'],
    ['VDMOS', stage('nmos', 5), `.model a VDMOS(nchan ${V})`], ['VDMOS P', stage('pmos', -5), `.model a VDMOS(pchan ${V.replace('VTO=3', 'VTO=-3')})`],
    ['VDMOS の別の綴り', stage('nmos', 5), '.model a VDMOS(VTH0=3 KP=20 VTOTC=1m BEX=-1.5)'],
  ];
  test.each(CASES)('%s', async (_, source, text) => expect(Number.isFinite(await at(source, { PART: text }))).toBe(true));

  test('上の並びに、通す鍵が全部入っている', () => {
    const tried = new Map<string, Set<string>>();
    for (const [, , text] of CASES) {
      const kind = /^\.model a (\w+)/.exec(text)?.[1] ?? '';
      const level = /LEVEL=(\d)/.exec(text)?.[1] ?? '1';
      const keys = [...text.matchAll(/(\w+)=/g)].map((found) => (found[1] ?? '').toLowerCase());
      // 向きだけが違う種類と、LEVEL の違う MOSFET の共通の鍵は、まとめて数える。
      for (const name of [`${kind}${level}`, kind]) tried.set(name, new Set([...(tried.get(name) ?? []), ...keys]));
    }
    const missing = (['D', 'NPN', 'NMOS', 'NJF', 'VDMOS'] as const satisfies readonly GivenKind[]).flatMap((kind) =>
      [1, 2, 3].flatMap((level) => (givenKeys(kind, level) ?? []).filter((key) => key !== 'level' && tried.get(kind)?.has(key) !== true).map((key) => `${kind}${level} ${key}`)));
    expect(missing).toEqual([]);
  });
});
