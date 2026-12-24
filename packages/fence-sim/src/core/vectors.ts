import type { SpiceNode, SpiceResult } from 'circuit-fence/src/core';
import type { Vector } from './types.ts';

/** 結果の並びから、名前で 1 本を引く。 */
export const find = (vectors: readonly Vector[], name: string): Vector | null => vectors.find((vector) => vector.name === name.toLowerCase()) ?? null;

/**
 * 節点でも枝でもない結果 (`pole(1)` `onoise_spectrum` など) を引く。機械の ngspice はどの名前も `v(…)` か `i(…)` で包み、
 * WebAssembly 版は包まないことがあるので、どちらでも当てる。
 */
export const bareName = ({ name }: Vector): string => /^[vi]\((.*)\)$/.exec(name)?.[1] ?? name;
export const findBare = (vectors: readonly Vector[], name: string): Vector | null => vectors.find((vector) => bareName(vector) === name.toLowerCase()) ?? null;

/** 節点の電圧。`0` は 0 V。 */
export function voltageOf(vectors: readonly Vector[], node: string): Vector | null {
  if (node !== '0') return find(vectors, `v(${node})`);
  const length = vectors[0]?.real.length ?? 0;
  return { name: '0', real: new Float64Array(length), imag: null };
}

/** 入口は電源の両端の差で見る (− 側が GND とは限らない)。 */
export function inputOf(vectors: readonly Vector[], spice: SpiceResult): Vector | null {
  if (spice.input === null) return null;
  const [plus, minus] = [voltageOf(vectors, spice.input.node), voltageOf(vectors, spice.input.ref)];
  if (plus === null || minus === null) return null;
  const { imag } = plus;
  return {
    name: 'in',
    real: plus.real.map((value, index) => value - (minus.real[index] ?? 0)),
    imag: imag === null ? null : imag.map((value, index) => value - (minus.imag?.[index] ?? 0)),
  };
}

export const distinct = (nodes: readonly SpiceNode[]): readonly SpiceNode[] =>
  nodes.filter((row, index) => row.node !== '0' && nodes.findIndex(({ node }) => node === row.node) === index);
