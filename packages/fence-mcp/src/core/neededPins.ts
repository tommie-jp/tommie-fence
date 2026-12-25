/**
 * **一部だけをつないだ部品の、つなぎ忘れたピン。** 使わないピンがあるのが普通の IC やマイコンボードでは、空いたピンを
 * 全部言うと正しい図の大半が叱られる。ここで言うのは「この相手をつないだなら、こちらも要る」と部品の働きから決まる物だけ
 * (トランジスターの 3 本・オペアンプの 2 つの入力・可変抵抗の摺動子・コイルの両端など)。
 *
 * 境は正しい図で決めた: 例と教科書のブレッドボード図 900 枚で、3 本のうち 1 本が空いたトランジスターは 1 つも無い。
 */
type Need = {
  /** このどれかをつないであれば、 */
  readonly when: readonly string[];
  /** これが要る。 */
  readonly need: readonly string[];
  /** 何本つないであればよいか。書かなければ全部。 */
  readonly least?: number;
};

/** 全部のピンをつないで初めて働く部品。 */
const WHOLE = /^(transistor|npn|pnp|[np]mos|[np]jfet|[np]igbt|thyristor|triac|ic3|sip3|regulator|button|reed)/;
const VARIABLE = /^(potentiometer|trimmer$)/;
const CHANGEOVER = /^(slide-switch|spdt)/;
const PAIRED = /^(relay|photocoupler)/;
/** マイコンと FPGA の基板。電源は USB から取れるが、GND は要る。 */
const BOARD = /^(pico|tang-nano)/;

const EARTH = /^A?GND[\d_]*$/i;
const RETURN = /^([-−]|OUT-)$/;
/** 電源を受けるピン。どれか 1 つに来ていればよい。 */
const TAKES = /^V(CC|DD|IN)$/i;
/** 電圧で書いたピン (`5V` `3V3`)。これのある基板は、USB などから自分の電源を取れる。 */
const VOLTS = /^\+?\d+(\.\d+)?V\d*$/i;
/** USB シリアル変換の基板。電源は USB から来る。 */
const FROM_USB = /^(DTR|RTS|CTS)#?$/i;

/** オペアンプの入力と出力。型番ごとに綴りが違う (`IN1+` `1IN+` `VINA+` `AIN+`)。
 * LM386 の `+INPUT` `-INPUT` は中で GND へ引いてあり、片方を空けてもよいので見ない。 */
function amplifierPin(name: string): { readonly unit: string; readonly isInput: boolean } | null {
  const lead = /^([1-4A-D])(IN[+-]|OUT)$/i.exec(name);
  if (lead !== null) return { unit: lead[1]!, isInput: /^IN/i.test(lead[2]!) };
  const tail = /^V?(?:IN([1-4A-D]?)[+-]|OUT([1-4A-D]?))$/i.exec(name);
  return tail === null ? null : { unit: tail[1] ?? tail[2] ?? '', isInput: tail[1] !== undefined };
}

function amplifierNeeds(names: readonly string[]): Need[] {
  const pins = names.flatMap((name) => {
    const pin = amplifierPin(name);
    return pin === null ? [] : [{ name, ...pin }];
  });
  return [...new Set(pins.map(({ unit }) => unit))].flatMap((unit) => {
    const own = pins.filter((pin) => pin.unit === unit);
    const need = own.filter(({ isInput }) => isInput).map(({ name }) => name);
    // + と − の 2 本がそろう物だけ (`IN` `OUT` の電源 IC などは別)。
    return need.length === 2 ? [{ when: own.map(({ name }) => name), need }] : [];
  });
}

/** 論理ゲート (`1A` `1B` → `1Y`)。CMOS の入力は、空けると出力が決まらない。 */
function gateNeeds(names: readonly string[]): Need[] {
  return names.filter((name) => /^\dY$/.test(name)).flatMap((output) => {
    const need = names.filter((name) => name[0] === output[0] && /^\d[A-D]$/.test(name));
    return need.length === 0 ? [] : [{ when: [output, ...need], need }];
  });
}

/** 両端のある組 (巻線・フォトカプラの片側・DIP スイッチの 1 回路)。片方をつないだら、もう片方も要る。 */
const bothEnds = (pairs: readonly (readonly string[])[], names: readonly string[]): Need[] =>
  pairs.filter((pair) => pair.length === 2 && pair.every((name) => names.includes(name))).map((pair) => ({ when: pair, need: pair }));

/** GND が何本もある基板でも、1 本つないであればよい。 */
const earthNeeds = (names: readonly string[]): Need[] => {
  const need = names.filter((name) => EARTH.test(name));
  return need.length === 0 ? [] : [{ when: names, need, least: 1 }];
};

/**
 * 機器のピン。モジュールの図では、実物のピンを使わない物まで並べるのが普通なので、**無いと働かない物だけ**を言う
 * (帰り道の GND・受ける側の電源・2 本で 1 組の信号)。2 ピンの機器は、どちらも要る。
 */
function deviceNeeds(names: readonly string[]): Need[] {
  if (names.length === 2) return [{ when: names, need: names }];
  // − を持つ電源の GND は大地で、つながずに使える。
  const returns = names.filter((name) => RETURN.test(name));
  const takes = names.filter((name) => TAKES.test(name));
  const signals = names.filter((name) => !TAKES.test(name) && !EARTH.test(name));
  const ownPower = names.some((name) => VOLTS.test(name) || FROM_USB.test(name));
  return [
    ...(returns.length > 0 ? [{ when: names, need: [...returns, ...names.filter((name) => EARTH.test(name))], least: 1 }] : earthNeeds(names)),
    ...(takes.length === 0 || ownPower ? [] : [{ when: signals, need: takes, least: 1 }]),
    ...bothEnds([['SDA', 'SCL'], ['1+', '1-'], ['2+', '2-']], names),
  ];
}

/** 巻線の両端。中点 (`CT`) のある側は、3 本のうち 2 本を使えばよい。 */
function windingNeeds(names: readonly string[]): Need[] {
  return ['A', 'B'].flatMap((side) => {
    const need = [`${side}1`, `${side}2`, ...(side === 'B' ? ['CT', 'BCT'] : ['ACT'])].filter((name) => names.includes(name));
    return need.length < 2 ? [] : [{ when: need, need, least: 2 }];
  });
}

function needsOf(type: string, names: readonly string[]): Need[] {
  if (type === 'device') return deviceNeeds(names);
  if (BOARD.test(type)) return earthNeeds(names);
  // 型番の無い `sip3` はただのピンの列 (ジャンパーやコネクタ) で、空くピンがあってよい。
  if (WHOLE.test(type)) return names.every((name) => /^\d+$/.test(name)) ? [] : [{ when: names, need: names }];
  if (VARIABLE.test(type) || CHANGEOVER.test(type)) {
    const middle = names.filter((name) => /^(W|WIPER|C|COM)$/i.test(name));
    return [{ when: names, need: middle }];
  }
  if (type.startsWith('transformer')) return windingNeeds(names);
  if (PAIRED.test(type)) return bothEnds([['1', '2'], ['3', '4'], ['A1', 'A2'], ['A', 'K'], ['E', 'C']], names);
  if (type.startsWith('dip-switch')) return bothEnds(names.filter((name) => name.startsWith('A')).map((name) => [name, `B${name.slice(1)}`]), names);
  return /^(ic$|(dip|sip)\d+)/.test(type) ? [...amplifierNeeds(names), ...gateNeeds(names)] : [];
}

/**
 * つなぎ忘れたピンの名前 (書いた順)。`isWired` は、そのピンに相手がいるか。`isIdle` は、相手がいても使っているとは限らないか
 * (DIP スイッチの、レールにまとめた側)。
 */
export function missingPins(type: string, names: readonly string[], isWired: (name: string) => boolean, isIdle: (name: string) => boolean = () => false): string[] {
  const isUsed = (name: string): boolean => isWired(name) && !(type.startsWith('dip-switch') && isIdle(name));
  const missing = new Set(needsOf(type, names).filter(({ when }) => when.some(isUsed)).flatMap(({ need, least = need.length }) => {
    const open = need.filter((name) => !isWired(name));
    return open.slice(0, Math.max(0, least - (need.length - open.length)));
  }));
  return names.filter((name) => missing.has(name));
}

/** 図の中の、その見出しの中身 (`notes: [..]` と 1 行に書いた物も)。 */
function sectionOf(source: string, title: string): string {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => line.startsWith(`${title}:`));
  if (start < 0) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^[A-Za-z]/.test(line));
  return [lines[start]!.slice(title.length + 1), ...(end < 0 ? rest : rest.slice(0, end))].join('\n');
}

/** 自動で付いたネットの名前か。`points:` に自分で書いた `N1` は違う。 */
export const isAutoName = (source: string, name: string): boolean =>
  /^N\d+$/.test(name) && !new RegExp(`(?<!\\w)${name}\\s*:`).test(sectionOf(source, 'points'));

/** 札は、言いたい穴の隣に置くことが多い。 */
const NEAR = { cols: 1, rows: 2 } as const;
const HOLE = /(?<![\w.,+-])((?:\d+:)?)([a-j])(\d+)(?!\w)/g;
const isUpper = (row: string): boolean => row <= 'e';

/**
 * 図の注釈 (`notes:`) が、その場所を名指しているか。触る端子や測る点のように**わざと空けた所**は、たいてい注釈で言ってある。
 * `spots` は穴の番地 (`h11`) か、列の言い方 (`11 列`)。穴は、すぐ隣に置いた注釈でもよい。
 */
export function isNoted(source: string, spots: readonly string[]): boolean {
  const notes = sectionOf(source, 'notes');
  if (notes === '') return false;
  const marked = [...notes.matchAll(HOLE)];
  return spots.some((spot) => {
    const [hole] = spot.matchAll(HOLE);
    if (hole !== undefined && marked.some((mark) => mark[1] === hole[1] && isUpper(mark[2]!) === isUpper(hole[2]!)
      && Math.abs(Number(mark[3]) - Number(hole[3])) <= NEAR.cols && Math.abs(mark[2]!.charCodeAt(0) - hole[2]!.charCodeAt(0)) <= NEAR.rows)) return true;
    return new RegExp(`(?<![\\w.,])${spot.replaceAll(/[^\w ]/g, '\\$&').replace(' ', ' ?')}(?![\\w])`).test(notes);
  });
}
