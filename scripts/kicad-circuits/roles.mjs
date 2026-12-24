// ピンの役割 (データシート) と、KiCad の記号のピンの名前を突き合わせる。
import { lookupPinoutNames } from '../../packages/fence-kit/src/index.ts';
import { kicadCardOf, kicadCardPinNames } from '../../packages/kicad-symbols/src/index.ts';

/**
 * 番号 → 役割と、その出どころ。`pins` の無い部品は、同梱の部品カードの名前を使う。`card` は、同じ並びの別の型番のカード。
 * `as` は、資料の名前を回路ごとの番号に直す読み替え (CD4011B の `J` → `1Y`)。
 */
export function rolesOf(ref, part) {
  if (part.pins !== undefined) return { roles: new Map(part.pins.split(' ').map((one) => [one.slice(0, one.indexOf(':')), one.slice(one.indexOf(':') + 1)])), source: part.source };
  const names = part.card === undefined ? kicadCardPinNames(ref) : lookupPinoutNames(part.card)?.names ?? null;
  if (names === null) throw new Error(`${ref} にはピンの役割も部品カードもありません`);
  return { roles: new Map(names.map((name, index) => [String(index + 1), part.as?.[name] ?? name])), source: `部品カード ${part.card ?? kicadCardOf(ref)}` };
}

/** KiCad の飾り (`~{CS}` `IO_{1}`) を落とした名前。上線は頭の `/` にする。 */
export const plain = (name) => name.replace(/_\{([^}]*)\}/g, '$1').replace(/~\{([^}]*)\}/g, '/$1');

const SUPPLIES = { 'V+': ['VCC+', 'V+', 'VCC', 'VS', 'VDD'], 'V-': ['VCC-', 'V-', 'GND'] };

/** 名前の無いピンの、役割の形と KiCad の種類。アナログスイッチ (4066) の両端だけは向きが無い。 */
const NAMELESS = [
  [/^\d?([A-J]|OE)$|^\dE$|^OE\d$/, ['input']],
  [/^\d?Y$/, ['output', 'tri_state', 'open_collector']],
  [/^\d([YZA]|B\d)$/, ['passive', 'bidirectional']],
  [/^[A-F]IN$/, ['input']],
  [/^[A-F]OUT$/, ['output']],
  [/^NC$/, ['no_connect']],
];

/** 役割と名前が同じ物を指すか。**綴りの違いは、わけの言える物だけ通す** (残りは表の `kicad` に書く)。 */
function isSameName(role, pin, part) {
  const name = plain(pin.name);
  const wanted = part.kicad?.[role] ?? role;
  if (name === wanted || name === role || part.isSame === true) return true;
  if (part.isOneOf === true) return name.split('/').includes(wanted);
  // ユニットに分かれた記号は、名前に回路の番号を付けない (`1D` → `D`)。
  if (/^\/?\d/.test(wanted) && name === wanted.replace(/\d/, '')) return true;
  // 部品カードは上線を書かない。
  if (part.pins === undefined && name.replaceAll('/', '') === wanted.replaceAll('/', '')) return true;
  if (part.kind === 'opamp' || part.isAmp === true) {
    if (SUPPLIES[name]?.includes(role)) return true;
    if (name === '+' || name === '-') return new RegExp(`(IN|INPUT)?\\${name}$|^\\${name}INPUT$`).test(role) && !/^V/.test(role);
    if (name === '') return /OUT$|^OUT/.test(role) && ['output', 'open_collector'].includes(pin.electrical);
  }
  // ゲートの入出力には名前が無い。入力か出力かだけを見る (どのゲートの物かは `roleTroubles` が見る)。
  return name === '' && NAMELESS.some(([shape, kinds]) => shape.test(role) && kinds.includes(pin.electrical));
}

/** 役割と記号の食い違い。番号が足りない・余る、名前が違う、別のゲートに入っている。 */
export function roleTroubles(roles, symbol, part) {
  const pins = new Map(symbol.pins.map((pin) => [pin.number, pin]));
  // 使わないピン (NC) は、記号に描いてなくてもよい。
  const missing = [...roles.keys()].filter((number) => !pins.has(number) && roles.get(number) !== 'NC').map((number) => `${number} 番 (${roles.get(number)}) が記号に無い`);
  const extra = [...pins.keys()].filter((number) => !roles.has(number)).map((number) => `${number} 番 (${plain(pins.get(number).name)}) が資料に無い`);
  const wrong = [...roles].flatMap(([number, role]) => {
    const pin = pins.get(number);
    return pin === undefined || isSameName(role, pin, part) ? [] : [`${number} 番は資料では ${role}、記号では ${plain(pin.name) || `名無し (${pin.electrical})`}`];
  });
  // 役割の頭の数字 (`3A` の 3) は回路の番号。同じ番号の役割は、同じユニットに入っているはず。
  const units = Map.groupBy([...roles].filter(([number, role]) => /^\/?\d[A-Z]/.test(role) && pins.has(number)), ([, role]) => /\d/.exec(role)[0]);
  const split = symbol.units === 1 ? [] : [...units].flatMap(([gate, some]) => {
    const used = new Set(some.map(([number]) => pins.get(number).unit));
    return used.size === 1 ? [] : [`${gate} 番の回路のピンが、記号では ${used.size} つのユニットに分かれている`];
  });
  return [...missing, ...extra, ...wrong, ...split];
}
