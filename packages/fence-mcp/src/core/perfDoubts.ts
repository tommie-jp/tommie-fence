import type { CardTable } from 'fence-kit';
import { partsOfPerfboard } from 'perfboard-fence/src/core';
import { chargeDoubtsOf } from './charge.ts';
import { deadLedLines, deadLedsOf } from './deadLeds.ts';
import { sharedDoubts } from './doubts.ts';
import { clampedLines, reversedLedsOf, reversedLines, supplyShortsOf } from './polarity.ts';
import { wordsOf } from './partWords.ts';
import type { NetRow } from './ran.ts';
import { signalLines } from './signalDoubts.ts';

/**
 * ユニバーサル基板の図の、組んでも動かないかもしれない所。つなぎ忘れと部品の短絡はコアの検査 (ERC) が言うので、
 * ここでは**どのピンにも相手がいるのに動かない**図だけを見る (`boardTips.ts` と同じ見方)。
 */
const THROUGH = /^(resistor|inductor|capacitor|switch|fuse|lamp|thermistor|photoresistor)/;

/** 基板の外の電源の + と − が同じネットにある。 */
const supplyShorts = (netlist: readonly NetRow[]): string[] => netlist.flatMap(({ refs }) =>
  refs.filter((ref) => /\.\+$/.test(ref) && refs.includes(ref.replace(/\+$/, '-'))).map((ref) =>
    `**電源 ${ref.slice(0, ref.lastIndexOf('.'))} の + と − が短絡しています** (組むと電源か部品を壊します)。同じネットに ${refs.join(', ')} がいます。`
    + '+ の線と GND の線が同じ穴に集まっている所を探して、片方を別の穴へ移します'));

export function perfDoubtsOf(source: string, netlist: readonly NetRow[], cards?: CardTable): string[] {
  const parts = partsOfPerfboard(source, cards === undefined ? {} : { cards });
  const idsOf = (matches: (type: string) => boolean): string[] => parts.filter(({ type }) => matches(type)).map(({ id }) => id);
  const leds = idsOf((type) => type === 'led');
  const reversed = reversedLedsOf(netlist, parts, wordsOf(source, cards));
  const shorts = supplyShorts(netlist);
  const dead = deadLedsOf({
    nets: netlist, leds: leds.map((id) => ({ id, anode: '1', cathode: '2' })), through: new Set(idsOf((type) => THROUGH.test(type))),
  });
  return [
    ...shorts,
    ...(shorts.length > 0 ? [] : supplyShortsOf(netlist, parts).map(({ said }) => said)),
    ...sharedDoubts(leds, netlist),
    ...reversedLines(reversed, source),
    ...clampedLines(netlist, parts),
    ...signalLines(netlist, parts),
    ...deadLedLines(dead.filter(({ id, refs }) => refs.length > 1 && !reversed.some((led) => led.id === id))),
    ...chargeDoubtsOf(netlist, new Set(idsOf((type) => type.startsWith('capacitor')))),
  ];
}
