/**
 * **ほかのフェンスの書き方**を書いたときの、直し方。
 *
 * 同じ回路を、回路図・ブレッドボード・ユニバーサル基板の 3 枚に続けて描くのがふつうの使い方で、
 * 書き手 (AI) は直前に書いたフェンスの書き方を次へ持ち込む。`npn` を基板の図に、`transistor` を回路図に
 * 書いたときに「知らない種類です」と一覧を返すと、どれに直すかを推し量ることになる。
 * **ここでは、このフェンスではどう書くかを 1 文で返す** (52 の docs/223 の A2)。
 *
 * 呼ぶのは**断ると決まってから** (読める綴りをここで断らない)。当たらなければ null で、呼ぶ側の文面のまま。
 */

/** 回路図の種類 → 基板の図での書き方。 */
const ON_BOARD: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    ['npn', 'pnp', 'nmos', 'pmos', 'njfet', 'pjfet', 'nmos-e', 'pmos-e', 'nmos-d', 'pmos-d', 'nigbt', 'pigbt']
      .map((kind) => [kind, 'transistor と書き、型番を穴の後ろに書きます (例: transistor f5 f6 f7 2SC1815)']),
  ),
  ...Object.fromEntries(
    ['and', 'or', 'nand', 'nor', 'xor', 'xnor', 'not', 'buffer']
      .map((kind) => [kind, 'IC を丸ごと置きます (例: dip14 e5 74HC00)']),
  ),
  opamp: 'IC を丸ごと置きます (例: dip8 e5 LM358)',
  ic: 'dipN と書き、型番を穴の後ろに書きます (例: dip8 e5 NE555)',
  kicad: 'dipN か transistor と書き、型番を穴の後ろに書きます (例: dip8 e5 NE555)',
  'nmos-dg': '変換基板に載せた形で、dip4 か sip4 と書きます',
  'ceramic-filter': 'sip3 と書き、型番を穴の後ろに書きます (例: sip3 e5 SFU455B)',
  'capacitor-var': 'capacitor/trimmer と書きます',
  'resistor-var': 'potentiometer と書きます (穴は 3 つ)',
  spdt: 'slide-switch と書きます (穴は 3 つ)',
  ...Object.fromEntries(
    ['ground', 'gnd', 'vcc', 'vee', 'port'].map((kind) => [kind, '部品としては置きません。電源と GND へは配線を引きます']),
  ),
  ...Object.fromEntries(
    ['vsource', 'sine', 'square', 'triangle', 'isource', 'ammeter', 'voltmeter', 'ohmmeter', 'wattmeter']
      .map((kind) => [kind, '基板の外の機器として、マップ形式で書きます (type: device と pins:)']),
  ),
};

/** 基板の図の種類 → 回路図での書き方。 */
const ON_SCHEMATIC: Readonly<Record<string, string>> = {
  transistor: 'npn / pnp / nmos / pmos / njfet / pjfet のどれかを書き、型番を番地の後ろに書きます (例: npn 5,3 2SC1815)',
  'capacitor/electrolytic': 'ecap と書きます',
  'capacitor/trimmer': 'capacitor-var と書きます',
};

const lookup = (table: Readonly<Record<string, string>>, key: string): string | null =>
  (Object.hasOwn(table, key) ? table[key] ?? null : null);

/** 基板の図に、回路図の種類を書いたとき。 */
export function boardSpellingFor(kind: string): string | null {
  const how = lookup(ON_BOARD, kind);
  return how === null ? null : `${kind} は回路図の種類です。基板の図では、${how}`;
}

/** 回路図に、基板の図の種類を書いたとき。`isKind` は回路図の種類か (`resistor/half` → `resistor` を言うため)。 */
export function schematicSpellingFor(kind: string, isKind: (name: string) => boolean): string | null {
  const how = lookup(ON_SCHEMATIC, kind);
  if (how !== null) return `${kind} は基板の図の種類です。回路図では、${how}`;

  const [name = '', look, ...more] = kind.split('/');
  if (look === undefined || look === '' || more.length > 0) return null;
  const base = lookup(ON_SCHEMATIC, name);
  if (base !== null) return `「種類/姿」は基板の図の書き方です。回路図では、${base}`;
  return isKind(name) ? `「種類/姿」は基板の図の書き方です。回路図では、姿を書かずに ${name} と書きます` : null;
}

/** 回路図の番地の形 (`5,1` `2.5,1`)。 */
const SCHEMATIC_ADDRESS = /^\d+(?:\.\d+)?,\d+(?:\.\d+)?$/;

/** 基板の図の、穴を書く所に回路図の番地を書いたとき。`example` はその基板の穴の例。 */
export const schematicAddressOnBoard = (token: string, example: string): string | null =>
  (SCHEMATIC_ADDRESS.test(token) ? `${token} は回路図の番地です。基板の図では、穴の番地で書きます (例: ${example})` : null);

/** 基板の図の配線に、回路図の折れ線の演算子を書いたとき。語として立っている物だけを見る。 */
export const bentWireOnBoard = (line: string): string | null => {
  const found = line.split(/\s+/).find((word) => word === '-|' || word === '|-');
  return found === undefined ? null : `${found} は回路図の配線の書き方です。基板の図では -- だけを書きます`;
};
