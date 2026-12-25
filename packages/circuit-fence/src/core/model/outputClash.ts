import { fenceError, safeToken } from '../errors.ts';
import { KICAD, kicadUnitOf } from '../kicadPart.ts';
import type { FenceError } from '../types.ts';
import type { Circuit } from './circuit.ts';
import { netLookupOf } from './nets.ts';

/** 自分で電圧を決めるピンの種類。オープンコレクタとスリーステートと双方向は、つなぎ合わせて使うので入れない。 */
const DRIVERS: ReadonlySet<string> = new Set(['output', 'power_out']);

/**
 * **出力どうしの衝突。** 2 つの出力が同じネットに来ていると、違う電圧を出そうとして大きな電流が流れる。
 *
 * - ピンの種類が分かるのは KiCad の記号だけ。箱 (`dip8` `ic`) とゲートの記号では言わない
 * - 1 つの IC が同じ名前・同じ番号で 2 本出している出力 (電源 IC の VOUT) は、もとから同じ物なので 1 本に数える
 */
export function outputClashes(circuit: Circuit): readonly FenceError[] {
  const { ofPin } = netLookupOf(circuit);
  const drivers = circuit.parts.flatMap((part) => (part.kind !== 'multi-terminal' || part.type !== KICAD ? []
    : (kicadUnitOf(part.id, part.value)?.pins ?? []).filter(({ pin }) => DRIVERS.has(pin.electrical)).flatMap(({ anchor, id, label, pin }) => {
      const net = ofPin(part.id, anchor);
      return net === null ? [] : [{ net, name: `${part.id}.${id}`, same: `${part.id} ${label === '' ? pin.number : label}`, line: part.line }];
    })));
  const byNet = new Map<string, typeof drivers>();
  for (const one of drivers) {
    const group = byNet.get(one.net) ?? [];
    if (!group.some(({ same }) => same === one.same)) byNet.set(one.net, [...group, one]);
  }
  return [...byNet].flatMap(([net, [first, second, ...rest]]) => (first === undefined || second === undefined ? [] : [fenceError(
    `${safeToken(first.name)} と ${safeToken(second.name)}${rest.length > 0 ? ` ほか ${rest.length} 本` : ''} は、どちらも出力ですが、同じネット ${safeToken(net)} につながっています。`
    + '違う電圧を出すと、出力どうしの間に大きな電流が流れます。片方を外すか、間に抵抗かダイオードを入れます',
    second.line,
  )]));
}
