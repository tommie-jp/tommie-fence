// フェンス → KiCad の図、の 1 枚の点 (純関数)。
// 書けて KiCad が読める 15・つながり 50・名前と値 20・KiCad の標準の記号に割り当てた割合 15。
export const FULL = { opens: 15, nets: 50, parts: 20, native: 15 };
/** KiCad の記号でなく、この道具が作った記号のライブラリ。 */
const OWN = 'tommie-fence:';

const listed = (nodes) => [...new Set(nodes)].sort().join(' ');
/** 端が 2 つ以上あるネットだけ。 */
export const joined = (nets) => nets.map(listed).filter((net) => net.includes(' '));

/** フェンスのネットリストを、KiCad の名前とピンの番号で書き直す。電源の印と端子の名前は、部品ではないので除く。 */
export const fenceNets = (netlist, refs) => joined(netlist.map(({ refs: ends }) => ends.flatMap((end) => {
  const at = [...end].findIndex((letter, index) => letter === '.' && refs.has(end.slice(0, index)));
  const found = refs.get(at < 0 ? end : end.slice(0, at));
  if (found === undefined) return [];
  const pin = at < 0 ? '1' : end.slice(at + 1);
  return [`${found.reference}.${found.pins.get(pin) ?? `?${pin}`}`];
})));

/**
 * - `want` `got`: フェンスと KiCad のネット。`told`: 「KiCad では名前でつながる」と言った隠れた電源のピン
 * - `parts`: `{ name, value }` の並び。`comps`: KiCad の名前 → 値。`libs`: 使った記号
 * - `isBackSame`: 書いた図面を from-kicad で読み戻して、つながりが違うと言われなかったか
 */
export function grade({ refused, want, got, told = [], parts, comps, libs, isBackSame }) {
  if (refused !== null) return { score: 0, isSilent: false, reasons: [`断る: ${refused}`] };
  if (got === null) return { score: 0, isSilent: false, reasons: ['KiCad が読めない'] };
  const strip = (net) => net.split(' ').filter((node) => !told.includes(node));
  const [ours, theirs] = [joined(want.map(strip)), joined(got.map(strip))];
  const same = ours.filter((net) => theirs.includes(net)).length;
  const isSilent = same < ours.length || theirs.length !== ours.length;
  if (isSilent) return { score: 0, isSilent, reasons: ['黙って違うつながり'], lost: ours.filter((net) => !theirs.includes(net)).slice(0, 3), extra: theirs.filter((net) => !ours.includes(net)).slice(0, 3) };
  const changed = parts.filter(({ name, value }) => comps.get(name) === undefined || (value !== null && comps.get(name) !== value));
  const boxed = libs.filter((lib) => lib.startsWith(OWN)).length;
  const share = (count, all) => (all === 0 ? 1 : count / all);
  const score = FULL.opens + FULL.nets * (isBackSame ? 1 : 0.5) + FULL.parts * share(parts.length - changed.length, parts.length) + FULL.native * share(libs.length - boxed, libs.length);
  return { score, isSilent, boxed, reasons: [...(isBackSame ? [] : ['読み戻すとつながりが違う']), ...(changed.length > 0 ? ['名前か値が違う'] : []), ...(boxed > 0 ? ['箱の記号'] : [])], changed: changed.slice(0, 3) };
}
