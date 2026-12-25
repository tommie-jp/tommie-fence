import { KICAD_SYMBOL_LIMITS, isSafeKicadName, childOf, childrenOf, isList, numberAt, parseSexpr, readKicadSymbol, wordAt } from 'fence-kit';
import type { KicadPin, SList } from 'fence-kit';
import { fail, ok } from '../errors.ts';
import type { Result } from '../types.ts';
import { readBusLabels } from './buses.ts';
import { oldSheetProblem } from './legacy.ts';
import { isOn, placedPins } from './placed.ts';
import { isSameSpot, netText, spotKey } from './sheet.ts';
import type { Dropped, LibPin, LibSymbol, Mm, Sheet, SheetLabel, SheetSymbol } from './sheet.ts';

/** `.kicad_sch` の字を図面の中間の形に読む (52 の docs/215)。**他人の書いたファイル**なので、数に上限を置く。 */
export const SHEET_LIMITS = { symbols: 2_000, wires: 10_000, junctions: 5_000, labels: 2_000, noConnects: 5_000, library: 500 } as const;
/** 欄 1 つの字数。読む側の正規表現が長い字で遅くならず、変数の展開で膨らまないように切る。 */
const FIELD_LENGTH = 1_000;

/** 図に写す字。改行と制御文字は空白にする — フェンスの行を割って、別の行や Markdown を書き足せてしまう。 */
const plainText = (text: string): string => text.slice(0, FIELD_LENGTH).replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');

/** 線が無くても名前でつながる、隠れた電源のピンの名前。 */
export const hiddenNetOf = (pin: Pick<KicadPin, 'hidden' | 'electrical' | 'name'>): string | null =>
  (pin.hidden && pin.electrical === 'power_in' && pin.name !== '' && pin.name !== '~' ? netText(pin.name) : null);

const NO_LIST: SList = { line: 1, items: [], from: 0, to: 0 };
const child = (list: SList, head: string): SList => childOf(list, head) ?? NO_LIST;
const spotOf = (list: SList): Mm => [numberAt(child(list, 'at'), 1), numberAt(child(list, 'at'), 2)];

const wordsOf = ({ items }: SList): readonly string[] => items.filter((item): item is string => !isList(item)).slice(0, KICAD_SYMBOL_LIMITS.pins);

/** 記号の本体と、ユニットごとの塊のピン。 */
const pinNodes = (node: SList): readonly SList[] => [node, ...childrenOf(node, 'symbol')].flatMap((one) => childrenOf(one, 'pin'));

/** 読み手が断った記号の、ピンの置き場だけ。 */
const barePins = (node: SList): readonly LibPin[] => pinNodes(node).slice(0, KICAD_SYMBOL_LIMITS.pins).map((pin) => ({
  number: wordAt(child(pin, 'number'), 1) || '1', electrical: wordAt(pin, 1) ?? '', unit: 0, hiddenNet: null,
  x: numberAt(child(pin, 'at'), 1), y: numberAt(child(pin, 'at'), 2), angle: numberAt(child(pin, 'at'), 3),
}));

function powerNameOf(node: SList): string | null {
  const pin = pinNodes(node).find((one) => wordAt(one, 1) === 'power_in');
  const name = pin === undefined ? undefined : wordAt(child(pin, 'name'), 1);
  return name === undefined || name === '' || name === '~' ? null : name;
}

/** 参照と、手元のファイルの名前に使える字だけにした、記号の名前 (`0402,100nF` → `0402_100nF`)。 */
const safeName = (name: string): string => (isSafeKicadName(name) ? name : name.replace(/[^\w.+#-]/g, '_').replace(/\.{2,}/g, '_'));

/** 仮の番号の頭の字。その記号の番号にも名前にも無い物を選ぶ。 */
const PREFIXES = ['X', 'NP', 'NOPIN'];

/** 番号の無いピンに、書いてある順に仮の番号を付ける。番号が無いと、フェンスからもネットリストからも指せない。 */
function numbered(node: SList, block: string): { readonly block: string; readonly made: readonly string[] } {
  const words = pinNodes(node).flatMap((pin) => [wordAt(child(pin, 'number'), 1) ?? '', wordAt(child(pin, 'name'), 1) ?? '']);
  const prefix = PREFIXES.find((head) => !words.some((word) => word.startsWith(head))) ?? 'NOPIN_';
  const made: string[] = [];
  const filledIn = block.replace(/\(number\s+""/g, () => {
    made.push(`${prefix}${made.length + 1}`);
    return `(number "${prefix}${made.length}"`;
  });
  return { block: filledIn, made };
}

function librarySymbol(node: SList, text: string): LibSymbol {
  const libId = wordAt(node, 1) ?? '';
  const written = libId.includes(':') ? libId.slice(libId.indexOf(':') + 1) : libId;
  const name = safeName(written);
  const { block, made } = numbered(node, text.slice(node.from, node.to).replace(`(symbol "${libId}"`, () => `(symbol "${name}"`).replaceAll(`(symbol "${written}_`, () => `(symbol "${name}_`));
  const library = `(kicad_symbol_lib (version 20250114) (generator "tommie-fence")\n${block}\n)\n`;
  const read = readKicadSymbol(name, (wanted) => (wanted === name ? library : null));
  return {
    libId, name, madeNumbers: made, isPower: childOf(node, 'power') !== undefined, isJumper: wordAt(child(node, 'duplicate_pin_numbers_are_jumpers'), 1) === 'yes', jumpers: childOf(node, 'jumper_pin_groups')?.items.filter(isList).map(wordsOf) ?? [], powerName: powerNameOf(node), text: library,
    ...(read.ok
      ? { symbol: read.value, error: null, pins: read.value.pins.map((pin) => ({ ...pin, hiddenNet: hiddenNetOf(pin) })), units: read.value.units }
      : { symbol: null, error: read.error, pins: barePins(node), units: 1 }),
  };
}

function fieldsOf(node: SList): Readonly<Record<string, string>> {
  return Object.fromEntries(childrenOf(node, 'property').map((one) => [wordAt(one, 1) ?? '', plainText(wordAt(one, 2) ?? '')]));
}

/** KiCad は `${SIM.PARAMS}` のような変数を、同じ部品の欄の中身に開いて見せる。 */
function filled(text: string, fields: Readonly<Record<string, string>>): string {
  const byName = new Map(Object.entries(fields).map(([key, value]) => [key.toLowerCase(), value]));
  return plainText(text.replace(/\$\{([^{}]+)\}/g, (all, name: string) => byName.get(name.toLowerCase()) ?? all));
}

/**
 * シートごとに付けた名前とユニット (`instances`)。**KiCad は `Reference` の欄より、こちらを使う**: 自分のシートの物、
 * 無ければ (子のシートだけを開いたとき) 1 つめ。同じ子のシートを何度も使う図面では、欄は最後に開いた所の名前のまま残る。
 */
function instanceOf(node: SList, sheetId: string): SList | null {
  const paths = childrenOf(child(node, 'instances'), 'project').flatMap((project) => childrenOf(project, 'path'));
  return paths.find((path) => wordAt(path, 1) === `/${sheetId}`) ?? paths[0] ?? null;
}

function placedSymbol(node: SList, sheetId: string): SheetSymbol {
  const instance = instanceOf(node, sheetId) ?? NO_LIST;
  const libId = wordAt(child(node, 'lib_id'), 1) ?? '';
  const fields = fieldsOf(node);
  const mirror = wordAt(child(node, 'mirror'), 1);
  return {
    libId, shape: wordAt(child(node, 'lib_name'), 1) ?? libId, at: spotOf(node), angle: numberAt(child(node, 'at'), 3),
    mirror: mirror === 'x' || mirror === 'y' ? mirror : null, unit: numberAt(child(instance, 'unit'), 1, numberAt(child(node, 'unit'), 1, 1)),
    isAlternate: Math.max(numberAt(child(node, 'convert'), 1, 1), numberAt(child(node, 'body_style'), 1, 1)) > 1,
    reference: plainText(wordAt(child(instance, 'reference'), 1) ?? '') || (fields.Reference ?? ''), value: filled(fields.Value ?? '', fields), fields,
    excludeFromSim: wordAt(child(node, 'exclude_from_sim'), 1) === 'yes', isOnBoard: wordAt(child(node, 'on_board'), 1) !== 'no', line: node.line,
  };
}

const segmentsOf = (node: SList): readonly (readonly [Mm, Mm])[] => {
  const spots = childrenOf(child(node, 'pts'), 'xy').map((one): Mm => [numberAt(one, 1), numberAt(one, 2)]);
  return spots.slice(1).map((to, index) => [spots[index] ?? to, to]);
};

const labelOf = (node: SList): SheetLabel => ({ text: netText(plainText(wordAt(node, 1) ?? '')), at: spotOf(node), line: node.line });

const DROPPED: readonly (readonly [head: string, what: string])[] = [
  ['sheet', '子のシート'], ['bus', 'バス'], ['text', '注釈の字'], ['text_box', '注釈の字の箱'], ['image', '絵'], ['table', '表'],
  ['polyline', '飾りの線'], ['rectangle', '飾りの四角'], ['circle', '飾りの円'], ['arc', '飾りの弧'],
];
const droppedOf = (root: SList): readonly Dropped[] => DROPPED.flatMap(([head, what]) => {
  const found = childrenOf(root, head);
  if (found[0] === undefined) return [];
  const files = head === 'sheet' ? found.map(fieldsOf).map((fields) => fields.Sheetfile ?? fields['Sheet file'] ?? '').filter((file) => file !== '') : [];
  return [{ what, count: found.length, line: found[0].line, ...(files.length > 0 ? { files: [...new Set(files)] } : {}) }];
});

/** 多すぎる物があれば、その言い分。 */
function tooMany(counts: Readonly<Record<keyof typeof SHEET_LIMITS, number>>): string | null {
  const names = { symbols: '記号', wires: '線', junctions: '丸', labels: '名札', noConnects: 'つながない印', library: '記号の種類' } as const;
  const over = (Object.keys(SHEET_LIMITS) as (keyof typeof SHEET_LIMITS)[]).find((key) => counts[key] > SHEET_LIMITS[key]);
  return over === undefined ? null : `図面の${names[over]}が多すぎます (${counts[over]} 個。${SHEET_LIMITS[over]} 個まで)`;
}

export function readSheet(text: string): Result<Sheet> {
  const legacy = oldSheetProblem(text);
  if (legacy !== null) return fail(legacy, 1);
  const parsed = parseSexpr(text);
  if (!parsed.ok) return fail(`KiCad の回路図を読めません: ${parsed.error}`, parsed.line);
  const root = parsed.value;
  if (root.items[0] !== 'kicad_sch') return fail('KiCad の回路図 (.kicad_sch) ではありません (先頭が kicad_sch でない)', root.line);

  const inside = root.items.filter(isList);
  const [symbols, wires, junctions] = ['symbol', 'wire', 'junction'].map((head) => childrenOf(root, head)) as [readonly SList[], readonly SList[], readonly SList[]];
  // 並びは、種類ごと (ローカル・グローバル・階層) に書かれた順。
  const labels = ['label', 'global_label', 'hierarchical_label'].flatMap((head) => inside.filter((one) => one.items[0] === head));
  const noConnects = childrenOf(root, 'no_connect');
  const library = childrenOf(child(root, 'lib_symbols'), 'symbol');
  const segments = wires.flatMap(segmentsOf);
  const problem = tooMany({ symbols: symbols.length, wires: segments.length, junctions: junctions.length, labels: labels.length, noConnects: noConnects.length, library: library.length });
  if (problem !== null) return fail(problem, 1);
  const seen = { labels: labels.map(labelOf), buses: childrenOf(root, 'bus').flatMap(segmentsOf).slice(0, SHEET_LIMITS.labels), junctions: junctions.map(spotOf) };
  const symbolsOf = new Map(library.map((node) => librarySymbol(node, text)).map((one) => [one.libId, one]));
  const placed = symbols.filter((node) => childOf(node, 'lib_id') !== undefined).map((node) => placedSymbol(node, wordAt(child(root, 'uuid'), 1) ?? ''));
  const pinSpots = new Set(seen.buses.length === 0 ? [] : placed.flatMap((one) => { const found = symbolsOf.get(one.shape); return found === undefined ? [] : placedPins(found, one).map(({ at }) => spotKey(at)); }));
  const isWired = (at: Mm): boolean => pinSpots.has(spotKey(at)) || segments.some((wire) => wire.some((end) => isSameSpot(end, at)) || isOn(wire, at));
  const aliases = new Map(childrenOf(root, 'bus_alias').slice(0, SHEET_LIMITS.library).map((node) => [wordAt(node, 1) ?? '', wordsOf(child(node, 'members'))]));
  const { labels: kept, dropped, unread, renamed } = readBusLabels(seen.labels, seen.buses, seen.junctions, { aliases, isWired });
  return ok({
    version: numberAt(child(root, 'version'), 1),
    library: symbolsOf, symbols: placed,
    wires: segments, junctions: seen.junctions, labels: kept, renamed, unread,
    noConnects: noConnects.map(spotOf), dropped: [...droppedOf(root), ...(dropped[0] === undefined ? [] : [{ what: 'バスの名札', count: dropped.length, line: dropped[0].line }])],
  });
}
