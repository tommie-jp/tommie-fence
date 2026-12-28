import { KICAD, kicadUnitOf } from '../kicadPart.ts';
import type { MultiTerminalPart } from '../types.ts';
import type { Subcircuit } from './ics.ts';

/**
 * UJT (ユニジャンクショントランジスタ) のモデル。**自分で書いた、代表値の簡単なモデルで、メーカーの SPICE モデルの写しではない。**
 *
 * 教科書の等価回路の形: エミッタのダイオードが、ベースの間の棒 (B2 側の抵抗と B1 側の抵抗) の途中につながる。
 * B1 側の抵抗は、エミッタの電流 `i` が流れると下がる (これが負性抵抗になる):
 *
 *   r(i) = on + (η・RBB − on) / (1 + i/knee + (i/deep)²)
 *
 * `knee` がピーク点の電流を、`deep` が谷点の電流を、`on` が飽和の電圧を決める。式から出る値は `fence-sim` の試験がデータシートの範囲と比べる。
 *
 * 無い物: B2 側の抵抗の変化 (IB2(mod) は約 3 mA で、実物の標準 15 mA より小さい)、温度による変化、逆方向の降伏、雑音。
 */
export type UjtModel = {
  /** スタンドオフ比 η と、ベースの間の抵抗 (Ω)。 */
  readonly standoff: number;
  readonly interbase: number;
  /** 深くオンしたときに残る抵抗 (Ω) と、抵抗が下がり始める電流・下がりきる電流の目安 (A)。 */
  readonly on: number;
  readonly knee: number;
  readonly deep: number;
};

/**
 * Central Semiconductor 2N2646 / 2N2647 R1 (2013-12-02) と Multicomp 2N2646 V1.0 (2013-03-27) の表。**標準値が無い**ので、
 * η と RBB は下限と上限の真ん中、電流と電圧は範囲の中に入る数を選んだ (仮)。
 *
 * | | 2N2646 | 2N2647 |
 * | --- | --- | --- |
 * | η (10 V) | 0.56〜0.75 | 0.68〜0.82 |
 * | RBB (3 V) | 4.7〜9.1 kΩ | 同じ |
 * | ピーク点の電流 (25 V) | 5 µA まで | 2 µA まで |
 * | 谷点の電流 (20 V、RB2 = 100 Ω) | 4 mA から | 8〜18 mA |
 * | エミッタの飽和電圧 (10 V、50 mA) | 2.5 V まで | 表に無い (2N2646 と同じにした) |
 */
const UJTS: Readonly<Record<string, UjtModel>> = {
  '2N2646': { standoff: 0.655, interbase: 6900, on: 25, knee: 0.4e-3, deep: 0.2e-3 },
  '2N2647': { standoff: 0.75, interbase: 6900, on: 25, knee: 0.2e-3, deep: 0.6e-3 },
};
/** 型番のモデルが無いときに使う物。 */
const PLAIN = '2N2646';

/** PUT (プログラマブル UJT) は、名前が似ているだけの別の素子 (サイリスタの仲間で、足は A・K・G)。UJT のモデルで代用しない。 */
const IS_PUT = /^2N602[78]/;

/** 抵抗の変化が電流に遅れる時間 (s)。データシートに無い (仮)。無いと、オンに変わる所で時間波形の解が決まらない。 */
const LAG = 3e-7;
const LAG_OHMS = 1e3;

const tidy = (value: number): number => Number(value.toPrecision(6));

/** `isP` なら、電圧と電流の向きを全部逆にする。 */
export function ujt(name: string, { standoff, interbase, on, knee, deep }: UjtModel, isP: boolean, quiet = ''): Subcircuit {
  const charge = 'max(V(q),0)';
  const falling = `1+${charge}/${tidy(knee * LAG_OHMS)}+${charge}*${charge}/${tidy((deep * LAG_OHMS) ** 2)}`;
  return {
    name,
    pins: ['e', 'b1', 'b2'],
    body: [
      'Vs e x 0',
      isP ? 'De p x EMITTER' : 'De x p EMITTER',
      `R2 b2 p ${tidy((1 - standoff) * interbase)}${quiet}`,
      // エミッタの電流を、少し遅らせて電圧にする (1 kΩ なので 1 mA が 1 V)。
      `Bq 0 q I=${isP ? '-' : ''}I(Vs)`,
      `Rq q 0 ${LAG_OHMS}${quiet}`,
      `Cq q 0 ${tidy(LAG / LAG_OHMS)}`,
      `B1 p b1 I=V(p,b1)/(${on}+${tidy(standoff * interbase - on)}/(${falling}))`,
      '.model EMITTER D(IS=1e-13 N=1 CJO=10p)',
    ],
  };
}

export type KicadUjt = {
  /** 図に書かれた型番 (無ければ null) と、使うモデルの名前。 */
  readonly written: string | null;
  readonly model: string;
  readonly numbers: UjtModel;
  /** 型番のモデルが無く、標準の物で代用するか。 */
  readonly isPlain: boolean;
  readonly isP: boolean;
  /** E・B1・B2 のピン。**番号ではなく名前で結ぶ** (KiCad の 2N2646 の番号は、データシートの足の番号と違う)。 */
  readonly anchors: readonly [e: string, b1: string, b2: string];
};
export const UJT_PINS = ['E', 'B1', 'B2'] as const;

/** KiCad の UJT の記号として読む。UJT でないか、ピンの形が違えば null。 */
export function kicadUjtOf(part: MultiTerminalPart): KicadUjt | null {
  const unit = part.type === KICAD ? kicadUnitOf(part.id, part.value) : null;
  if (unit === null || unit.symbol.units !== 1) return null;
  const [library = '', name = ''] = unit.ref.split('/');
  const isGeneric = library === 'Device' && /^Q_[NP]UJT(_|$)/.test(name);
  const about = unit.symbol.properties.Description ?? '';
  if (!isGeneric && !(library === 'Transistor_BJT' && /\bunijunction\b/i.test(about) && !/programmable/i.test(about))) return null;
  if (unit.pins.length !== UJT_PINS.length) return null;
  const anchors = UJT_PINS.flatMap((wanted) => unit.pins.filter(({ pin }) => pin.name === wanted).map(({ anchor }) => anchor));
  const [e, b1, b2] = anchors;
  if (e === undefined || b1 === undefined || b2 === undefined) return null;
  const written = part.kicadValue ?? (isGeneric ? null : name);
  if (written !== null && IS_PUT.test(written.toUpperCase())) return null;
  const known = Object.keys(UJTS).find((model) => written?.toUpperCase().startsWith(model));
  const model = known ?? PLAIN;
  return {
    written, model, numbers: UJTS[model] as UjtModel, isPlain: known === undefined,
    isP: /^Q_PUJT/.test(name) || /\bP[- ]?type\b/i.test(about), anchors: [e, b1, b2],
  };
}
