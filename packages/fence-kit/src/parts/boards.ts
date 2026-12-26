import type { UsbKind } from './deviceLooks.ts';
import { BUNDLED_CARDS } from './cards/bundled.gen.ts';
import { boardRows } from './cards/convert.ts';
import { cardBoard, cardBoardNames } from './cards/scope.ts';

/**
 * 基板に挿すマイコンボード。ピン名は**実物のピンアウトの印字そのまま**にする。
 * 図に出る名前と配線に書く名前が同じでなければ、図と回路を突き合わせられないため。
 *
 * **表だけを共有する。** 描き方は基板ごとに違う (ブレッドボードは溝をまたぎ、
 * ユニバーサル基板は穴の上に載る) が、**どのボードに何番のピンがあるか**は
 * 同じもの。片方に足したらもう片方が古くなる、を避けるためにここへ置く。
 */
export type BoardPart = {
  /** 部品リストと図に出す製品名。 */
  readonly name: string;
  readonly chip: string;
  /** 無線モジュールを載せた版か (図では USB と反対の端のアンテナで示す)。 */
  readonly wireless: boolean;
  /** 無線の代わりに、USB と反対の端に HDMI コネクタが付く版か (Tang Nano 9K)。 */
  readonly hdmi: boolean;
  /** ピンの 2 列の間隔 (ピッチ数)。Pico は 0.7 インチ = 7、Tang Nano 9K は 22.8 mm = 9。 */
  readonly rowSpan: number;
  /**
   * 基板の縁がピン列の端から外へ出る量 (ピッチ数)。Pico は 0.55。`reachFar` が無ければ両端とも
   * この値、あれば **1 番ピンの側の端**だけ。
   */
  readonly reach: number;
  /**
   * 1 番ピンと反対の端の縁の出 (ピッチ数)。両端で違うボードだけが持つ。Tang Nano 9K は USB-C の側が 1.0、
   * HDMI の側が取り付け穴の分だけ長く 3.56 (定規を当てた写真の実測)。無ければ `reach` と同じ。
   */
  readonly reachFar?: number;
  /** 回路図の箱の中に書く字。無ければ種類名 (長い種類名はピンの名前とぶつかるので、チップの名前に替える)。 */
  readonly mark?: string;
  /** ピンの名前。**1 番から順に** (DIP と同じ回り方: 1 列目を進み、折り返して 2 列目を戻る)。 */
  readonly pins: readonly string[];
  /**
   * ヘッダとは別の、ボードの面のパッド (Pico の SWD、Tang Nano 20K のスピーカー)。**基板の穴には挿さらない**ので、
   * ブレッドボードではボード外の機器のピンと同じく線の端としてだけ指す (`MCU.SWCLK`)。
   * 無ければ持たない (Tang Nano 9K)。
   */
  readonly debug?: BoardDebug;
  /**
   * ボードに載った部品 (スイッチ・LED・裏の TF の口)。**線の相手ではなく、読者がボードの上で探す目印**
   * (52 の docs/170)。図に形と名前を描き、`check` に一覧と、ヘッダと取り合うピンを出す。無いボードは持たない。
   */
  readonly onboard?: readonly BoardOnboard[];
  /** USB の口の種類。**図の口の隣に刷る** (Pico は micro-B。Type-C のケーブルしか無いとつまずく所。52 の docs/157)。 */
  readonly usb: UsbKind;
  /**
   * USB の口が **1 番ピンと反対の端**にあるか。Arduino Nano と ESP32 の DevKitC は、資料の 1 番ピンが USB から遠い端なので、
   * 番号を資料のまま保って口だけを反対の端に描く。無ければ 1 番ピンの側 (Pico・Tang Nano)。
   */
  readonly usbFar?: true;
  /** GPIO の機能 (ピンの名前 → 機能の名前の並び)。`use=` で選んだ機能をピンの名前の欄に出す。無いボードもある。 */
  readonly functions?: Readonly<Record<string, readonly string[]>>;
};

/**
 * ボードの面のパッドの並びと位置。間は 0.1 インチ = 1 ピッチ。
 *
 * - `run` はパッドが並ぶ向き。`across` (既定) は 2 列をまたぐ向き (Pico の SWD)、`along` は列に沿う向き
 *   (Tang Nano 20K のスピーカー)
 * - `pads` は、`across` なら **1〜n/2 番の列の側から**、`along` なら **1 番の端 (USB) の側から**順に
 *   (Pico は SWCLK・GND・SWDIO)
 * - `along` は n/2 番 (Pico の 20 番) のピンの位置から 1 番の側へ戻る量 (ピッチ数)。負なら端の側へ出る。
 *   パッドの並びの真ん中がここに来る
 * - `across` は 2 列の真ん中から n/2+1 番の列の側へ寄せる量 (ピッチ数)。書かなければ 0 (真ん中)
 */
export type BoardDebug = {
  readonly pads: readonly string[];
  readonly along: number;
  readonly across?: number;
  readonly run?: 'across' | 'along';
};

/** オンボードの部品の種類。形と大きさは種類で決まる (`slot` だけ大きさを書く)。 */
export const ONBOARD_KINDS = ['button', 'led', 'rgb-led', 'slot'] as const;
export type OnboardKind = (typeof ONBOARD_KINDS)[number];

/**
 * オンボードの部品 1 つ (同じ形が並ぶ LED は 1 つにまとめる)。位置は `BoardDebug` と同じ測り方:
 *
 * - `along` は n/2 番のピンから 1 番の側へ戻る量、`across` は 2 列の真ん中から n/2+1 番の列の側へ寄せる量 (ピッチ数)。
 *   形 (並びなら並びの真ん中) がここに来る
 * - `count` 個を `step` ピッチおきに `run` の向きへ並べる (LED × 6)。`step` が負なら逆の端から。名前は並びに 1 つだけ描く
 * - `first` は並びの最初 (`run: along` なら 1 番の端 (USB) の側、`across` なら 1〜n/2 番の列の側) の LED の番号。
 *   形の中に 1 字ずつ番号を刷る (基板の印字の `LED0`〜`LED5` の数字)。カードに書かなければ 0、
 *   `first: none` (並びの向きが分からないとき) と 1 個だけの LED は持たず、刷らない
 * - `side: back` は裏の物。破線の輪郭で描き、**既定では描かない** (部品の行の `onboard=` で選ぶ)
 * - `size` は `slot` の大きさ (列に沿う向き, またぐ向き。ピッチ数)
 * - `pins` はつながる FPGA のピンの名前 (ヘッダと同じ綴り `IO88`)。ヘッダにある名前なら「取り合うピン」
 *
 * 読み取りが既定を埋めるので、描く側は欄の有無を見なくてよい。
 */
export type BoardOnboard = {
  readonly name: string;
  readonly kind: OnboardKind;
  readonly along: number;
  readonly across: number;
  readonly side: 'front' | 'back';
  readonly count: number;
  readonly step: number;
  readonly run: 'along' | 'across';
  readonly first?: number;
  readonly size?: readonly [number, number];
  readonly pins: readonly string[];
  /**
   * そのピンを使ったときのお知らせに添える注 (`pins:` のどれかを使った図に出る)。ボードの部品とぶつかると
   * 何が起きるかを 1 文で (Tang Nano 20K の UPDATE = BL616 の BOOT)。
   */
  readonly note?: string;
};

/**
 * Raspberry Pi Pico の 40 ピンヘッダ。上から順に 1 番 (GP0) から 40 番 (VBUS) まで。
 * GND は 7 本あって名前が重なるので、**ピン番号を付けて区別する** (`GND3` は 3 番の GND)。
 * 33 番だけは実物の印字が AGND なのでそのまま使う。
 * Pico 2 (RP2350) は Pico と同じ並びなので、シリーズで 1 つの表を共有する。
 */
const PICO_PINS: readonly string[] = [
  'GP0', 'GP1', 'GND3', 'GP2', 'GP3', 'GP4', 'GP5', 'GND8', 'GP6', 'GP7',
  'GP8', 'GP9', 'GND13', 'GP10', 'GP11', 'GP12', 'GP13', 'GND18', 'GP14', 'GP15',
  'GP16', 'GP17', 'GND23', 'GP18', 'GP19', 'GP20', 'GP21', 'GND28', 'GP22', 'RUN',
  'GP26', 'GP27', 'AGND', 'GP28', 'ADC_VREF', '3V3', '3V3_EN', 'GND38', 'VSYS', 'VBUS',
];

/** Pico の外形。列の間 0.7 インチ、縁は端のピンから 0.55 ピッチ。 */
const PICO_SHAPE = { hdmi: false, rowSpan: 7, reach: 0.55, usb: 'micro-b' } as const;

/**
 * Pico シリーズの SWD のパッド (3 ピン、0.1 インチ)。公式のピンアウト図 (USB が上) で
 * **左から SWCLK・GND・SWDIO**、SWCLK が 1〜20 番の列の側 (Pico 2 / Pico W / Pico 2 W の
 * データシートの Figure 2)。GND は 40 ピンの GND と名前が重なるので `SWGND` と呼ぶ
 * (`GND3` と同じく、名前だけで指せるようにする。`SW` で始まる 3 本が書き間違いの候補にそろって出る)。
 *
 * - Pico / Pico 2 は **USB と反対の端**。データシートの寸法図で端から 1.6 mm (20 番・21 番の
 *   ピンの中心は 1.37 mm で、ほぼ同じ並び)。図では基板の縁 (0.55 ピッチ) の手前まで寄せる
 *   (`along: -0.5`) — ピンに近いと、20 番・21 番のピンの名前の縦書きに輪と入る線が重なる
 *   (0.3 ピッチでは重なっていた)
 * - Pico W / Pico 2 W は端にアンテナがあるので**中ほど** (端から 19.8 mm、20 番から 7.3 ピッチ)。
 *   図では 6.5 ピッチ (13 番と 14 番の間) に置く — 実物の位置だとパッドの名前が
 *   RP2040 / RP2350 の箱にかかる
 */
const PICO_DEBUG: BoardDebug = { pads: ['SWCLK', 'SWGND', 'SWDIO'], along: -0.5 };
const PICO_W_DEBUG: BoardDebug = { ...PICO_DEBUG, along: 6.5 };

/**
 * Pico シリーズの GPIO の機能 (UART・I2C・SPI・ADC)。**ピンの名前の欄に、使う機能の名前を出す**ため
 * (`use=GP27:ADC1` で `GP27 32` が `ADC1 32` になる。52 の docs/157)。
 * 出典: SunFounder の Pico 2 のピン配置図 (pico-2-r4-pinout.svg、Raspberry Pi の公式のピン配置図と同じ並び)。
 * Pico (RP2040) も同じ並び。PWM と PIO はどの GPIO にもあるので表に入れない。
 */
const PICO_FUNCTIONS: Readonly<Record<string, readonly string[]>> = {
  GP0: ['UART0 TX', 'I2C0 SDA', 'SPI0 RX'], GP1: ['UART0 RX', 'I2C0 SCL', 'SPI0 CSn'],
  GP2: ['I2C1 SDA', 'SPI0 SCK'], GP3: ['I2C1 SCL', 'SPI0 TX'],
  GP4: ['UART1 TX', 'I2C0 SDA', 'SPI0 RX'], GP5: ['UART1 RX', 'I2C0 SCL', 'SPI0 CSn'],
  GP6: ['I2C1 SDA', 'SPI0 SCK'], GP7: ['I2C1 SCL', 'SPI0 TX'],
  GP8: ['UART1 TX', 'I2C0 SDA', 'SPI1 RX'], GP9: ['UART1 RX', 'I2C0 SCL', 'SPI1 CSn'],
  GP10: ['I2C1 SDA', 'SPI1 SCK'], GP11: ['I2C1 SCL', 'SPI1 TX'],
  GP12: ['UART0 TX', 'I2C0 SDA', 'SPI1 RX'], GP13: ['UART0 RX', 'I2C0 SCL', 'SPI1 CSn'],
  GP14: ['I2C1 SDA', 'SPI1 SCK'], GP15: ['I2C1 SCL', 'SPI1 TX'],
  GP16: ['UART0 TX', 'I2C0 SDA', 'SPI0 RX'], GP17: ['UART0 RX', 'I2C0 SCL', 'SPI0 CSn'],
  GP18: ['I2C1 SDA', 'SPI0 SCK'], GP19: ['I2C1 SCL', 'SPI0 TX'],
  GP20: ['I2C0 SDA'], GP21: ['I2C0 SCL'],
  GP26: ['ADC0', 'I2C1 SDA'], GP27: ['ADC1', 'I2C1 SCL'], GP28: ['ADC2'],
};

const BOARD_PARTS: Record<string, BoardPart> = {
  pico: { name: 'Pico', chip: 'RP2040', wireless: false, ...PICO_SHAPE, pins: PICO_PINS, functions: PICO_FUNCTIONS, debug: PICO_DEBUG },
  'pico-w': { name: 'Pico W', chip: 'RP2040', wireless: true, ...PICO_SHAPE, pins: PICO_PINS, functions: PICO_FUNCTIONS, debug: PICO_W_DEBUG },
  pico2: { name: 'Pico 2', chip: 'RP2350', wireless: false, ...PICO_SHAPE, pins: PICO_PINS, functions: PICO_FUNCTIONS, debug: PICO_DEBUG },
  'pico2-w': { name: 'Pico 2 W', chip: 'RP2350', wireless: true, ...PICO_SHAPE, pins: PICO_PINS, functions: PICO_FUNCTIONS, debug: PICO_W_DEBUG },
  // Tang Nano 9K は同梱の部品カード (`packages/fence-kit/parts/boards/tang-nano-9k.part.yaml`) に移した (52 の docs/160)。
};

/** 同梱の表のボード (TS の行と同梱の部品カード)。 */
const BUNDLED_BOARDS: Readonly<Record<string, BoardPart>> = {
  ...BOARD_PARTS,
  ...Object.fromEntries(boardRows(BUNDLED_CARDS).map((board) => [board.type, board.part])),
};

/** ボードの種類の名前。**描いている間だけ有効な手元のカードのボードも並ぶ** (`withCards`)。 */
export const boardPartNames = (): readonly string[] => [
  ...Object.keys(BUNDLED_BOARDS), ...cardBoardNames().filter((name) => !Object.hasOwn(BUNDLED_BOARDS, name)),
];

/** 同梱の表のボードの種類の名前だけ (部品カードの重なりを調べるため)。 */
export const bundledBoardNames = (): readonly string[] => Object.keys(BUNDLED_BOARDS);

/**
 * 種類名は入力から来るので、必ず自分の持ち物だけを引く (`render/palette.ts` と同じ理由)。
 * 素の添字だと `constructor` が Object.prototype から拾えてしまう。
 */
export const lookupBoardPart = (type: string): BoardPart | null =>
  (Object.hasOwn(BUNDLED_BOARDS, type) ? BUNDLED_BOARDS[type] ?? null : cardBoard(type) ?? null);

export type PinUses =
  | { readonly ok: true; readonly uses: Readonly<Record<string, string>> }
  | { readonly ok: false; readonly message: string; readonly token: string };

/** `UART0_TX` と `UART0 TX` を同じに読む (行の中に空白は書けないので `_` で書く)。 */
const normalizeFunction = (written: string): string => written.trim().toUpperCase().replace(/_/g, ' ').replace(/CSN$/, 'CSn');

/**
 * `use=GP0:UART0_TX,GP27:ADC1` を読む (ピンの名前 → 機能の名前)。**機能だけ** (`ADC1`) も、その機能を持つピンが
 * 1 本だけなら書ける。I2C0 SDA のように何本ものピンにある機能は、どのピンかを書かせる (候補を添えて断る)。
 */
export function readPinUses(type: string, written: string): PinUses {
  const definition = lookupBoardPart(type);
  const table = definition?.functions;
  if (table === undefined) return { ok: false, message: `${type} には use= で選べる機能がありません`, token: written };
  const uses: Record<string, string> = {};
  for (const item of written.split(',').map((one) => one.trim()).filter(Boolean)) {
    const [left, right] = item.includes(':') ? item.split(':', 2) as [string, string] : [null, item];
    const fn = normalizeFunction(right);
    const pins = left === null
      ? Object.keys(table).filter((pin) => (table[pin] ?? []).includes(fn))
      : [left.trim().toUpperCase()];
    const pin = pins[0];
    if (pins.length === 0 || pin === undefined) {
      return { ok: false, message: `${type} に ${fn} という機能はありません (例: GP27:ADC1、GP0:UART0_TX)`, token: item };
    }
    if (pins.length > 1) {
      return { ok: false, message: `${fn} は ${pins.join(' ')} にあるので、ピンを書きます (例: ${pins[0]}:${right.trim()})`, token: item };
    }
    if (!Object.hasOwn(table, pin)) return { ok: false, message: `${type} の ${pin} に選べる機能はありません`, token: item };
    if (!(table[pin] ?? []).includes(fn)) {
      return { ok: false, message: `${pin} に ${fn} はありません (${pin} の機能: ${(table[pin] ?? []).join(' / ')})`, token: item };
    }
    if (Object.hasOwn(uses, pin)) return { ok: false, message: `${pin} の機能が 2 回書かれています`, token: item };
    uses[pin] = fn;
  }
  return { ok: true, uses };
}

/** ピンの名前の欄に出す字 (選んだ機能があればその名前、無ければピンの名前)。 */
export const pinLabel = (pin: string, uses: Readonly<Record<string, string>> | null | undefined): string =>
  (uses !== null && uses !== undefined && Object.hasOwn(uses, pin) ? uses[pin] ?? pin : pin);
