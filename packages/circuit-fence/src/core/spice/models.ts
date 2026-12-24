/**
 * 半導体のモデル。**代表値に寄せた簡単なモデルで、メーカーの SPICE モデルの写しではない。**
 *
 * - 2SC1815・2SA1015・2N7000・1N60・LED (赤・緑) の数は、作者の教科書 (tommie-circuit-workbook) が
 *   LTspice での確かめに使っている物と同じ
 * - ほかのダイオードとトランジスタは、一般的な規格値 (順方向電圧・hFE・fT・端子間容量) に合わせて決めた。
 *   実物の 1 本とは合わない (hFE は個体差が 2 倍以上ある)。LTspice やメーカーのモデル集からは写さない
 *
 * 温度で変わるのは半導体だけ (`EG` と `XTI`)。書かなければシリコンの値 (1.11 eV) で、そのままだと LED の順方向電圧が温度と一緒に**上がる**。
 * LED は 1 ℃ で約 −2 mV、ショットキーとゲルマニウムは材料の値になるように `EG` を足した (27 ℃ の答えは変わらない)。
 *
 * 型番が表に無い部品は、種類ごとの標準のモデル (`STANDARD`) で回し、そう言う。
 */
export type ModelKind = 'D' | 'NPN' | 'PNP' | 'NMOS' | 'PMOS' | 'NJF' | 'PJF';
export type SpiceModel = { readonly kind: ModelKind; readonly params: string };

const d = (params: string): SpiceModel => ({ kind: 'D', params });
const npn = (params: string): SpiceModel => ({ kind: 'NPN', params });
const pnp = (params: string): SpiceModel => ({ kind: 'PNP', params });

const SILICON = d('IS=3.3n N=1.9 RS=0.6 CJO=4p TT=5n BV=100');
const RECTIFIER = (volts: number): SpiceModel => d(`IS=1.2n N=1.7 RS=0.03 CJO=25p TT=3u BV=${volts}`);
const SCHOTTKY = (volts: number): SpiceModel => d(`IS=3.2u N=1.1 RS=0.06 CJO=250p BV=${volts} EG=0.69 XTI=2`);
const LED_RED = d('IS=1.7e-18 N=2.14 RS=0 CJO=30p EG=2.53');
const LED_GREEN = d('IS=4e-19 N=2.14 RS=0 CJO=30p EG=2.61');
const LED_BLUE = d('IS=5e-27 N=2.14 RS=2 CJO=30p EG=3.62');
const Q1815 = npn('IS=2e-14 BF=250 VAF=100 IKF=0.15 RB=30 RE=1 RC=5 CJE=8p CJC=2p TF=2n TR=50n');
const Q2222 = npn('IS=2e-14 BF=200 VAF=75 IKF=0.4 RB=5 RC=0.5 CJE=30p CJC=19p TF=0.46n TR=100n');
const Q1015 = pnp('IS=2e-14 BF=200 VAF=50 IKF=0.15 RB=30 RE=1 RC=5 CJE=8p CJC=4p TF=2n TR=50n');

export const MODELS: Readonly<Record<string, SpiceModel>> = {
  '1N4148': SILICON,
  '1N4148W': SILICON,
  '1N4148WS': SILICON,
  '1S2076A': SILICON,
  '1N4001': RECTIFIER(50),
  '1N4007': RECTIFIER(1000),
  '1N5817': SCHOTTKY(20),
  '1N5819': SCHOTTKY(40),
  '1N60': d('IS=0.2u N=1 RS=25 CJO=1p EG=0.67'),
  '2SC1815': Q1815,
  '2SA1015': Q1015,
  '2N3904': npn('IS=1e-14 BF=200 VAF=75 IKF=0.1 RB=10 RC=1 CJE=9p CJC=5p TF=0.45n TR=200n'),
  '2N3906': pnp('IS=1e-14 BF=200 VAF=50 IKF=0.1 RB=10 RC=1 CJE=10p CJC=7p TF=0.55n TR=200n'),
  '2N2222': Q2222,
  PN2222: Q2222,
  '2N7000': { kind: 'NMOS', params: 'LEVEL=1 VTO=2.1 KP=0.1 LAMBDA=0.01 CBD=10p' },
};

/** LED は値に書いた色で選ぶ。 */
export const LED_COLORS: Readonly<Record<string, SpiceModel>> = {
  red: LED_RED, orange: LED_RED, yellow: LED_RED, green: LED_GREEN, blue: LED_BLUE, white: LED_BLUE,
  ir: d('IS=7e-16 N=1.5 RS=2 CJO=30p EG=1.72'),
};

/** 型番の分からない部品の、種類ごとの標準のモデル。 */
export const STANDARD: Readonly<Record<string, SpiceModel>> = {
  diode: SILICON,
  led: LED_RED,
  schottky: SCHOTTKY(40),
  npn: npn('IS=1e-14 BF=200 VAF=100 CJE=8p CJC=3p TF=1n'),
  pnp: pnp('IS=1e-14 BF=200 VAF=100 CJE=8p CJC=4p TF=1n'),
  nmos: { kind: 'NMOS', params: 'LEVEL=1 VTO=2 KP=0.1 LAMBDA=0.01' },
  pmos: { kind: 'PMOS', params: 'LEVEL=1 VTO=-2 KP=0.1 LAMBDA=0.01' },
  'nmos-e': { kind: 'NMOS', params: 'LEVEL=1 VTO=2 KP=0.1 LAMBDA=0.01' },
  'pmos-e': { kind: 'PMOS', params: 'LEVEL=1 VTO=-2 KP=0.1 LAMBDA=0.01' },
  'nmos-d': { kind: 'NMOS', params: 'LEVEL=1 VTO=-2 KP=2m LAMBDA=0.01' },
  'pmos-d': { kind: 'PMOS', params: 'LEVEL=1 VTO=2 KP=2m LAMBDA=0.01' },
  njfet: { kind: 'NJF', params: 'VTO=-2 BETA=1m LAMBDA=0.01 CGS=5p CGD=2p' },
  pjfet: { kind: 'PJF', params: 'VTO=-2 BETA=1m LAMBDA=0.01 CGS=5p CGD=2p' },
};

/** 部品の種類が受けるモデルの種類。違うモデル (NPN の記号に PNP の型番) は断る。 */
export const KIND_OF: Readonly<Record<string, ModelKind>> = {
  diode: 'D', led: 'D', schottky: 'D', zener: 'D', npn: 'NPN', pnp: 'PNP', nmos: 'NMOS', pmos: 'PMOS',
  'nmos-e': 'NMOS', 'pmos-e': 'PMOS', 'nmos-d': 'NMOS', 'pmos-d': 'PMOS', njfet: 'NJF', pjfet: 'PJF',
};

/** 型番からモデルを引く。`2SC1815GR` `2SC1815-Y` のような hFE の印は落として引く。 */
export function modelOf(name: string): { readonly name: string; readonly model: SpiceModel } | null {
  const upper = name.toUpperCase();
  const found = Object.keys(MODELS).find((key) => {
    if (!upper.startsWith(key)) return false;
    const rest = upper.slice(key.length);
    return rest === '' || (/^\d?S[AC]/.test(key) && /^-?\(?(O|Y|GR|BL|L)\)?$/.test(rest)) || (/^(1N|2N|PN)/.test(key) && /^A$/.test(rest));
  });
  return found === undefined ? null : { name: found, model: MODELS[found] as SpiceModel };
}

/** ツェナー電圧の字 (`5.1` `5V1` `5.1V` `BZX55C5V1`) を V で読む。 */
export function zenerVolts(value: string): number | null {
  const infix = /(\d+)V(\d+)$/i.exec(value);
  if (infix !== null) return Number(`${infix[1]}.${infix[2]}`);
  const plain = /^(\d+(?:\.\d+)?)V?$/i.exec(value);
  return plain === null ? null : Number(plain[1]);
}
