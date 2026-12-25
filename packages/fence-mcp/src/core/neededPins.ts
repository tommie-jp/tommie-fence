import { chipNeeds } from './chipNeeds.ts';

/**
 * **一部だけをつないだ部品の、つなぎ忘れたピン。** 使わないピンがあるのが普通の IC やマイコンボードでは、空いたピンを
 * 全部言うと正しい図の大半が叱られる。ここで言うのは「この相手をつないだなら、こちらも要る」と部品の働きから決まる物だけ
 * (トランジスターの 3 本・オペアンプの 2 つの入力・可変抵抗の摺動子・コイルの両端など)。
 *
 * 境は正しい図で決めた: 例と教科書のブレッドボード図 900 枚で、3 本のうち 1 本が空いたトランジスターは 1 つも無い。
 */
export type Need = {
  /** このどれかをつないであれば、 */
  readonly when: readonly string[];
  /** これが要る。 */
  readonly need: readonly string[];
  /** 何本つないであればよいか。書かなければ全部。 */
  readonly least?: number;
  /** 空いているのがこれより多ければ、わざとと見て言わない。 */
  readonly spare?: number;
  /** 論理ゲートの出力。使っていないゲートを見分ける。 */
  readonly output?: string;
};

/** 全部のピンをつないで初めて働く部品。 */
const WHOLE = /^(transistor|npn|pnp|[np]mos|[np]jfet|[np]igbt|thyristor|triac|ic3|sip3|regulator|button|reed)/;
const VARIABLE = /^(potentiometer|trimmer$)/;
const CHANGEOVER = /^(slide-switch|spdt)/;
const PAIRED = /^(relay|photocoupler)/;
/** マイコンと FPGA の基板。電源は USB から取れるが、GND は要る。 */
const BOARD = /^(pico|tang-nano)/;

const EARTH = /^[ADPSU]?GND[\d_]*$/i;
const RETURN = /^([-−]|(V?IN|OUT)-)$/i;
/** 計器や増幅器の口。2 つのうち 1 つだけを使うことがある。 */
const PORT = /^(CH?\d|D(IO)?\d+|W\d|IN|OUT)$/i;
/** 電源を受けるピン。どれか 1 つに来ていればよい。 */
const TAKES = /^V(CC|DD|IN)$/i;
/** 電圧で書いたピン (`5V` `3V3`)。これのある基板は、USB などから自分の電源を取れる。 */
const VOLTS = /^\+?\d+(\.\d+)?V\d*$/i;
/** USB シリアル変換の基板。電源は USB から来る。 */
const FROM_USB = /^(DTR|RTS|CTS)#?$/i;

/** 両端のある組 (巻線・フォトカプラの片側・DIP スイッチの 1 回路)。片方をつないだら、もう片方も要る。 */
const bothEnds = (pairs: readonly (readonly string[])[], names: readonly string[]): Need[] =>
  pairs.filter((pair) => pair.length === 2 && pair.every((name) => names.includes(name))).map((pair) => ({ when: pair, need: pair }));

/** 組にして使う信号。片方だけでは働かない。 */
const TOGETHER = [['SDA', 'SCL'], ['1+', '1-'], ['2+', '2-'], ['SWCLK', 'SWDIO'], ['SC', 'SD'], ['CLK', 'DT'], ['IN+', 'IN-'], ['VIN+', 'VIN-'], ['IN+', 'OUT+'], ['VIN+', 'VOUT+'], ['VIN+', 'OUT+'],
  ['AIN1', 'AIN2'], ['BIN1', 'BIN2'], ['AOUT1', 'AOUT2'], ['BOUT1', 'BOUT2'], ['AO1', 'AO2'], ['BO1', 'BO2']] as const;
/** 1 本だけの信号の名前。`EN` のように、空けてよい物は入れない。 */
const ONLY = /^(V?OUT|[AD]?OUT|[AD][O0]|S|SIG|DATA|DAT|DQ|IN|DIN)$/i;
/** 使わない端のあるのが普通の部品 (切替接点・ジャック・中点) と、番号だけのコネクタ。 */
const CHOICE = /^(NO|NC|NO\d|NC\d|RING|CT|\d+)$/i;
/** SPI で受ける側の入力。`MISO` と `IRQ` は使わないことがある。 */
const BUS = [/^(SCK|SCLK|CLK)$/i, /^(MOSI|SDI|DIN|SDATA)$/i, /^(CS|CSN|NCS|SS|FSYNC|CS\/SHDN)$/i] as const;
/** つながないと動きださない入力 (サーボの信号・モーター駆動 IC の眠り)。 */
const VITAL = /^(SIG|SLP|SLEEP|NSLEEP|EEP|STBY)$/i;

function busNeeds(names: readonly string[]): Need[] {
  const bus = BUS.flatMap((lane) => names.find((name) => lane.test(name)) ?? []);
  const vital = names.filter((name) => VITAL.test(name));
  return [
    ...(bus.length < BUS.length ? [] : [{ when: bus, need: [...bus, ...names.filter((name) => /^CE$/i.test(name))] }]),
    ...(vital.length === 0 ? [] : [{ when: names, need: vital }]),
  ];
}

/** 電源か GND か計器のピンのある機器。空くピンがあって普通。無いのは、モーターやコイルのように線を全部使う物。 */
const isCommon = (names: readonly string[]): boolean =>
  names.some((name) => CHOICE.test(name) || TAKES.test(name) || VOLTS.test(name) || EARTH.test(name) || /^([-−+]|V[+-]|(IN|OUT)[+-]|W\d|[1-4][+-]|CH?\d|DIO\d+|GPIO?\d+|IO\d+|D\d+|A\d+)$/i.test(name));

/** GND が何本もある基板でも、1 本つないであればよい。 */
const earthNeeds = (names: readonly string[]): Need[] => {
  const need = names.filter((name) => EARTH.test(name));
  if (need.length === 0) return [];
  // アナログとデジタルに分けてある GND は、どちらも要る。
  return names.includes('AGND') && names.includes('DGND') ? [{ when: names, need: ['AGND', 'DGND'] }] : [{ when: names, need, least: 1 }];
};

/**
 * 機器のピン。モジュールの図では、実物のピンを使わない物まで並べるのが普通なので、**無いと働かない物だけ**を言う
 * (帰り道の GND・受ける側の電源・2 本で 1 組の信号)。2 ピンの機器は、どちらも要る。
 */
function deviceNeeds(names: readonly string[]): Need[] {
  if (names.length === 2) return names.every((name) => PORT.test(name)) ? [] : [{ when: names, need: names }];
  // − を持つ電源の GND は大地で、つながずに使える。
  const returns = names.filter((name) => RETURN.test(name));
  const earths = names.filter((name) => EARTH.test(name));
  const takes = names.filter((name) => TAKES.test(name));
  const signals = names.filter((name) => !TAKES.test(name) && !EARTH.test(name));
  const ownPower = names.some((name) => VOLTS.test(name) || FROM_USB.test(name));
  return [
    ...(returns.length > 0 ? [{ when: names, need: [...returns, ...earths], least: 1 }] : earthNeeds(names)),
    // 正負の電源は、+ と − と GND のうち 2 つを使う。
    ...(names.includes('+') && names.includes('-') ? [{ when: ['+', '-', ...earths], need: ['+', '-', ...earths], least: 2 }] : []),
    ...(takes.length === 0 || ownPower ? [] : [{ when: signals, need: takes, least: 1 }]),
    // 信号が 1 本しか無いモジュール (人感センサーなど) は、それを使わないと意味が無い。
    ...(takes.length === 0 || ownPower || signals.length !== 1 || !ONLY.test(signals[0]!) ? [] : [{ when: takes, need: signals }]),
    ...bothEnds(TOGETHER, names),
    ...busNeeds(names),
    ...(isCommon(names) ? [] : [{ when: names, need: names, spare: 1 }]),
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
  if (type.startsWith('usb-')) return [{ when: names, need: names.filter((name) => name === 'VBUS') }, ...earthNeeds(names)];
  if (VARIABLE.test(type) || CHANGEOVER.test(type)) {
    const middle = names.filter((name) => (/^\d+$/.test(names.join('')) ? name === '2' : /^(W|WIPER|C|COM)$/i.test(name)));
    return [{ when: names, need: middle }];
  }
  if (type.startsWith('transformer')) return windingNeeds(names);
  if (PAIRED.test(type)) return bothEnds([['1', '2'], ['3', '4'], ['A1', 'A2'], ['A', 'K'], ['E', 'C']], names);
  if (type.startsWith('dip-switch')) return bothEnds(names.filter((name) => name.startsWith('A')).map((name) => [name, `B${name.slice(1)}`]), names);
  return /^(ic$|(dip|sip)\d+)/.test(type) ? chipNeeds(names) : [];
}

/**
 * つなぎ忘れたピンの名前 (書いた順)。`isWired` は、そのピンに相手がいるか。`isIdle` は、相手がいても使っているとは限らないか
 * (DIP スイッチの、レールにまとめた側)。
 */
export function missingPins(type: string, names: readonly string[], isWired: (name: string) => boolean, isIdle: (name: string) => boolean = () => false): string[] {
  const isUsed = (name: string): boolean => isWired(name) && !(type.startsWith('dip-switch') && isIdle(name));
  const needs = needsOf(type, names);
  // 使わないゲートの入力を 2 つ以上止めてある図は、残りも止めるつもりで描いてある。
  const spares = needs.filter(({ output }) => output !== undefined && !isWired(output));
  const isTying = spares.filter(({ need }) => need.every(isWired)).length >= 2;
  const missing = new Set(needs.filter((need) => need.when.some(isUsed) || (isTying && spares.includes(need))).flatMap(({ need, least = need.length, spare = Infinity }) => {
    const open = need.filter((name) => !isWired(name));
    return open.length > spare ? [] : open.slice(0, Math.max(0, least - (need.length - open.length)));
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
/** わざと空けた所を言う語。 */
const MEANT = /空[けいき]|開放|開い|オープン|触|さわ|測|未接続|未使用|使わない|挿す|入れる|外し|つながない|つなぎません|挿さない|出力|入力|open|touch|unused|not connected|\bNC\b|\bN\.C\./i;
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
    // 列の番号とピンの名前は、説明にも書く (「ドレイン (11 列) は電源側」)。空けたと言っている行だけを見る。
    const lines = hole === undefined ? notes.split('\n').filter((line) => MEANT.test(line)).join('\n') : notes;
    return new RegExp(`(?<![\\w.,])${spot.replaceAll(/[^\w ]/g, '\\$&').replace(' ', ' ?')}(?![\\w])`).test(lines);
  });
}
