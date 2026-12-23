import { element } from '../markup.ts';
import { num, svgText } from '../svg.ts';
import { textWidth } from '../textFit.ts';
import type { BodyInk, BodyPart } from './bodies.ts';
import { REAL_INK } from './bodies.ts';
import { isSmdAdapter, smdLook } from './smd.ts';
import { ADAPTER_BOARD, sotGlyph } from './smdDraw.ts';

/**
 * **ピンが 3 本以上ある部品のパッケージの姿**。2 ピンの胴 (`bodies.ts`) と同じ理由で
 * 基板に依らないので、breadboard と perfboard が共有する (52 の docs/18 の手順 4)。
 *
 * **座標は基板の座標そのまま** — 2 ピンと違って傾かない (パッケージは穴の並びに
 * 沿って置かれる) ので、中心と大きさを渡して描く。
 *
 * **どちら側に寄せるかだけは基板が決める** (`side`)。breadboard は溝の側へ、
 * perfboard は行の増える向きへ。タブとキャプションがそちら、ピン名がその反対に来る。
 * **TO-92 の平らな面は `side` ではなくピンの並びの向きで決める** (`turn`)。
 */

/**
 * パッケージの置き場。`side` は**キャプションとタブを置く向き** (1 = 下)。
 * ピン名はその反対側に来る — 印と字が重ならないように。
 */
export type PackageShape = {
  readonly cx: number;
  readonly cy: number;
  /** 胴の高さの半分。 */
  readonly reach: number;
  /** 胴の幅の半分。 */
  readonly halfWidth: number;
  readonly side: 1 | -1;
  /**
   * 胴を回す角度 (度、時計回り。0 / 90 / 180 / 270)。**1 番ピンから最後のピンへ向く向き** —
   * 0 は左から右 (`packageTurn`)。省けば 0。
   */
  readonly turn?: number;
  /** ねじ穴を抜く色 (基板の地)。**下の穴の並びと紛れないように**基板の色で抜く。 */
  readonly plate: string;
  /** 胴の色 (テーマが決める黒)。 */
  readonly chipBody: string;
  /** 樹脂に刻む字の色 (型番)。無ければ明るい灰。 */
  readonly chipText?: string;
};

/** 樹脂に刻む字の既定の色。 */
const ENGRAVE_INK = '#e8ebf0';

/**
 * 胴の高さの半分。**穴のピッチで決める** — 実物の寸法をピッチに対する比で
 * 持っておくと、基板が変わっても同じ大きさに見える。
 */
export function packageReach(part: BodyPart, pitch: number): number {
  if (part.type === 'potentiometer') return 1.1 * pitch;
  if (part.type === 'slide-switch') return 0.8 * pitch;
  // TO-220 は放熱タブのぶん胴が高い。実物 (10mm 角ほど) に寄せて丸より大きく取る。
  if (part.variant === 'to220') return 1.4 * pitch;
  // 変換基板は SOT の胴よりずっと大きい (ピンヘッダを載せる基板そのもの)。
  if (isSmdAdapter(part.variant ?? null)) return 1.05 * pitch;
  // TO-92 は幅 4.5mm ほど。穴のピッチ 2.54mm に対して直径 2 ピッチ弱に収める。
  return 0.95 * pitch;
}

/**
 * TO-220 の胴の下の縁を、ピンの点から上へ離す量 (`reach` に対する比)。
 * ピンの点が胴の縁に重なると、金属の粒が胴を食って見えるので少し空ける。
 */
const TO220_PIN_GAP = 0.2;

/**
 * 胴がピンの中心から**上へ・下へ**伸びる量 (`drawPackage` の向きのまま。回さない)。
 * 多くの胴はピンの点を中心に上下対称だが、**TO-220 は実物の姿のとおり、ピンが下・
 * 胴と放熱タブが上** — 胴は穴の行から上へだけ伸びる (写真は型番の面を手前に、ピンを
 * 下に立てた姿)。配線よけ・名札の置き場は、この量から取る。
 */
export function packageExtent(part: BodyPart, pitch: number): { readonly up: number; readonly down: number } {
  const reach = packageReach(part, pitch);
  if (part.variant === 'to220' && isThreeLeadPackage(part)) return { up: reach * (2 + TO220_PIN_GAP), down: 0 };
  return { up: reach, down: reach };
}

/** `drawPackage` が TO-220 の胴で描く部品か (半固定抵抗などの `to220` は無いが、型で絞っておく)。 */
const isThreeLeadPackage = (part: BodyPart): boolean =>
  part.type !== 'potentiometer' && part.type !== 'slide-switch';

/**
 * 胴の横幅の半分。**丸い TO-92 以外は縦より横に広い**。
 * 配線がよける領域と描画の両方がここから幅を取る。**係数を 2 か所に持たない**:
 * 分けて持っていたころは障害物だけが丸の半径のままで、横に広い胴の上を配線が
 * 通っていた。
 */
export function packageHalfWidth(part: BodyPart, pitch: number): number {
  const reach = packageReach(part, pitch);
  if (part.type === 'potentiometer') return part.variant === 'knob' ? reach : reach * 1.2;
  if (part.type === 'slide-switch') return reach * 1.6;
  if (part.variant === 'to220') return reach * 1.15;
  if (isSmdAdapter(part.variant ?? null)) return reach * 1.35;
  return reach;
}

/** 平らな面の位置 (中心からの距離。胴の半径に対する比)。実物の TO-92 なりの削り具合。 */
const FLAT_AT = 0.62;

/** つまみが走る溝の幅。胴の内側に収めて、端で切れないようにする。 */
const SLOT_WIDTH_RATIO = 0.6875;

/** 変換基板の上の胴を、ピンヘッダから離す量 (px)。 */
const CHIP_CLEAR = 2;

/**
 * パッケージの胴。種類と姿で選ぶ。知らない組み合わせは TO-92 の丸。
 */
export function drawPackage(part: BodyPart, shape: PackageShape, ink: BodyInk = REAL_INK): string {
  // TO-92 は自分で回す (胴に刻む字を逆さにしないため)。
  if (isTo92Look(part)) return to92Shell(part, shape, ink);
  const drawn = uprightShell(part, shape, ink);
  return turned(drawn, shape);
}

/** TO-92 の D 形で描く部品か。 */
export function isTo92Look(part: BodyPart): boolean {
  return part.type !== 'potentiometer' && part.type !== 'slide-switch'
    && part.variant !== 'to220' && !isSmdAdapter(part.variant ?? null);
}

/** ピンの並びの向き (1 番ピン → 最後のピン) を、胴を回す角度にする。**y は下向き** (画面・行番号)。 */
export function packageTurn(dx: number, dy: number): number {
  const step = Math.round(Math.atan2(dy, dx) / (Math.PI / 2));
  return (((step % 4) + 4) % 4) * 90;
}

/** 胴の中心まわりに回す。0 度はそのまま返す。 */
function turned(drawn: string, shape: PackageShape): string {
  const turn = shape.turn ?? 0;
  return turn === 0 ? drawn : element('g', { transform: `rotate(${num(turn)} ${num(shape.cx)} ${num(shape.cy)})` }, drawn);
}

function uprightShell(part: BodyPart, shape: PackageShape, ink: BodyInk): string {
  if (part.type === 'potentiometer') {
    return part.variant === 'knob' ? knobShell(shape, ink) : potentiometerShell(shape, ink);
  }
  if (part.type === 'slide-switch') return slideSwitchShell(shape, ink);
  if (part.variant === 'to220') return to220Shell(part, shape, ink);
  return adapterShell(part, shape, ink);
}

/**
 * 型番を胴に刻むか。**3 端子レギュレータと 3 ピンの IC だけ** — 型番が部品の正体で、
 * 実物の胴にも刻んである。トランジスタなどは今までどおり刻まない。
 */
const engravesValue = (part: BodyPart): boolean => part.type === 'regulator' || part.type === 'ic3';

/** 刻む字の大きさの上限 (`reach` に対する比)。 */
const ENGRAVE_SIZE = 0.4;

/** 字の送り幅の見積もりに足す余裕 (太字は `textFit` の見積もりより広い)。 */
const ENGRAVE_BOLD = 1.2;

/**
 * 胴に刻む型番。`centre` の真ん中に置き、`room` (幅) に収まらないなら字を縮める。
 * 値が無い (空) なら何も刻まない。
 */
function engrave(part: BodyPart, shape: PackageShape, centre: { readonly x: number; readonly y: number }, room: number): string {
  const text = part.value?.trim() ?? '';
  if (!engravesValue(part) || text === '') return '';
  const size = Math.min(shape.reach * ENGRAVE_SIZE, room / (textWidth(text) * ENGRAVE_BOLD));
  return svgText(centre.x, centre.y + size * 0.35, text, {
    'font-size': num(size), 'font-weight': 700, fill: shape.chipText ?? ENGRAVE_INK,
  });
}

/**
 * TO-92。上から見ると**片側が平らな D 形**。丸だけで描くと**どちらが平らな面か分からず**、
 * 実物を差すときに裏返せてしまう (ピン名は図には書いてあるが、実物の胴には書いていない)。
 *
 * **穴の順は「平らな面を手前にして左から」** (各フェンスの手引き)。上から見て 1 番ピンが
 * 左なら平らな面は手前 (下) で、並びを回せば胴も同じだけ回る。
 */
function to92Shell(part: BodyPart, shape: PackageShape, ink: BodyInk): string {
  const { cx, cy, reach } = shape;
  const flatY = cy + reach * FLAT_AT;
  const half = Math.sqrt(Math.max(reach * reach - (reach * FLAT_AT) ** 2, 0));
  // **輪郭そのものを D にする。** 丸を描いてから平らな面の内側を胴と同じ色で
  // 塗っていたことがあるが、同じ色では丸は削れず、弦が 1 本乗った丸のままだった
  // (実機で「D 型になっていない」と指摘された)。弦の両端を大きいほうの弧で結んで閉じる。
  const outline = `M ${num(cx - half)} ${num(flatY)}`
    + ` A ${num(reach)} ${num(reach)} 0 1 1 ${num(cx + half)} ${num(flatY)} Z`;
  const body = element('path', {
    d: outline, fill: ink.paint(shape.chipBody), stroke: ink.paint('#14171c'), 'stroke-width': 1.2,
  });
  // 型番は丸い側へ寄せる。真ん中のピンの点 (中心) に字が掛からない深さまで離し、
  // 幅は平らな面の弦 (2 * half) に合わせる。**字は回さず、置き場だけを回す**。
  const turn = ((shape.turn ?? 0) * Math.PI) / 180;
  const depth = reach * TO92_ENGRAVE_AT;
  const middle = { x: cx + Math.sin(turn) * depth, y: cy - Math.cos(turn) * depth };
  return turned(body, shape) + engrave(part, shape, middle, half * 2 * ENGRAVE_ROOM);
}

/** TO-92 に型番を刻む深さ (中心から丸い側へ。`reach` に対する比)。 */
const TO92_ENGRAVE_AT = 0.45;

/** 型番を収める幅の、胴の幅に対する比 (縁に触れない余白)。 */
const ENGRAVE_ROOM = 0.9;

/**
 * TO-220。放熱タブつきの角い胴で、TO-92 の丸とは大きさも形も違う。
 * **実物の写真と同じ向き — ピンが下、放熱タブ (ねじ穴つき) が上** で、その間に黒い樹脂の胴。
 * 胴は穴の行から上へ伸び (`packageExtent`)、`side` には従わない。ピン名は胴の下 (ピンの手前)。
 * regulator・ic3 は型番を樹脂の面の真ん中に刻む。
 */
function to220Shell(part: BodyPart, shape: PackageShape, ink: BodyInk): string {
  const { cx, cy, reach, halfWidth } = shape;
  const bottom = cy - reach * TO220_PIN_GAP;
  const top = bottom - reach * 2;
  const tabHeight = reach * 0.8;

  const plastic = element('rect', {
    x: num(cx - halfWidth), y: num(top), width: num(halfWidth * 2), height: num(reach * 2), rx: 3,
    fill: ink.paint('#23272e'), stroke: ink.paint('#12151a'),
  });
  const tab = element('rect', {
    x: num(cx - halfWidth), y: num(top), width: num(halfWidth * 2), height: num(tabHeight), rx: 2,
    fill: ink.paint('#b9c0c9'), stroke: ink.paint('#7c848e'),
  });
  // 取り付けねじの穴。基板の色で抜くと、下の穴の並びと紛れない。
  const hole = element('circle', {
    cx: num(cx), cy: num(top + tabHeight / 2), r: num(reach * 0.2), fill: ink.paint(shape.plate),
  });
  // 型番は樹脂の面 (タブの下から胴の下の縁まで) の真ん中。
  const face = { x: cx, y: (top + tabHeight + bottom) / 2 };
  return plastic + tab + hole + engrave(part, shape, face, halfWidth * 2 * ENGRAVE_ROOM);
}

/**
 * 面実装の部品を載せた**変換基板**。実物の作り方そのもの — SOT のピンの間隔は
 * 0.95mm で、2.54mm の穴には届かないので、変換基板に載せてから差す。
 *
 * **描くのは基板ごと 1 つの部品**。小さな基板の上に面実装の胴が乗り、縁から
 * ピンヘッダが出る (ピンはそのピンヘッダの位置)。**載っている物は表の実寸で描く**
 * (`smd.ts`) — S-Mini (SOT-346) と SOT-23 は胴の幅が 0.3mm 違う。1 番と 2 番のピンを
 * ピンヘッダの側に向け、3 番 (SOT-89 はタブ) を反対に向ける。
 */
function adapterShell(part: BodyPart, shape: PackageShape, ink: BodyInk): string {
  const { cx, cy, reach, halfWidth, side } = shape;
  const board = element('rect', {
    x: num(cx - halfWidth), y: num(cy - reach), width: num(halfWidth * 2), height: num(reach * 2), rx: 2,
    fill: ink.paint(ADAPTER_BOARD.fill), stroke: ink.paint(ADAPTER_BOARD.edge),
  });
  // 白いシルク (変換基板の見分けどころ)。
  const silk = element('rect', {
    x: num(cx - halfWidth + 2), y: num(cy - reach + 2),
    width: num(Math.max(halfWidth * 2 - 4, 1)), height: num(Math.max(reach * 2 - 4, 1)), rx: 1.5,
    fill: 'none', stroke: ink.paint(ADAPTER_BOARD.silk), 'stroke-width': 0.8,
  });
  // ピンヘッダの列 (ピンの並ぶ側の縁)。
  const headerY = side > 0 ? cy - reach + 2.5 : cy + reach - 2.5;
  const header = element('rect', {
    x: num(cx - halfWidth + 1.5), y: num(headerY - 1.5),
    width: num(Math.max(halfWidth * 2 - 3, 1)), height: 3, rx: 1.5,
    fill: ink.paint(ADAPTER_BOARD.header),
  });
  const look = smdLook(part.variant ?? null);
  if (look === null || look.spec.kind !== 'sot') return board + silk + header;
  // 胴はピンヘッダから少し離す。1 番・2 番のピン (-y) がピンヘッダの側を向くように、
  // ピンヘッダが下にあるときは上下を裏返す。
  const chip = element(
    'g',
    { transform: `translate(${num(cx)} ${num(cy + side * CHIP_CLEAR)})${side > 0 ? '' : ' scale(1 -1)'}` },
    sotGlyph(look.spec, ink),
  );
  return board + silk + header + chip;
}

/** 半固定抵抗。上から見た四角い本体と、回すためのねじの頭。 */
function potentiometerShell(shape: PackageShape, ink: BodyInk): string {
  const { cx, cy, reach, halfWidth } = shape;
  const shell = element('rect', {
    x: num(cx - halfWidth), y: num(cy - reach), width: num(halfWidth * 2), height: num(reach * 2), rx: 3,
    fill: ink.paint('#2b6fd4'), stroke: ink.paint('#1b4a91'),
  });
  const head = element('circle', {
    cx: num(cx), cy: num(cy), r: num(reach * 0.6), fill: ink.paint('#dfe4ee'), stroke: ink.paint('#8a929c'),
  });
  const slot = element('rect', {
    x: num(cx - reach * 0.45), y: num(cy - 1.6), width: num(reach * 0.9), height: 3.2, rx: 1.2,
    fill: ink.paint('#5a6472'),
  });
  return shell + head + slot;
}

/**
 * つまみ付きの可変抵抗 (ボリューム)。**半固定と実物が違う** — 半固定はねじで
 * 回す平たい四角、こちらは丸い胴から軸が立つ。上から見ると軸の丸が見える。
 */
function knobShell(shape: PackageShape, ink: BodyInk): string {
  const { cx, cy, reach } = shape;
  const body = element('circle', {
    cx: num(cx), cy: num(cy), r: num(reach), fill: ink.paint('#5a6472'), stroke: ink.paint('#3b424c'),
  });
  const shaft = element('circle', {
    cx: num(cx), cy: num(cy), r: num(reach * 0.45), fill: ink.paint('#c8ced7'), stroke: ink.paint('#8a929c'),
  });
  // 軸の頭の溝。回す向きが図から読めるようにする。
  const slot = element('rect', {
    x: num(cx - reach * 0.34), y: num(cy - 1.4), width: num(reach * 0.68), height: 2.8, rx: 1.2,
    fill: ink.paint('#5a6472'),
  });
  return body + shaft + slot;
}

/**
 * スライドスイッチ。**つまみは真ん中に描く**:
 * どちらに倒して使うかは図では決まらないので、片側に寄せると嘘になる。
 */
function slideSwitchShell(shape: PackageShape, ink: BodyInk): string {
  const { cx, cy, reach, halfWidth } = shape;
  const shell = element('rect', {
    x: num(cx - halfWidth), y: num(cy - reach), width: num(halfWidth * 2), height: num(reach * 2), rx: 3,
    fill: ink.paint('#e8ebf0'), stroke: ink.paint('#8a929c'),
  });
  const slotHalf = halfWidth * SLOT_WIDTH_RATIO;
  const slot = element('rect', {
    x: num(cx - slotHalf), y: num(cy - 5), width: num(slotHalf * 2), height: 10, rx: 5,
    fill: ink.paint('#3f4650'),
  });
  const knob = element('rect', {
    x: num(cx - 5), y: num(cy - 7.5), width: 10, height: 15, rx: 2,
    fill: ink.paint('#b9bec7'), stroke: ink.paint('#6b7280'),
  });
  return shell + slot + knob;
}
