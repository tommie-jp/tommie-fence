import { twoLeadEnd, twoLeadEndNames } from 'fence-kit';
import { safeToken } from '../errors.ts';
import { KICAD } from '../kicadPart.ts';
import { lookupPin, partTypeOf, pinRefName } from '../parts.ts';
import type { MultiTerminalPart, PartSpec, TwoTerminalPart } from '../types.ts';
import type { GivenSubckt } from './givenSubckt.ts';
import type { SpiceSetting } from './spec.ts';

/**
 * 渡された `.subckt` を、図の部品につなぐ。
 *
 * **足の並びを推測しない** — 入れ違えるとエラーにならずに違う数が出る。`spice:` の `nodes=` に書かれた順で結ぶ。
 * 書いていなければ、`.subckt` の足の名前が図のピンの名前と全部合うときだけ、名前で結ぶ。
 * 番号だけの足 (`1 2 3`) は、図のピンの番号と同じとは限らない (モデルの中の節点の番号のことが多い) ので、合っていても結ばない。
 *
 * 1 つの箱に同じ回路がいくつも入っている IC に、1 回路ぶんのモデルを当てるときは、`nodes=` の組を `;` で並べる。
 * KiCad のユニットに分かれた記号では、組をユニットごとに書いてもよく、ほかのユニットのピン (電源など) も指せる。
 */
export type SubcktDeck = {
  readonly conducts: (readonly [string, string])[];
  readonly placed: { readonly part: string; readonly subckt: GivenSubckt }[];
  refuse(part: PartSpec, message: string): void;
  assume(message: string, line?: number | null): void;
  add(letter: string, part: string, rest: string, listed?: boolean): string;
  subcktName(subckt: GivenSubckt): string;
};
export type SubcktPart = TwoTerminalPart | MultiTerminalPart;

/** 図のピン 1 本。`node` はつながっていなければ null。 */
type Pin = { readonly key: string; readonly label: string; readonly node: string | null };
type Leads = { readonly part: SubcktPart; readonly pins: readonly Pin[]; readonly find: (word: string) => Pin | undefined };

/** 部品の型番: `model=` → 値 → KiCad の記号の名前。 */
export const partNumberOf = (part: PartSpec, setting: SpiceSetting): string | null => {
  if (setting.model !== undefined) return setting.model;
  if (part.kind !== 'multi-terminal' || part.type !== KICAD) return part.kind === 'one-terminal' ? null : part.value;
  return part.kicadValue ?? part.value?.split('/')[1] ?? null;
};

/** 部品のピンと、その節点。`nodeOf` は、2 端子なら端の番号 (`0` `1`)、多端子ならアンカーを受ける。 */
export function leadsOf(part: SubcktPart, nodeOf: (part: SubcktPart, end: 0 | 1 | string) => string | null): Leads {
  const type = partTypeOf(part);
  if (part.kind === 'two-terminal') {
    const pins = ([0, 1] as const).map((end): Pin => ({ key: `${part.id}.${end}`, label: String(end + 1), node: nodeOf(part, end) }));
    // つまみのように、端のほかにもピンのある 2 端子がある。
    const more = [...new Set(Object.values(type?.pins ?? {}))].map((anchor): Pin => ({ key: `${part.id}.${anchor}`, label: pinRefName(type, anchor), node: nodeOf(part, anchor) }));
    return {
      part, pins: [...pins, ...more],
      find: (word) => {
        const end = twoLeadEnd(part.type, word);
        const anchor = type === null ? null : lookupPin(type, word);
        return end !== null ? pins[end] : more.find(({ key }) => key === `${part.id}.${anchor}`);
      },
    };
  }
  const pins = [...new Set(Object.values(type?.pins ?? {}))].map((anchor): Pin => ({ key: `${part.id}.${anchor}`, label: pinRefName(type, anchor), node: nodeOf(part, anchor) }));
  return {
    part, pins,
    find: (word) => {
      const anchor = type === null ? null : lookupPin(type, word);
      return pins.find(({ key }) => key === `${part.id}.${anchor}`);
    },
  };
}

const SHOWN_PINS = 24;
const wordsOf = (all: readonly Leads[]): string => {
  const names = all.flatMap(({ part, pins }) => (part.kind === 'two-terminal' ? [twoLeadEndNames(part.type)] : [...new Set(pins.map(({ label }) => safeToken(label)))]));
  return `${names.slice(0, SHOWN_PINS).join(' / ')}${names.length > SHOWN_PINS ? ' など' : ''}`;
};

/** 1 つの箱 (ユニットに分かれた記号なら、置いたユニットの全部) に当てる。`settings` は `units` と同じ並び。 */
export function placeSubckt(deck: SubcktDeck, units: readonly Leads[], subckt: GivenSubckt, settings: readonly SpiceSetting[]): void {
  const [first] = units;
  if (first === undefined) return;
  const name = safeToken(subckt.name);
  const order = subckt.pins.map(safeToken).join(' / ');
  const example = `spice: に ${first.part.id}: nodes=… と書き、.subckt の足の順 (${order}) に、つながる図のピンの名前をコンマで並べます (図のピン: ${wordsOf(units)})`;

  const written = units.flatMap((unit, index) => (settings[index]?.nodes ?? []).map((words) => ({ unit, words })));
  const isWritten = written.length > 0;
  const jobs = isWritten ? written : [{ unit: first, words: subckt.pins }];
  const used = new Set<string>();
  const seen = new Set<string>();
  for (const { unit, words } of jobs) {
    if (words.length !== subckt.pins.length) {
      return deck.refuse(unit.part, `nodes= は ${words.length} 本ですが、${name} の .subckt の足は ${subckt.pins.length} 本です。${example}`);
    }
    const chosen: (Pin | undefined)[] = [];
    for (const word of words) {
      if (!isWritten && /^\d+$/.test(word)) {
        chosen.push(undefined);
        continue;
      }
      const others = units.filter((other) => other !== unit).flatMap((other) => other.find(word) ?? []);
      const mine = unit.find(word);
      // 自分のユニットに無ければ、同じ箱のほかのユニットから。どれか決まらなければ、番号で書かせる。
      if (others.length > (isWritten && mine !== undefined ? Infinity : mine === undefined ? 1 : 0)) {
        return deck.refuse(unit.part, `${safeToken(word)} という名前のピンが、いくつものユニットにあります。nodes= にピンの番号で書きます。${example}`);
      }
      chosen.push(mine ?? others[0]);
    }
    const missing = words.filter((_, index) => chosen[index] === undefined);
    if (missing.length > 0) {
      return deck.refuse(unit.part, `${isWritten ? `nodes= の ${missing.map(safeToken).join(' / ')} というピンが図にありません` : `${name} の .subckt の足が、図のどのピンか決まりません`}。${example}`);
    }
    const pins = chosen as readonly Pin[];
    if (new Set(pins.map(({ key }) => key)).size < pins.length) return deck.refuse(unit.part, `同じピンが 2 度出てきます。${example}`);
    const loose = pins.filter(({ node }) => node === null);
    if (loose.length > 0) return deck.refuse(unit.part, `つながっていないピンがあります: ${loose.map(({ label }) => safeToken(label)).join(' / ')}`);
    const nodes = pins.map(({ node }) => node ?? '0');
    pins.forEach(({ key, node }) => {
      seen.add(key);
      used.add(node ?? '0');
    });

    deck.add('X', unit.part.id, `${nodes.join(' ')} ${deck.subcktName(subckt)}`);
    deck.placed.push({ part: unit.part.id, subckt });
    const at = (index: number): string => (index < 0 ? '0' : nodes[index] ?? '0');
    for (const [a, b] of subckt.conducts) deck.conducts.push([at(a), at(b)]);
    const pairs = subckt.pins.map((pin, index) => `${safeToken(pin)}=${safeToken(pins[index]?.label ?? '')}`).join('・');
    const dropped = subckt.dropped.length === 0 ? '' : `。計算に使わない鍵は落としました: ${subckt.dropped.map(safeToken).join(' / ')}`;
    const unused = subckt.unused === 0 ? '' : `。渡された字のうち、使わない .subckt ${subckt.unused} 個は読んでいません`;
    deck.assume(`${unit.part.id} は、渡された ${name} の .subckt で回します (.subckt の足=図のピン: ${pairs}${isWritten ? '' : '。名前が同じなので、それで結びました'}。モデルの利用条件は、渡した人が確かめます${dropped}${unused}${subckt.said.map((one) => `。${one}`).join('')})`, unit.part.line);
  }
  // 当てていないピンに線があれば断る (黙って落とすと、別の回路の答えになる)。
  for (const { part, pins } of units) {
    const stray = pins.filter(({ key, node }) => !seen.has(key) && node !== null && !used.has(node));
    if (stray.length > 0) {
      deck.refuse(part, `${name} の .subckt に無いピンに線がつながっています: ${stray.map(({ label }) => safeToken(label)).join(' / ')} (同じ回路がいくつも入っている IC なら、nodes= の組を ; で並べます)`);
    }
  }
}
