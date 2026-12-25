import { withCards, EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { fenceError, safeToken } from '../errors.ts';
import { kicadStacksOf, kicadUnitOf } from '../kicadPart.ts';
import { formatAddress } from '../model/address.ts';
import { buildCircuit } from '../model/circuit.ts';
import { wiringOf } from '../model/nets.ts';
import { parseFence } from '../parser/parseFence.ts';
import type { FenceError } from '../types.ts';
import { draftSource, partsLine } from './draft.ts';
import type { Draft } from './draft.ts';

/** 書き写した図のつながりを、元の図面のつながりと突き合わせる (52 の docs/215)。 */

/** くらべる端。`one` と `other` は、2 つの図でのまとまり。 */
export type PairedEnd = { readonly name: string; readonly one: string; readonly other: string };
/** 並べて言う食い違いの数。 */
const MAX_SAID = 40;
const isTurnWord = (value: string): boolean => /^(r90|r180|r270|mirror)$/.test(value);

/** まとまり方の違い。`joined` は `other` だけでつながる 2 つ、`split` は `one` だけでつながる 2 つ。 */
export function pairedDifferences(ends: readonly PairedEnd[], say: { readonly joined: (a: string, b: string) => string; readonly split: (a: string, b: string) => string }): readonly string[] {
  const [byOne, byOther] = [new Map<string, PairedEnd>(), new Map<string, PairedEnd>()];
  const said = new Map<string, string>();
  for (const end of ends) {
    const [before, after] = [byOne.get(end.one), byOther.get(end.other)];
    if (after !== undefined && after.one !== end.one) said.set(`j ${[after.one, end.one].sort().join('|')}`, say.joined(safeToken(after.name), safeToken(end.name)));
    if (before !== undefined && before.other !== end.other) said.set(`s ${[before.other, end.other].sort().join('|')}`, say.split(safeToken(before.name), safeToken(end.name)));
    if (before === undefined) byOne.set(end.one, end);
    if (after === undefined) byOther.set(end.other, end);
  }
  return [...said.values()];
}

/** 図面の端。ピンは `pin` に綴り、印と名札は `pin` が null で、`part` は下書きの部品の並びの番号。 */
export type SheetEnd = { readonly part: number; readonly pin: string | null; readonly root: string };

/** フェンスが断る値の付いた部品 (下書きの並びの番号)。使えない字や、向きの語 (`r90`) と同じ値がある。 */
export function refusedValues(draft: Draft, symbols: Readonly<Record<string, KicadSymbolText>>): ReadonlySet<number> {
  return withCards({ ...EMPTY_CARD_TABLE, kicad: symbols }, () => {
    const { doc, errors } = parseFence(draftSource(draft));
    const lines = new Set([...errors, ...buildCircuit(doc).errors].map(({ line }) => line));
    const first = partsLine(draft);
    return new Set(draft.parts.flatMap((part, index) => (part.type === 'kicad' && part.value !== null && (lines.has(first + index) || isTurnWord(part.value)) ? [index] : [])));
  });
}

/**
 * **下書きを字にして読み直し、つながりが図面と違えば言う。** 写し方の決まりに漏れがあっても、
 * 違う回路を黙って渡さないための最後の確かめ。
 */
export function confirmDraft(draft: Draft, symbols: Readonly<Record<string, KicadSymbolText>>, ends: readonly SheetEnd[]): readonly FenceError[] {
  return withCards({ ...EMPTY_CARD_TABLE, kicad: symbols }, () => {
    const { doc, errors } = parseFence(draftSource(draft));
    const { circuit, errors: modelErrors } = buildCircuit(doc);
    const refused = [...errors, ...modelErrors].map(({ message }) => fenceError(`写した図に、フェンスが読めない所があります: ${message}`, null));
    if (circuit.parts.length !== draft.parts.length) return refused;
    const { rootOf } = wiringOf(circuit);
    const paired = ends.flatMap(({ part: index, pin, root }): PairedEnd[] => {
      const part = circuit.parts[index];
      if (part === undefined) return [];
      if (part.kind === 'one-terminal') return [{ name: part.id, one: root, other: rootOf(formatAddress(part.at)) }];
      if (pin === null || part.kind !== 'multi-terminal') return [];
      const anchor = kicadUnitOf(part.id, part.value)?.pins.find(({ numbers, id }) => numbers.includes(pin) || id === pin)?.anchor;
      if (anchor === undefined) return [];
      const first = [...kicadStacksOf(part.id, part.value).get(anchor) ?? [anchor]].sort()[0] ?? anchor;
      return [{ name: `${part.id}.${pin}`, one: root, other: rootOf(`${part.id}.${first}`) }];
    });
    const said = pairedDifferences(paired, {
      joined: (a, b) => `${a} と ${b} は、KiCad の図面では別のネットですが、図ではつながります`,
      split: (a, b) => `${a} と ${b} は、KiCad の図面ではつながっていますが、図では切れます`,
    });
    return [...refused, ...said.slice(0, MAX_SAID).map((message) => fenceError(message, null)), ...(said.length > MAX_SAID ? [fenceError(`ほか ${said.length - MAX_SAID} 件のつながりが違います`, null)] : [])];
  });
}
