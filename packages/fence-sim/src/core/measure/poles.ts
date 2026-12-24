import { measured, quantity } from '../format.ts';
import type { Measured, Vector } from '../types.ts';
import { bareName } from '../vectors.ts';

/** s 平面の 1 点 (rad/s)。 */
export type Root = { readonly re: number; readonly im: number };
export type Roots = { readonly poles: readonly Root[]; readonly zeros: readonly Root[] };

const size = ({ re, im }: Root): number => Math.hypot(re, im);

/** `factor` は、時間の尺度を伸ばして回したときの倍率 (`stretched`)。元の尺度に戻して返す。 */
export function rootsOf(vectors: readonly Vector[], factor = 1): Roots {
  const pick = (kind: 'pole' | 'zero'): readonly Root[] => vectors
    .filter((vector) => bareName(vector).startsWith(`${kind}(`))
    .map(({ real, imag }) => ({ re: (real[0] ?? 0) * factor, im: (imag?.[0] ?? 0) * factor }))
    .sort((a, b) => size(a) - size(b));
  return { poles: pick('pole'), zeros: pick('zero') };
}

/**
 * 時間の尺度を伸ばした回路。容量とコイルと、モデルの容量・走行時間を全部 `factor` 倍にすると、極と零点はどれも
 * ちょうど 1 / `factor` になる (抵抗と動作点は変わらない)。
 *
 * ngspice の `.pz` は、探し始める場所の巡り合わせで極を 1 つも見つけられないことがある (GBW 1 MHz のオペアンプで組んだ
 * サレンキーなど)。同じ回路を違う尺度で探させると見つかる。
 */
export function stretched(deck: string, factor: number): string {
  const times = (text: string): string => String(Number((Number(text) * factor).toPrecision(12)));
  return deck.split('\n').map((line) => {
    if (line.startsWith('.model ')) return line.replace(/\b(CJO|CJE|CJC|CBD|CGS|CGD|TT|TF|TR)=(\d+(?:\.\d+)?(?:e-?\d+)?)/g, (_, key: string, value: string) => `${key}=${times(value)}`);
    return line.replace(/^([CL]\S* \S+ \S+ )(\S+)/, (_, head: string, value: string) => `${head}${times(value)}`);
  }).join('\n');
}
/** 見落としがあったときに、順に試す倍率。 */
export const STRETCHES: readonly number[] = [0.7, 0.3, 3, 0.1, 10, 0.03];

/** 確かめに回す周波数の範囲 (Hz)。この外の極は、範囲の中では一定の値にしか見えない。 */
export const CHECK_SWEEP = 'dec 5 0.01 1e11';
/** これより小さい応答は計算の誤差に埋もれるので、比べない (いちばん大きい所に対して)。 */
const FAINT = 1e-9;
const TOLERANCE = 0.01;

type Complex = { readonly real: ArrayLike<number>; readonly imag: ArrayLike<number> | null };

/**
 * 極と零点から組んだ応答が、`.ac` で回した応答と (定数倍を除いて) 合うか。
 *
 * ngspice の `.pz` は、見つけられなかった極を黙って落とすことがある (サレンキーのフィルターで 0 個と答える)。
 * 掛け算は桁があふれるので、対数の大きさと角度で足す。
 */
export function agrees({ poles, zeros }: Roots, hertz: ArrayLike<number>, response: Complex): boolean {
  const sizes = Array.from(response.real, (re, i) => Math.hypot(re, response.imag?.[i] ?? 0));
  const top = sizes.reduce((best, value, i) => (value > (sizes[best] as number) ? i : best), 0);
  const peak = sizes[top] ?? 0;
  if (!(peak > 0)) return false;
  const left = (i: number): { readonly log: number; readonly angle: number } => {
    const w = 2 * Math.PI * (hertz[i] as number);
    let [log, angle] = [Math.log(sizes[i] as number), Math.atan2(response.imag?.[i] ?? 0, response.real[i] as number)];
    const take = (roots: readonly Root[], sign: 1 | -1): void => {
      for (const { re, im } of roots) {
        log += sign * Math.log(Math.hypot(re, w - im));
        angle += sign * Math.atan2(w - im, -re);
      }
    };
    take(poles, 1);
    take(zeros, -1);
    return { log, angle };
  };
  const base = left(top);
  return sizes.every((value, i) => {
    if (value < peak * FAINT) return true;
    const { log, angle } = left(i);
    const [ratio, turn] = [Math.exp(log - base.log), angle - base.angle];
    return Math.hypot(ratio * Math.cos(turn) - 1, ratio * Math.sin(turn)) < TOLERANCE;
  });
}

/** 共役の組を 1 つにする (虚部が正の側だけ残す)。 */
const upper = (roots: readonly Root[]): readonly Root[] => roots.filter(({ re, im }) => im >= -1e-9 * Math.hypot(re, im));
const isReal = (root: Root): boolean => Math.abs(root.im) <= 1e-6 * size(root);
const isRight = (root: Root): boolean => root.re > 1e-6 * size(root);

export const unstable = ({ poles }: Roots): boolean => poles.some(isRight);

export function measureRoots({ poles, zeros }: Roots): readonly Measured[] {
  const rowsOf = (kind: 'pole' | 'zero', name: string, roots: readonly Root[], others: readonly Root[]): readonly Measured[] =>
    upper(roots).flatMap((root, index) => {
      const hertz = size(root) / (2 * Math.PI);
      const key = `${kind}${index + 1}`;
      const cancelled = others.some((other) => Math.hypot(other.re - root.re, other.im - root.im) <= 1e-4 * size(root));
      const q = size(root) / (2 * Math.abs(root.re));
      const steep = isReal(root) ? null : q > 1e6 ? '共役の組、虚軸の上' : `共役の組、Q = ${Number(q.toPrecision(4))}`;
      const said = [size(root) === 0 ? '原点' : steep ?? '実数', ...(isRight(root) ? ['右半面'] : []), ...(cancelled ? [kind === 'pole' ? '零点と打ち消し合う' : '極と打ち消し合う'] : [])];
      return [
        { key, label: `${name} ${index + 1}`, value: hertz, unit: 'Hz', text: `${quantity(hertz, 'Hz')} (${said.join('、')})` },
        ...(isReal(root) || q > 1e6 ? [] : [{ key: `${key}.q`, label: `${name} ${index + 1} の Q`, value: q, unit: '', text: String(Number(q.toPrecision(4))) }]),
      ];
    });
  return [...rowsOf('pole', '極', poles, zeros), ...rowsOf('zero', '零点', zeros, poles)];
}

/** 直流の小信号の値 (`.tf`)。 */
const OPEN = 1e15;

export function measureTransfer(vectors: readonly Vector[], current: boolean): { readonly measured: readonly Measured[]; readonly blocked: boolean } | null {
  const of = (shape: RegExp): number | undefined => vectors.find((vector) => shape.test(bareName(vector)))?.real[0];
  const [gain, into, from] = [of(/^transfer_function$/), of(/#input_impedance$/), of(/^output_impedance_at_/)];
  if (gain === undefined || into === undefined || from === undefined) return null;
  const ohms = (key: string, label: string, value: number): Measured =>
    (Math.abs(value) >= OPEN ? { key, label, value: null, unit: 'Ω', text: '無限大 (直流が流れない)' } : measured(key, label, value, 'Ω'));
  return {
    measured: [
      current ? measured('gain', '直流の小信号の出口 ÷ 入口', gain, 'Ω') : { key: 'gain', label: '直流の小信号の利得', value: gain, unit: '倍', text: `${Number(gain.toPrecision(4))} 倍` },
      ohms('rin', '入力抵抗', into),
      ohms('rout', '出力抵抗', from),
    ],
    blocked: Math.abs(gain) < 1e-12,
  };
}
