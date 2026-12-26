import type { Lang } from '../lang.ts';
import { element } from '../markup.ts';
import { num, svgText } from '../svg.ts';
import type { BoardPart } from './boards.ts';
import { USB_STAMP } from './deviceLooks.ts';
import type { UsbPort } from './deviceLooks.ts';
import { boardHdmiMouth, drawBoardHdmi } from './boardHdmi.ts';
import { boardBox, usbNearStart } from './boardBox.ts';
import { boardLegends, boardPadNames, boardPads, drawPads, PAD_NAME_GAP } from './boardPads.ts';
import type { BoardPad } from './boardPads.ts';
import { drawOnboard, placeOnboard } from './boardOnboard.ts';
import type { LedStates } from './boardLit.ts';
import { centreOf, CHIP_EDGE, chipAlongX, PIN_FONT, PIN_NAME_GAP } from './chips.ts';
import type { ChipBox, ChipInk, ChipPoint } from './chips.ts';

/*
 * マイコンボード (Pico・Tang Nano) の絵。`chips.ts` から割った (52 の docs/170)。
 * 呼ぶ側は今までどおり `chips.ts` (と fence-kit の入口) から引ける。
 */

/**
 * Pico の USB の口 (micro-B) の実寸 (mm)。Pico 2 データシート Figure 3: 基板の縁から 1.3 mm 出る (寸法の書き込み)。
 * 幅 7.5 mm・全長 6.0 mm は図の縮尺から読んだ値 (誤差 ±0.3 mm ほど)。
 */
const USB_MM = { jut: 1.3, onBoard: 4.7, width: 7.5 } as const;
const MM_PER_PITCH = 2.54;
const usbMm = (value: number, pitch: number): number => (value / MM_PER_PITCH) * pitch;
const CHIP_SIDE = 2.2;
/** チップの型番の 1 字の幅 (em) の見積もり。長い型番 (`ATmega328P`) をチップの幅に収めるときに使う。 */
const CHIP_NAME_ADVANCE = 0.6;
/** 両側のピンの名前が USB の口の幅まで伸びてくる、2 列の間 (ピッチ数)。Pico (7) は届かない。 */
const USB_NARROW_ROW_SPAN = 6;
/** 端のピンの名前の半分の太さと間 (ピッチ数)。 */
const USB_NAME_ROOM = 0.35;
/** ピンの番号の桁 (`01` `40`)。揃えると名前の頭が縦に並ぶ。 */
const PIN_NUMBER_DIGITS = 2;

/**
 * USB の口が基板の上に載る長さ (px)。**列の間の狭いボード** (Arduino Nano) は、実物の長さで描くと口が端のピンの名前
 * (`D12` `D13`) を覆うので、端のピンの手前で止める。縁の張り出しが短くて止める場所の無いボードは実物の長さのまま。
 */
function usbOnBoardOf(definition: BoardPart | null, pitch: number): number {
  const real = usbMm(USB_MM.onBoard, pitch);
  if (definition === null || definition.rowSpan > USB_NARROW_ROW_SPAN) return real;
  const reach = definition.usbFar === true ? definition.reachFar ?? definition.reach : definition.reach;
  const room = ((reach ?? 0) - USB_NAME_ROOM) * pitch;
  return room >= pitch ? Math.min(real, room) : real;
}

export type BoardChipOptions = {
  readonly points: readonly ChipPoint[];
  /** ピンの名前 (`GP0`)。無いピンは番号だけ。 */
  readonly names: readonly string[];
  readonly definition: BoardPart | null;
  /** 1 番ピンの添字。**USB の側**を決める (既定は書かれた 1 つ目の穴)。 */
  readonly pinOne?: number;
  readonly pitch: number;
  readonly scale: number;
  readonly ink: ChipInk;
  /** パッドの位置 (書かなければ `boardPads`)。基板の都合で寄せたいときに渡す。 */
  readonly pads?: readonly BoardPad[];
  /** パッドの名前を描くか (既定は描く)。配線より上の層に描きたい呼び手は false にして自分で描く。 */
  readonly padNames?: boolean;
  /**
   * 描くオンボードの部品の名前 (部品の行の `onboard=`、fence-kit の `readOnboardChoice` で読んだ物)。
   * 書かなければ (null か省く) 表の物を全部描き、裏の物は描かない。空の並びなら何も描かない。
   */
  readonly onboard?: readonly string[] | null;
  /** LED の状態 (部品の行の `led=` と `blink=`、fence-kit の `readLedStates` で読んだ物)。 */
  readonly leds?: LedStates | null;
  /** 図の固定の字 (裏の物に添える `(裏)` / `(back)`) の言語。既定は日本語。 */
  readonly lang?: Lang;
};

/**
 * マイコンボード。**ピン名は基板の中に縦書きで置く**: 外に出すと、隣の列の穴
 * (実際に配線を挿すところ) を字が覆ってしまう。USB はピン 1 の側の端に描く (`usbFar` のボードは反対の端)。
 * 実物のピンアウト図と同じ向きで読めるようにするため。
 *
 * **部品の名前 (`U1`) はここでは描かない。** 基板の中に置くと長いピンの名前
 * (`ADC_VREF 35`) と食い合う。ほかの部品と同じで**胴の下**に出す — どこに
 * 出せるかは基板の話なので、呼ぶ側が基板の物差しで置く
 * (実機で「すべての部品名は部品の下側に表示する」)。
 */
export function boardChip(options: BoardChipOptions): string {
  const { points, names, definition, pinOne = 0, pitch, scale, ink } = options;
  const first = points[pinOne] ?? points[0];
  if (!first) return '';

  const box = boardBox(points, pitch, definition, pinOne);
  const centre = centreOf(box);
  const alongX = chipAlongX(points);
  // **USB はピン 1 の側の端** (`usbFar` なら反対の端)。回すと 1 番も回るので、点から見る。
  const nearStart = usbNearStart(points, first, alongX, definition);

  // USB は基板の下から出ているので、本体より先に描いて縁を隠す。
  const usbJut = usbMm(USB_MM.jut, pitch);
  const usbOnBoard = usbOnBoardOf(definition, pitch);
  const usbLong = usbJut + usbOnBoard;
  const usbThick = usbMm(USB_MM.width, pitch);
  const usbStart = (start: number, size: number): number =>
    (nearStart ? start - usbJut : start + size - usbOnBoard);
  const usb = element('rect', {
    x: num(alongX ? usbStart(box.x, box.width) : centre.x - usbThick / 2),
    y: num(alongX ? centre.y - usbThick / 2 : usbStart(box.y, box.height)),
    width: num(alongX ? usbLong : usbThick),
    height: num(alongX ? usbThick : usbLong), rx: 2.5,
    fill: '#c9cfd8', stroke: '#8a929c',
  });
  const shell = element('rect', {
    x: num(box.x), y: num(box.y), width: num(box.width), height: num(box.height), rx: 5,
    fill: ink.body, stroke: CHIP_EDGE,
  });
  const usbStamp = definition === null ? '' : boardUsbStamp(definition, box, centre, alongX, nearStart, pitch, scale);

  const chipSide = CHIP_SIDE * pitch;
  const chip = element('rect', {
    x: num(centre.x - chipSide / 2), y: num(centre.y - chipSide / 2),
    width: num(chipSide), height: num(chipSide),
    rx: 2, fill: '#0d1014', stroke: '#3a4049',
  });
  const chipName = definition
    ? svgText(centre.x, centre.y + 3, definition.chip, {
      'font-size': num(Math.min(scale * 7, chipSide / (definition.chip.length * CHIP_NAME_ADVANCE))), fill: ink.chipText,
    })
    : '';
  const productName = definition && definition.rowSpan >= PRODUCT_MIN_ROW_SPAN
    ? boardProductName(definition, centre, chipSide, scale, ink)
    : '';

  const stubs = points
    .map((point) => element('rect', {
      x: num(point.x - 3), y: num(point.y - 3), width: 6, height: 6, fill: ink.pin,
    }))
    .join('');

  const fontSize = scale * PIN_FONT;
  const legends = points
    .map((point, index) => {
      const name = names[index];
      if (name === undefined) return '';
      // 基板の内側へ向かって縦書きにする。**字の向きは列で揃える** (下から上へ読む):
      // 伸ばす向きは anchor で切り替え、回す角度は変えない。
      // 片方だけ天地が逆になると読めない。
      const inward = (alongX ? Math.sign(centre.y - point.y) : Math.sign(centre.x - point.x)) || 1;
      // **ヘッダの番号を名前に添える** (`01 GP0`)。実物のピンアウト図と突き合わせる
      // ときに、名前だけだと何番目のピンかを数え直すことになる。
      // **番号はピンの側の端**へ — 字はピンから内側へ伸びるので、伸びる向きで前後が入れ替わる。
      // **番号は 1 番の点 (pinOne) から数える。** 回すと名前が半周巡るので (breadboard-fence の
      // spun)、点の添字のままだと「GP15 40」のように名前と番号が食い違う。
      const number = String(((index - pinOne + points.length) % points.length) + 1).padStart(PIN_NUMBER_DIGITS, '0');
      const text = inward > 0 ? `${name} ${number}` : `${number} ${name}`;
      const style = {
        'font-size': num(fontSize),
        fill: ink.chipText,
        anchor: (inward > 0 ? 'end' : 'start') as 'end' | 'start',
      };
      // 3 引数 rotate() を読まないレンダラがあるので translate と rotate に分ける。
      return alongX
        ? element(
          'g',
          {
            transform:
              `translate(${num(point.x + fontSize * 0.35)} ${num(point.y + inward * PIN_NAME_GAP)}) rotate(-90)`,
          },
          svgText(0, 0, text, style),
        )
        : svgText(point.x + inward * PIN_NAME_GAP, point.y + fontSize * 0.35, text, style);
    })
    .join('');

  // オンボードの部品 (52 の docs/170)。名前は横に置いたボードだけ (パッドの名前と同じ)。
  const placedParts = placeOnboard(points, pinOne, definition, pitch, options.onboard ?? null, options.leds ?? null);
  const parts = drawOnboard(placedParts, pitch, scale, ink, alongX, options.lang);

  const placedPads = options.pads ?? boardPads(points, pinOne, definition, pitch);
  const pads = drawPads(placedPads, ink)
    + (options.padNames === false ? '' : boardPadNames(placedPads, points, pinOne, box, fontSize, ink, PAD_NAME_GAP, boardLegends(names, points.length)));
  // **USB の口は基板の上に載る部品** (実物も上面実装)。基板より後に描き、口の内側に種類 (`micro-B`) を刷る。
  // 裏の物 (TF の口の破線) はボードの地のすぐ上、表の物はチップより上でピンの名前より下。
  return `${definition?.hdmi ? drawBoardHdmi(box, centre, alongX, nearStart, pitch) : ''}${shell}${antenna(definition, box, centre, alongX, nearStart, ink.pin)}`
    + `${parts.back}${usb}${usbStamp}${chip}${chipName}${productName}${stubs}${parts.front}${legends}${pads}`;
}

/** ボードの名前の字の大きさ (チップの型番の 7 より一回り大きい)。 */
const PRODUCT_FONT = 9;
/** チップの下の縁から名前の字の上までの間 (px)。 */
const PRODUCT_GAP = 4;
/**
 * 名前を刷るボードの 2 列の間 (ピッチ数)。Tang Nano 9K (9)・20K (8) は空く。
 * Pico (7) はチップの下にピンの名前 (`10 GP7`) が届いて字が重なるので刷らない。
 */
const PRODUCT_MIN_ROW_SPAN = 8;

/**
 * ボードの名前 (`Tang Nano 20K`) を**チップのすぐ下**に刷る。胴の下の部品名 (`U1 Tang Nano 20K`) は
 * 目立たず、チップの型番 (`GW2AR-18`) だけではどのボードか分かりにくいため。字は回さない (向きに依らず横書き)。
 */
function boardProductName(definition: BoardPart, centre: ChipPoint, chipSide: number, scale: number, ink: ChipInk): string {
  const size = PRODUCT_FONT * scale;
  return element('g', { class: 'cf-board-name' }, svgText(centre.x, centre.y + chipSide / 2 + PRODUCT_GAP + size * 0.8, definition.name, {
    'font-size': num(size), 'font-weight': 'bold', fill: ink.chipText,
  }));
}

const USB_STAMP_FONT = 6.5;

/**
 * USB の口の種類 (`micro-B`) を**口の内側**に刷る (口の金物の上、口の長い辺に沿って)。字は金物の幅に収める
 * (52 の docs/157)。ケーブルを挿した図でも、差し込みは口の外から入るので字は隠れない。
 */
function boardUsbStamp(
  definition: BoardPart, box: ChipBox, centre: ChipPoint, alongX: boolean, nearStart: boolean, pitch: number, scale: number,
): string {
  const jut = usbMm(USB_MM.jut, pitch);
  const onBoard = usbOnBoardOf(definition, pitch);
  const width = usbMm(USB_MM.width, pitch);
  const text = USB_STAMP[definition.usb];
  // 口の長い辺 (幅 7.5 mm) に沿って書き、短い辺 (6 mm) の真ん中に置く。
  const size = Math.min(USB_STAMP_FONT * scale, (width * 0.85) / (text.length * 0.55), (jut + onBoard) * 0.45);
  const middle = (jut + onBoard) / 2;
  const x = alongX ? (nearStart ? box.x - jut + middle : box.x + box.width + jut - middle) : centre.x;
  const y = alongX ? centre.y : (nearStart ? box.y - jut + middle : box.y + box.height + jut - middle);
  const label = svgText(0, size * 0.35, text, { 'font-size': num(size), fill: USB_STAMP_INK });
  return element('g', { class: 'cf-usb-kind', transform: `translate(${num(x)} ${num(y)})${alongX ? ' rotate(-90)' : ''}` }, label);
}

/** 口の金物の上の字の色 (金物の銀に読める濃い灰)。 */
const USB_STAMP_INK = '#2b2f36';

/**
 * マイコンボードの USB の口 (差し込みが入る縁の真ん中と、ケーブルが出ていく向き)。
 * **`boardChip` と同じ決め方** — USB は 1 番ピンの側の端 (`usbFar` なら反対の端)。
 */
export function boardUsbPort(
  points: readonly ChipPoint[], pitch: number, definition: BoardPart, pinOne = 0,
): UsbPort | null {
  const first = points[pinOne] ?? points[0];
  if (!first) return null;
  const box = boardBox(points, pitch, definition, pinOne);
  const centre = centreOf(box);
  const alongX = chipAlongX(points);
  const nearStart = usbNearStart(points, first, alongX, definition);
  if (alongX) {
    return nearStart
      ? { x: box.x - usbMm(USB_MM.jut, pitch), y: centre.y, dir: 'left', kind: definition.usb }
      : { x: box.x + box.width + usbMm(USB_MM.jut, pitch), y: centre.y, dir: 'right', kind: definition.usb };
  }
  return nearStart
    ? { x: centre.x, y: box.y - usbMm(USB_MM.jut, pitch), dir: 'up', kind: definition.usb }
    : { x: centre.x, y: box.y + box.height + usbMm(USB_MM.jut, pitch), dir: 'down', kind: definition.usb };
}

/** HDMI の口 (Tang Nano 9K・20K)。USB と反対の端のコネクタの外の縁の真ん中。口の無いボードは null。 */
export function boardHdmiPort(points: readonly ChipPoint[], pitch: number, definition: BoardPart, pinOne = 0): UsbPort | null {
  const first = points[pinOne] ?? points[0];
  if (!first || !definition.hdmi) return null;
  const box = boardBox(points, pitch, definition, pinOne);
  const centre = centreOf(box);
  const alongX = chipAlongX(points);
  return boardHdmiMouth(box, centre, alongX, usbNearStart(points, first, alongX, definition));
}

/** 無線つきの版は USB と反対の端にアンテナが載っている。 */
function antenna(
  definition: BoardPart | null,
  box: ChipBox,
  centre: ChipPoint,
  alongX: boolean,
  nearStart: boolean,
  ink: string,
): string {
  if (!definition?.wireless) return '';

  const width = 20;
  const height = 30;
  const along = nearStart
    ? (alongX ? box.x + box.width - width - 6 : box.y + box.height - width - 6)
    : (alongX ? box.x + 6 : box.y + 6);
  const outline = element('rect', {
    x: num(alongX ? along : centre.x - height / 2),
    y: num(alongX ? centre.y - height / 2 : along),
    width: num(alongX ? width : height),
    height: num(alongX ? height : width), rx: 2,
    fill: 'none', stroke: ink, 'stroke-width': 1.6,
  });
  const traces = [-8, 0, 8]
    .map((offset) => element('line', {
      x1: num(alongX ? along + 4 : centre.x + offset),
      y1: num(alongX ? centre.y + offset : along + 4),
      x2: num(alongX ? along + width - 4 : centre.x + offset),
      y2: num(alongX ? centre.y + offset : along + width - 4),
      stroke: ink, 'stroke-width': 1.6,
    }))
    .join('');
  return outline + traces;
}
