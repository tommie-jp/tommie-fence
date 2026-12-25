// 図 1 枚を読み、壊す所を選ぶのに要る物 (ピンの種類・線の端・ユニット・端子) をそろえる。
import { compileCircuit, writeKicadSchematic } from '../../packages/circuit-fence/src/core/index.ts';
import { buildCircuit } from '../../packages/circuit-fence/src/core/model/circuit.ts';
import { formatAddress } from '../../packages/circuit-fence/src/core/model/address.ts';
import { parseFence } from '../../packages/circuit-fence/src/core/parser/parseFence.ts';
import { pinRefName, partTypeOf } from '../../packages/circuit-fence/src/core/parts.ts';
import { readSheet } from '../../packages/circuit-fence/src/core/sch/readSheet.ts';
import { kicadUnitId, withCards } from '../../packages/fence-kit/src/index.ts';

const baseOf = (id) => kicadUnitId(id)?.base ?? id;

/** KiCad の名前 → ピンの番号 → 種類。書いた図面に埋めてある記号から読む。 */
function typesOf(text) {
  const sheet = readSheet(text);
  if (!sheet.ok) return new Map();
  return new Map(sheet.value.symbols.map(({ reference, unit, shape }) => [
    `${reference}/${unit}`,
    new Map((sheet.value.library.get(shape)?.pins ?? []).filter((pin) => pin.unit === 0 || pin.unit === unit).map(({ number, electrical }) => [number, electrical])),
  ]));
}

const endOf = (endpoint, text) => (endpoint.kind === 'pin' ? { text, id: endpoint.part, pin: endpoint.pin } : { text, at: formatAddress(endpoint.address) });

/** 測れない図 (読めない所がある・線が無い・書き出せない・検査を外してある) は null。 */
export const materialOf = (source, cards) => withCards(cards, () => {
  const compiled = compileCircuit(source, cards === undefined ? {} : { cards });
  const { circuit, errors } = buildCircuit(parseFence(source).doc);
  if (errors.length + compiled.errors.length > 0 || circuit.wires.length === 0 || /^\s+check:\s*off\s*$/m.test(source)) return null;
  const { text, refs } = writeKicadSchematic(source, { cards, project: 'base' });
  if (text === null) return null;

  const wires = circuit.wires.map(({ line, from, to, operator, spelling }) => ({ line, operator, ends: [endOf(from, spelling[0]), endOf(to, spelling[1])] }));
  const types = typesOf(text);
  const netOf = new Map(compiled.netlist.flatMap(({ name, refs: ends }) => ends.map((end) => [end, name])));
  const partOf = new Map(circuit.parts.map((part) => [part.id, part]));
  const seen = new Map(wires.flatMap(({ ends }) => ends).filter(({ id }) => id !== undefined).map((end) => [`${end.id} ${end.pin}`, end]));
  const pins = [...seen.values()].flatMap((end) => {
    const ref = refs.get(end.id);
    const name = pinRefName(partTypeOf(partOf.get(end.id)), end.pin);
    const number = ref?.pins.get(name);
    if (ref === undefined || number === undefined) return [];
    return [{ ...end, name, type: types.get(`${ref.reference}/${ref.unit}`)?.get(number) ?? 'passive', net: netOf.get(`${end.id}.${name}`) ?? null }];
  });
  return {
    source, text, refs, wires, pins, netlist: compiled.netlist,
    units: circuit.parts.filter(({ type, id }) => type === 'kicad' && kicadUnitId(id) !== null).map(({ id, line }) => ({ id, base: baseOf(id), line })),
    ports: circuit.parts.filter(({ type }) => type === 'port').map(({ id, at }) => ({ id, at: formatAddress(at) })),
  };
});
