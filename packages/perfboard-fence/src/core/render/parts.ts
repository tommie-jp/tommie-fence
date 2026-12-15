import {
  BOARD_HALO_OPACITY, BOARD_INK_OPACITY, REAL_INK, boardBox, boardChip, connectorBox, dipChip, directSotSpec, drawBody, drawConnector, drawDipAdapter, drawSipAdapter,
  drawDirectSot, drawPackage, drawsOwnLeads,
  element, fit, hasBody,
  drawNamedChip, lookupBoardPart, lookupNamedChip, lookupPinout, num, bodySize, packageExtent, packageHalfWidth, packageReach, sipHeader,
  smaBody as drawSmaBody, svgText, chipAlongX, sipBox, sipLegendDepth, transformerCore, transformerExtent, TEXT_HALO_WIDTH, drawModuleOutline, moduleSide,
  partPlateColor, pinLabel, plateInk, plateLook,
} from 'fence-kit';
import type { BodyInk, BodyPart, ChipInk, Lang } from 'fence-kit';
import { dipPinout } from '../parts/pinout.ts';
import { LIMITS, clampText } from '../limits.ts';
import type { Layout } from '../model/layout.ts';
import {
  BODY_HEIGHT, SMA_BASE, SMA_PLAIN, SMA_SIZE, bodyRect, connectorShapeOf, edgeMountOf,
} from '../placement/geometry.ts';
import type { OrientedRect } from '../placement/geometry.ts';
import { hatchFill } from './hatch.ts';
import { isEdgeMount } from '../parts/types.ts';
import { footprintOf } from '../parts/footprint.ts';
import type { PlacedPart, Point, Rect } from '../types.ts';
import { captionRoom, captionWidth } from './captions.ts';
import type { CaptionRoom, Obstacle } from './captions.ts';
import { jointMark } from './joints.ts';
import { WHITE_OUTLINE } from './finish.ts';
import { packageLeads, packagePinDots } from './packagePins.ts';
import { OUTLINE_MARGIN, WIRE_WIDTH } from './wires.ts';
import type { Theme } from './theme.ts';

/**
 * 胴の下端からキャプションの**頭**まで。**胴の大きさで変わる部品**があるので、
 * 下端から測る。字は基準線から上へ伸びるので、置くときは字の高さも足す
 * (足さないと字の頭が胴に食い込む。実機で「文字と重なっていないか確認して」)。
 */
const CAPTION_GAP = 4;
/** 字が基準線から上へ出る高さの、字の大きさに対する比 (大文字の高さ)。 */
const CAPTION_CAP = 0.72;
/** 字が基準線から下へ出る深さの、字の大きさに対する比。胴の上に置くときに使う。 */
const CAPTION_DESCENT = 0.2;

/**
 * 部品 1 つぶんの名札の置き場所。`CaptionRoom` を部品の名前で包んだもの —
 * 自分の胴は避けない (名札は胴の脇に置くので、必ず接している)。
 */
/** 名札の印。部品表の絵から名札を外すのに使う。 */
export const CAPTION_CLASS = 'pf-caption';

export type PartRoom = {
  readonly place: (x: number, below: number, above: number, width: number) => number;
  readonly pick: (candidates: readonly Rect[]) => number;
  readonly blocked: (box: Rect) => boolean;
};

const roomOf = (room: CaptionRoom, owner: string): PartRoom => ({
  place: (x, below, above, width) => room.place(x, below, above, width, owner),
  pick: (candidates) => room.pick(candidates, owner),
  blocked: (box) => room.blocked(box, owner),
});
/** 図に出す名前と値。値が無ければ名前だけ。 */
const caption = (part: PlacedPart): string =>
  part.value === null ? part.id : `${part.id} ${clampText(part.value, LIMITS.labelLength)}`;

/**
 * 基板からはみ出す字を切る。使える幅は**中央から近いほうの基板の端まで**の 2 倍。
 *
 * `limits.ts` が切っているのは**文字数** (60) で、幅ではない。切らずに置くと
 * viewBox の外へ出て**黙って消える**ので、読む側は切れたことにも気づけない
 * (breadboard が同じ穴を踏んでいる)。切った跡を `…` で残すのはそちらと同じ約束。
 *
 * 画布ではなく基板を境にするのは、字が画布の縁に貼り付くと読みにくいため。
 */
function fitToBoard(text: string, x: number, fontSize: number, layout: Layout): string {
  const { board } = layout;
  const room = Math.min(x - board.x, board.x + board.width - x) * 2;
  return fit(text, Math.max(0, room) / fontSize);
}

/**
 * その置き場所に字が丸ごと収まるか。**切るのと同じ物差しで見る** (`fitToBoard`) —
 * 別に測ると、収まると言った場所で `…` に切られる。
 */
const roomFor = (text: string, x: number, fontSize: number, layout: Layout): boolean =>
  fitToBoard(text, x, fontSize, layout) === text;

/** 縦に置いた部品のキャプションが、基板の上下に収まる幅。 */
function fitDown(text: string, y: number, fontSize: number, layout: Layout): string {
  const { board } = layout;
  const room = Math.min(y - board.y, board.y + board.height - y) * 2;
  return fit(text, Math.max(0, room) / fontSize);
}

/**
 * 部品のキャプション。**縦に置いた部品では字も縦にする** (時計回りに 90 度)。
 *
 * 横のままだと、細長い部品の脇に長い字が伸びて隣の部品や配線に被る。
 * 字を部品と同じ向きに寝かせれば、どの部品の名前かが位置で分かる。
 * **図ごと回さない** — 回すのは字の並びだけで、読む向きは左から右のまま。
 */
function partLabel(
  text: string,
  rect: { readonly cx: number; readonly cy: number; readonly height: number; readonly angle: number },
  pins: { readonly x: number; readonly y: number },
  theme: Theme,
  layout: Layout,
  room?: PartRoom,
  /** 胴の脇に別の字 (SIP のピンの名前) があるとき、その外まで逃がす距離。 */
  belowExtra = 0,
  /**
   * その字のある側。横に寝た胴なら +1 が下、縦に立った胴なら +1 が右 (SIP のピンの名前と同じ約束)。
   * **名札はこの側を先に試し、字の外へ置く** — 反対の脇は、モジュールの胴が張り出していることがある。
   */
  extraSide: 1 | -1 = 1,
  /** 字も縁取りも透かさない (マイコンボードの名札)。胴の下の穴に重なるので、透かすと穴が字に混ざる。 */
  solid = false,
): string {
  const size = theme.metrics.textSize;
  const style = {
    // 部品表の絵 (`partsListIcons.ts`) は同じ描き方で描いて、名札だけをこの印で外す。
    class: CAPTION_CLASS,
    fill: theme.palette.plateText,
    'font-size': num(size),
    halo: theme.palette.plate,
    haloOpacity: solid ? 1 : BOARD_HALO_OPACITY, inkOpacity: solid ? 1 : BOARD_INK_OPACITY,
  };
  // **横に寝ている胴はそのまま下に書く。** 図の大半はこれなので、傾きの計算に
  // 巻き込まないでおく (`sin` の丸めで字が 0.01 度ずれるようなことも起きない)。
  const tilt = turned(rect.angle);
  if (Math.abs(tilt) < UPRIGHT) {
    const below = rect.cy + rect.height / 2 + (extraSide === 1 ? belowExtra : 0) + CAPTION_GAP + size * CAPTION_CAP;
    const above = rect.cy - rect.height / 2 - (extraSide === -1 ? belowExtra : 0) - CAPTION_GAP - size * CAPTION_DESCENT;
    // **線・ほかの胴・ほかの名札に当たったら避ける** (`captions.ts`)。真下に
    // GND の線が通ると名札に取り消し線が引かれたように見え、3 ピンの真ん中のピンから
    // 下ろした線は型番を縦に貫いた (教科書の図で)。名札どうしなら 1 行下げる
    // (実機で `Q1 2SC1815` と `D1 1N60` が重なった)。
    const shown = fitToBoard(text, pins.x, size, layout);
    const [first, second] = extraSide === 1 ? [below, above] : [above, below];
    const baseline = room?.place(pins.x, first, second, captionWidth(shown, theme)) ?? first;
    return svgText(pins.x, baseline, shown, style);
  }

  // **傾いた胴には字も同じだけ傾ける。** 斜めに置いた部品の名前だけ水平だと、
  // どの部品の名前なのかが胴と離れて読めなくなる (胴の上に重なることもある)。
  // 置くのは胴の脇 — 字の下側にあたる向きへ、胴の厚みのぶんだけ寄せる。
  const away = beside(tilt);
  // 回した字は真ん中で置くので、**字の厚みの半分だけ余分に**逃がす
  // (横向きの字は下端で置くため、その半分が要らない)。
  const gap = rect.height / 2 + CAPTION_GAP + size / 2;
  const upright = Math.abs(Math.sin(tilt)) > Math.abs(Math.cos(tilt));
  // **縦に立った胴では、ピンの名前のある脇 (右が +1) を名前の外まで逃がす。** 足さないと、
  // 名札が名前の列に重なった (52 の 05-etc 5-3 の RJ45 のヘッダ)。
  const namesOn = (sign: number): boolean => upright && sign * away.x * extraSide > 0.5;
  const sideOf = (sign: number): Point => {
    const reach = gap + (namesOn(sign) ? belowExtra : 0);
    return { x: pins.x + sign * away.x * reach, y: pins.y + sign * away.y * reach };
  };
  const fittedAt = (point: Point): string => (upright
    ? fitDown(text, point.y, size, layout)
    : fitToBoard(text, point.x, size, layout));
  // **縦に立った胴は、塞がっていれば反対の脇へ。** 斜めの胴は動かさない。
  // 先に試すのはピンの名前のある脇 (反対の脇はモジュールの胴が張り出していることがある)。
  const first = upright && belowExtra > 0 && !namesOn(1) && namesOn(-1) ? -1 : 1;
  const sides = upright && Math.abs(Math.cos(tilt)) < 1e-9 && room !== undefined ? [first, -first] : [first];
  const chosen = sides.length === 1 ? 0 : room!.pick(sides.map((sign) => {
    const point = sideOf(sign);
    const length = captionWidth(fittedAt(point), theme);
    return { x: point.x - size / 2, y: point.y - length / 2, width: size, height: length };
  }));
  const at = sideOf(sides[chosen] ?? 1);
  const fitted = fittedAt(at);

  return element(
    'g',
    { transform: `translate(${num(at.x)} ${num(at.y)}) rotate(${num(degrees(tilt))})` },
    svgText(0, 0, fitted, { ...style, 'dominant-baseline': 'middle' }),
  );
}

/** これより寝ていれば横向きの字として書く (1 度ぶん。丸めの揺れを拾わない)。 */
const UPRIGHT = Math.PI / 180;

/**
 * 字を回す角。**上下がひっくり返らない向きへ畳む** — 実物の部品は
 * どちら向きに挿しても同じものなので、名前が逆さまに出る理由がない。
 */
function turned(angle: number): number {
  const half = Math.PI / 2;
  const folded = Math.atan2(Math.sin(angle), Math.cos(angle));
  if (folded > half) return folded - Math.PI;
  if (folded < -half) return folded + Math.PI;
  return folded;
}

/**
 * 字を置く向き (胴からどちらへ寄せるか)。字の下側にあたる向きで、
 * **真上に立った胴だけは右脇**にする (左に寄せると基板の外へ出ていきやすい)。
 */
function beside(tilt: number): { readonly x: number; readonly y: number } {
  const perpendicular = { x: -Math.sin(tilt), y: Math.cos(tilt) };
  return perpendicular.y < 1e-9 && perpendicular.x < 0
    ? { x: -perpendicular.x, y: -perpendicular.y }
    : perpendicular;
}

const degrees = (radians: number): number => (radians * 180) / Math.PI;

/** 同軸コネクタの金物と、中の絶縁体の色。**実物の色**なのでテーマから触らせない。 */
const SMA_METAL = '#b9bfc6';
const SMA_METAL_EDGE = '#7f868d';
const SMA_DIELECTRIC = '#f2f3f5';
/** アースのピン。胴と同じ銀だと 1 つの塊に見えるので、少し濃くして際を出す。 */
const SMA_GROUND = '#9aa2ab';
/** 腕を基板に留めた半田。**ランドの銀と同じ**なので、接点として読める。 */
const SMA_SOLDER = '#d7dce1';
/** 接点の印の半径。腕の厚みに収まる大きさ。 */
const CONTACT = 3.5;
/** 中心導体。オスはピン (金)、メスは穴 (暗い口)。 */
const SMA_PIN = '#d8b64a';

/** 中心導体が胴から出ている長さ (穴 1 つぶん)。**書かれた穴までは伸ばさない**。 */
const SMA_PIN_REACH = 20;

/** アースの腕より先へ出す分。凹 (アース) と凸 (信号) の見分けはこの差。 */
const SMA_PIN_LEAD = 8;
const SMA_SOCKET = '#2b2f33';
/** 胴に書く姿の名前。金物の上に載るので、明るい地に読める濃さにする。 */

/**
 * SMA コネクタ (上向き)。**姿は fence-kit と共通** — breadboard にも同じ
 * コネクタを置けるようにするために引き上げた。基板の縁に載せる横置き
 * (`smaEdgeBody`) だけはこちらに残る — 縁の無い基板には置き場が無い。
 */
// **姿は breadboard と同じ**にする (実機で「sma の実態図を breadboard と同じに」)。
// 合わせ面の丸は四角の真ん中 — 姿の名前は胴に刷らず、胴の下へ出す (`smaBadge`)。
const smaBody = (part: PlacedPart): string =>
  drawSmaBody({ type: 'sma', variant: part.variant, pins: [] }, 0);

/**
 * 端面実装 (横置き) の SMA。基板の縁に載せて、**首から先を基板の外へ出す**形。
 * 上から見た姿なので、ねじ山は胴の横筋として出し、合わせ面は先端に来る。
 *
 * 胴の形は当たり判定と同じ矩形に収める (`placement/geometry.ts`) — はみ出して
 * 描くと、図では重なって見えるのに何も言わない、が起きる。
 */
function smaEdgeBody(
  part: PlacedPart,
  width: number,
  edgeX: number,
  legX: number,
  tips: readonly number[],
  theme: Theme,
): string {
  const half = SMA_SIZE / 2;
  const tip = -width / 2;
  // 左から**ねじ部・ねじなし・台座**。ねじ部とねじなしは同じ太さの筒で、
  // 台座だけが太い。**台座の右端が基板の縁**に来る (実物もそこで基板を挟む)。
  const baseFrom = edgeX - SMA_BASE;
  const plainFrom = baseFrom - SMA_PLAIN;
  const barrelHalf = half * 0.62;
  const male = part.variant === 'male-edge';

  const metal = (x: number, wide: number, tall: number, round: number): string => element('rect', {
    x: num(x), y: num(-tall / 2), width: num(wide), height: num(tall), rx: round,
    fill: SMA_METAL, stroke: SMA_METAL_EDGE, 'stroke-width': 1,
  });

  const barrel = metal(tip, plainFrom - tip, barrelHalf * 2, 2);
  const plain = metal(plainFrom, SMA_PLAIN, barrelHalf * 2, 1);
  const base = metal(baseFrom, SMA_BASE, SMA_SIZE, 3);

  // ねじ山はねじ部だけに立てる。**ねじなしと見分けが付く**ようにするため。
  const threads = [6, 12, 18, 24, 30]
    .filter((offset) => tip + offset < plainFrom - 2)
    .map((offset) => element('line', {
      x1: num(tip + offset), y1: num(-barrelHalf + 2), x2: num(tip + offset), y2: num(barrelHalf - 2),
      stroke: SMA_METAL_EDGE, 'stroke-width': 1,
    }))
    .join('');

  // 合わせ面。メスは中心が穴、オスは中心のピンがねじの先へ出る。
  const face = element('rect', {
    x: num(tip + 3), y: num(-barrelHalf * 0.55), width: 3, height: num(barrelHalf * 1.1), rx: 1,
    fill: SMA_DIELECTRIC,
  });
  const mating = male
    ? element('rect', { x: num(tip - 6), y: -2, width: 9, height: 4, rx: 1, fill: SMA_PIN })
    : element('rect', { x: num(tip + 3), y: -3, width: 3, height: 6, fill: SMA_SOCKET });

  // 基板に載る側は 2 つのピン。**アースが凹、信号線が凸**で、形でも見分けが付く
  // ようにする — どちらも金物なので、色だけでは区別できない。
  const armHalf = half * 0.62;
  const armThick = half * 0.34;
  const groundEnd = legX + 6;
  const web = edgeX + 4;
  // アースは口の開いた**凹**。上下の腕と、その間の谷が 1 つの部品に見える。
  const ground = element('polygon', {
    points: [
      [edgeX, -armHalf], [groundEnd, -armHalf], [groundEnd, -armHalf + armThick],
      [web, -armHalf + armThick], [web, armHalf - armThick],
      [groundEnd, armHalf - armThick], [groundEnd, armHalf], [edgeX, armHalf],
    ].map(([x = 0, y = 0]) => `${num(x)},${num(y)}`).join(' '),
    fill: SMA_GROUND, stroke: SMA_METAL_EDGE, 'stroke-width': 1,
  });
  // **アースのピンは凹の両端の先端** (`parts/footprint.ts`)。そこが半田付けする
  // ところなので、**ピンの番地の上に**ピンの印を出し、**その上に半田の玉を乗せる** —
  // ピンが半田の下に来るのが実物の重なり (ほかの部品のピンも同じ)。配線が届く先と
  // 印が別の場所にあると、どちらへ付けるのか読めない。腕の形はそのまま
  // (先端が上下の行の銅箔に触れる)。
  const contacts = tips
    .map((tip) => element('circle', {
      cx: num(legX), cy: num(tip), r: num(CONTACT),
      fill: SMA_SOLDER, stroke: SMA_METAL_EDGE, 'stroke-width': 1,
    }) + jointMark(legX, tip, theme))
    .join('');

  // 信号線は**凹の谷から出る凸**。アースの腕より先へ出ることが形の見分けだが、
  // **書かれた穴までは伸ばさない** — 穴が基板の奥にあるとき、そこまで伸ばした絵は
  // 「長い棒の付いた部品」になって実物と違う (実機で指摘された)。
  const centre = element('rect', {
    x: num(edgeX), y: -2.5,
    width: num(Math.max(SMA_PIN_REACH, groundEnd + SMA_PIN_LEAD - edgeX)), height: 5, rx: 1,
    fill: SMA_PIN,
  });

  return `${barrel}${threads}${plain}${base}${face}${mating}${centre}${ground}${contacts}`;
}

/**
 * コネクタの胴に書く姿の名前。**オスとメスは形の細部でしか違わない**ので、
 * 字でも言う — 図を見て買う人・挿す人が、合う相手を取り違えないように。
 *
 * **胴と一緒に回さない。** 基板の右の縁に載せたコネクタは胴が 180 度回るので、
 * 一緒に回すと鏡文字になる。字はいつも水平に置く。
 */
function smaBadge(
  part: PlacedPart,
  at: { x: number; y: number },
  theme: Theme,
  anchor: 'middle' | 'start' | 'end' = 'middle',
): string {
  if (part.type !== 'sma' || part.variant === null) return '';

  const male = part.variant.startsWith('male');
  const size = theme.metrics.textSize;
  // **胴の下、名前の 1 行下に置く。** 胴に刷ると合わせ面の丸を下へ押しやることに
  // なり、breadboard と姿が変わる (実機で「同じにする」)。字は 1 行で足りる。
  const room = (SMA_SIZE * 1.4) / size;
  const at2 = { x: at.x, y: at.y + SMA_SIZE / 2 + CAPTION_GAP + size * (CAPTION_CAP + 1.15) };

  return svgText(at2.x, at2.y, fit(`SMA ${male ? 'male' : 'female'}`, room), {
    anchor,
    fill: theme.palette.plateText,
    'font-size': num(size),
    halo: theme.palette.plate,
    haloOpacity: BOARD_HALO_OPACITY, inkOpacity: BOARD_INK_OPACITY,
  });
}

const genericBody = (width: number, theme: Theme): string =>
  element('rect', {
    x: num(-width / 2), y: num(-BODY_HEIGHT / 2), width: num(width), height: BODY_HEIGHT,
    rx: 3, fill: theme.palette.body, stroke: theme.palette.bodyEdge, 'stroke-width': 1,
  });

/**
 * 白黒で刷る図の塗り。**名前のある色は網に移し、生の色は地の色に落とす** —
 * 実物の色をそのまま残すと、白黒の図に色だけが残って「色で意味を持たせない」が
 * 破れる (`hatch.ts` が解いた問題)。色のある図はそのまま通す。
 */
const inkOf = (theme: Theme): BodyInk => (theme.hatch === true
  ? {
    paint: (color, name) => (name === undefined
      ? monoBodyColor(color, theme)
      : hatchFill(name, theme.palette.caption)),
  }
  : REAL_INK);

/** 部品の基板の色 (部品の行の末尾に書いた色)。書いていなければ null (実物の色で描く)。 */
const plateOf = (part: PlacedPart): string | null => (part.color == null ? null : partPlateColor(part.color));

/** 基板のある部品の塗り。**色を書いた部品だけ**、変換基板の塗りを書いた色に替える。 */
const partInk = (theme: Theme, part: PlacedPart): BodyInk => {
  const plate = plateOf(part);
  return plate === null ? inkOf(theme) : plateInk(inkOf(theme), plate);
};

/**
 * 白黒のときの、名前を持たない色の落とし先。**塗りか縁かを明るさで見分ける** —
 * 濃い色は縁として引かれているので、地に落とすと形が消える。
 */
const monoBodyColor = (color: string, theme: Theme): string =>
  (isDark(color) ? theme.palette.bodyEdge : theme.palette.body);

/** その色は暗いか (16 進の 3 成分の平均で見る)。名前や `none` は暗くない扱い。 */
function isDark(color: string): boolean {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (hex === undefined) return false;
  const value = Number.parseInt(hex, 16);
  const mean = (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3;
  return mean < 128;
}

/**
 * 胴の姿。**共有の形があればそれを使う** (`fence-kit/parts/bodies.ts`) —
 * 実物の部品の話で基板に依らないので、breadboard と同じ絵になる (52 の docs/18)。
 * ここに残るのはこの基板だけの姿 — 同軸コネクタと、姿を持たない種類の箱。
 */
const bodyOf = (
  part: PlacedPart,
  width: number,
  span: number,
  theme: Theme,
  mount: { readonly edgeX: number; readonly legX: number; readonly tips: readonly number[] } | null,
): string => {
  if (part.type === 'sma') {
    return mount === null
      ? smaBody(part)
      : smaEdgeBody(part, width, mount.edgeX, mount.legX, mount.tips, theme);
  }
  if (hasBody(part.type)) return drawBody(asBody(part), span, inkOf(theme));
  return genericBody(width, theme);
};

/**
 * 共有の形が読む姿。**この文法に極性の印は無い**ので、ピンの名前は空で渡す —
 * 共有の側は「印が無ければ先に書いた穴が + 側」の規則で描く
 * (breadboard で印を書かなかったときと同じ絵)。
 */
const asBody = (part: PlacedPart): BodyPart => ({
  type: part.type,
  value: part.value,
  variant: part.variant,
  pins: part.pins.map(() => ({ name: '' })),
});

/**
 * 共有の形に渡す「ピンからピンまでの長さ」。**胴の幅から逆に引く** —
 * こちらは当たり判定と同じ胴の幅 (`bodyRect`) を持っていて、共有の形は
 * ピンの間隔から胴を決めるので、同じ胴になる長さを渡す。
 *
 * **胴がピンを覆う種類 (水晶) は逆に引けない**ので、本当の間隔をそのまま渡す。
 * あちらの当たり判定も同じ間隔から出している (`bodyRect`)。
 */
const spanOf = (part: PlacedPart, from: Point, to: Point, width: number): number =>
  (part.type === 'crystal'
    ? Math.hypot(to.x - from.x, to.y - from.y)
    : width / (SPAN_RATIO[part.type] ?? 0.6));

/**
 * 種類ごとの「胴の幅 ÷ ピンの間隔」。**共有の形の数式と同じ値**
 * (`fence-kit/parts/bodies.ts` の `bodySize`)。
 */
const SPAN_RATIO: Record<string, number> = {
  resistor: 0.6, capacitor: 0.55, crystal: 0.6, inductor: 0.6, buzzer: 0.5,
  diode: 0.55, zener: 0.55, schottky: 0.55, diac: 0.55, varicap: 0.4,
  photoresistor: 0.45, thermistor: 0.45, 'thermistor-ntc': 0.45, 'thermistor-ptc': 0.45,
  varistor: 0.45, reed: 0.6, fuse: 0.6, lamp: 0.42, 'ferrite-bead': 0.5,
};

/**
 * 2 ピンの部品。**胴は 2 つの穴を結ぶ線の上に、その傾きのまま描く**ので、
 * 各部品の形は「原点が中央・x 軸がピンの向き」の座標で書けばよい。
 */
function renderTwoLead(part: PlacedPart, layout: Layout, theme: Theme, room?: PartRoom): string {
  const [first, second] = part.pins;
  const rect = bodyRect(part, layout);
  if (!first || !second || !rect) return '';

  const from = layout.point(first.address);
  const to = layout.point(second.address);
  // **胴の形は当たり判定と同じものを使う** (placement/geometry.ts)。
  // 別々に持つと、図では重なって見えるのに何も言わない、が起きる。
  const center = { x: rect.cx, y: rect.cy };
  const angle = (rect.angle * 180) / Math.PI;
  const width = rect.width;

  // 3 引数 rotate() を読まないレンダラがあるので translate と rotate に分ける。
  // 端面実装は胴が基板の縁から外へ張り出すので、**基板の縁とピンがどこに来るか**を
  // 局所座標で渡す (胴の中心とピンの中点がずれるのはこの姿だけ)。
  const mount = isEdgeMount(part.type, part.variant) ? edgeMountOf(part, layout) : null;
  // **端面実装と、自分でピンを描く胴 (水晶) にはピンの線を引かない。** ピンを結ぶ線は
  // 「胴の両端から出たリード」の絵で、金物のコネクタでは中心導体と凹の先端を結ぶ線に
  // 見える (先端は中心線の上下にあるので、斜めに渡って余計にそう読める)。
  // 水晶のピンは缶の下から出るので、穴を渡る線は実物に無い。
  // **ピンの線は配線と同じ太さで、白い縁** (`wires.ts`)。細い灰色の線は緑の基板に沈み、
  // ピンがどの穴に入るのかが読みにくかった。白黒の図は配線と同じく縁取らない。
  const leadLine = (attributes: Record<string, string | number>): string => element('line', {
    x1: num(from.x), y1: num(from.y), x2: num(to.x), y2: num(to.y), 'stroke-linecap': 'round', ...attributes,
  });
  const lead = mount !== null || drawsOwnLeads(part.type) ? '' : (theme.hatch === true ? '' : leadLine({
    stroke: WHITE_OUTLINE, 'stroke-width': WIRE_WIDTH + OUTLINE_MARGIN,
  })) + leadLine({ stroke: theme.palette.lead, 'stroke-width': WIRE_WIDTH });
  const body = element(
    'g',
    { transform: `translate(${num(center.x)} ${num(center.y)}) rotate(${num(angle)})` },
    bodyOf(part, width, spanOf(part, from, to, width), theme, mount),
  );
  // **キャプションはピンの真ん中の下**。胴の中心に置くと、基板の外へ張り出す部品
  // (端面実装の SMA) で字が基板から出て、地に紛れるか幅ゼロで `…` に切られる。
  // 縦は胴の下端から測る — 中心から一定の距離だと、胴の大きい部品で字が胴に載る。
  // 端面実装は 2 本目のピンが中心線の上下にあるので、**中心導体の行**で測る。
  // **端面実装は字の入る場所まで引き戻す。** 凹は基板の縁を挟むので、先端を基板の外の
  // 列にも書ける (`g0`)。そのときピンの中点は基板の縁に寄りすぎて幅が取れず、
  // **部品の名前が `…` になって図から消える** (実機で図16 で踏んだ)。
  // 入らないときは中心導体の穴へ — そこは必ず基板の内側にある。
  const middleX = (from.x + to.x) / 2;
  const pinMiddle = mount === null
    ? { x: middleX, y: (from.y + to.y) / 2 }
    : {
      x: roomFor(caption(part), middleX, theme.metrics.textSize, layout) ? middleX : from.x,
      y: from.y,
    };
  // **測るのは描かれている胴**。当たり判定の矩形 (`bodyRect`) は 2 ピンをどれも
  // 同じ高さで見るので、円板 (バリスタ・CdS) や玉のように背の高い胴では
  // 字が胴に食い込む (実機で「varistor、文字が被らないようにして」)。
  // 姿ごとの寸法は `bodySize` が持っていて、描く側もそこから引いている。
  const drawn = bodySize(asBody(part), spanOf(part, from, to, width));
  const label = partLabel(
    caption(part),
    { ...rect, height: Math.max(rect.height, drawn.height) },
    pinMiddle,
    theme,
    layout,
    room,
  );

  // 姿の名前は**基板の外に出ている胴の真ん中**に置く。台座は 1mm しかないので
  // そこに寄せると基板に掛かり、ピンの側に寄せると配線に被る。
  //
  // **左右の縁に載せたときは、字を胴の先端 (基板から遠い端) に揃える。** 真ん中に
  // 置くと字の基板側の端が基板の縁まで届き、行の名前 (`G`) に掛かる (実機の NanoVNA の
  // 冊の治具の図すべてで `SMA female` の `e` が `G` に重なっていた)。
  const blockX = mount === null ? 0 : (-width / 2 + mount.edgeX) / 2;
  const sideways = mount !== null && Math.abs(Math.cos(rect.angle)) > 0.9;
  const tipX = rect.cx + (-width / 2) * Math.cos(rect.angle);
  const badgeAt = {
    x: sideways ? tipX : rect.cx + blockX * Math.cos(rect.angle),
    y: rect.cy + blockX * Math.sin(rect.angle),
  };
  const anchor = !sideways ? 'middle' : Math.cos(rect.angle) > 0 ? 'start' : 'end';

  return `${lead}${body}${smaBadge(part, badgeAt, theme, anchor)}${label}`;
}

/**
 * 箱で描く部品か。**ピンの数ではなく形で決める** — `sip2` はピンが 2 本でも
 * パッケージなので、軸物のように傾けて描いてはいけない。
 */
const isBoxed = (part: PlacedPart): boolean => {
  const kind = footprintOf(part.type)?.kind;
  // マイコンボードも箱。**列の間隔が広い DIP** として同じ道を通る。
  return kind === 'dip' || kind === 'switch' || kind === 'sip' || kind === 'board' || kind === 'named' || kind === 'wound';
};

/**
 * 3 ピンの部品。**パッケージの姿は fence-kit にある** (`parts/packages.ts`) —
 * 実物の話で基板に依らないので、breadboard と同じ絵になる (52 の docs/18 の手順 4)。
 * ここに残るのは基板の話 — ピンの点、キャプション、どちら側に寄せるか。
 */
/**
 * 胴を回す角度 (度。0 / 90 / 180 / 270)。**1 番ピンから最後のピンへ向く向き**を
 * 見る — 「回す」(`R`) はピンの番地を書き換えるので、その並びの向きがそのまま
 * パッケージの向きになる。
 *
 * **180 度も別の向きとして数える。** 軸の傾きだけを見ていたころは、回しても
 * TO-92 の平らな面が上を向いたままだった (実機で指摘された)。
 *
 * **画面の座標ではなく番地で数える。** 半田面 (裏返した基板) は列を反転して
 * 描くので、点の差で数えると裏だけ 180 度回ってしまう。向きは書かれた番地の
 * ものであって、どちらから見るかで変わらない。
 */
export function packageAngle(part: PlacedPart): number {
  const from = part.pins.at(0)?.address;
  const to = part.pins.at(-1)?.address;
  if (!from || !to) return 0;
  const step = Math.round(Math.atan2(to.row - from.row, to.col - from.col) / (Math.PI / 2));
  return ((step % 4) + 4) % 4 * 90;
}

/**
 * 胴がピンの中心から下へ伸びる量 (名札を胴の下に置くために測る)。多くの胴は回しても同じ
 * `packageReach` だが、**TO-220 は上へだけ伸びる** (ピンが下・タブが上) ので、
 * 回した向きで下への伸びが変わる (0 度は 0、180 度は胴の長さ、横向きは胴の幅の半分)。
 */
function captionReach(part: PlacedPart, layout: Layout, angle: number): number {
  const body = asBody(part);
  const { up, down } = packageExtent(body, layout.pitch);
  if (down === up) return packageReach(body, layout.pitch);
  if (angle === 0) return down;
  if (angle === 180) return up;
  return packageHalfWidth(body, layout.pitch);
}

function renderPackage(part: PlacedPart, layout: Layout, theme: Theme, room?: PartRoom): string {
  const rect = bodyRect(part, layout);
  if (!rect) return '';

  const drawn = drawPackage(asBody(part), {
    cx: rect.cx,
    cy: rect.cy,
    reach: packageReach(asBody(part), layout.pitch),
    halfWidth: packageHalfWidth(asBody(part), layout.pitch),
    // **キャプションを置く側**。この基板に溝は無いので、行の増える向きに揃える。
    side: 1,
    plate: theme.palette.plate,
    chipBody: theme.palette.chipBody,
    chipText: theme.palette.chipText,
  }, partInk(theme, part));
  // **胴はピンの並びに沿って回す。** 全穴が独立している基板なので 3 ピンをどの向きにも
  // 挿せる。回さないと TO-92 の平らな面がピンの 1 本を向いてしまい、実物ではありえない
  // 向きになる (平らな面とピンの並びは平行)。**キャプションは回さない** — 字は
  // いつも横で読めるほうがよく、向きは胴の形が示す。
  const angle = packageAngle(part);
  const shell = angle === 0
    ? drawn
    : element('g', { transform: `rotate(${num(angle)} ${num(rect.cx)} ${num(rect.cy)})` }, drawn);

  const leads = packageLeads(part, asBody(part), { x: rect.cx, y: rect.cy }, angle, layout, theme);

  const label = partLabel(
    caption(part),
    { cx: rect.cx, cy: rect.cy, height: captionReach(part, layout, angle) * 2, angle: 0 },
    { x: rect.cx, y: rect.cy },
    theme,
    layout,
    room,
  );
  return `${leads}${shell}${packagePinDots(part, layout, theme)}${label}`;
}

/**
 * パッケージに渡す色。**基板ではなく部品の色**。breadboard と同じものを渡すので、
 * 同じ絵になる (実機で「全ての部品の見た目を breadboard と perfboard で
 * 共通にする。breadboard を基準にする」)。
 */
const CHIP_SCALE = 1;

/**
 * SIP のピンの名前 (胴の外、行の増える側) が胴の縁から出る深さ。fence-kit の
 * `sipLegends` と同じ寸法 (縁取りの半分 + 隙間 + 字の高さと深さ)。
 */
export const SIP_LEGEND_DEPTH = 1 + 0.5 + CHIP_SCALE * 6.5 * (0.72 + 0.2);
const chipInk = (theme: Theme): ChipInk => ({
  body: theme.palette.chipBody,
  pin: theme.palette.chipPin,
  chipText: theme.palette.chipText,
  plate: theme.palette.plate,
  outside: theme.palette.plateText,
  halo: theme.palette.plate,
  haloWidth: TEXT_HALO_WIDTH,
});

/**
 * DIP・SIP・マイコンボード。**姿は fence-kit にある** (`parts/chips.ts`)。
 * 基板の話として残るのはピンの穴の座標だけで、絵は breadboard と 1 つの実装を
 * 分け合う — どちらも実体配線図なので、同じ部品が基板によって違って見える
 * 理由が無い (実機で「sip*、dip* は breadboard と見た目を同じにする」)。
 *
 * **ピンの番号は書かれた順**。この基板のピンには名前が無く (穴がそのままピン)、
 * 1 番から数えた番号がそのまま実物のピン番号になる。
 *
 * **字の大きさは breadboard に合わせる** (`CHIP_SCALE`)。樹脂に刷る字は
 * 部品の姿の一部で、基板に書く字 (`metrics.textSize`) とは別のもの。
 */
function renderChip(
  part: PlacedPart,
  kind: 'dip' | 'sip' | 'board' | 'named',
  layout: Layout,
  theme: Theme,
  room?: PartRoom,
  lang: Lang = 'ja',
): string {
  const points = part.pins.map((pin) => layout.point(pin.address));
  if (points.length === 0) return '';

  const shared = {
    points,
    pitch: layout.pitch,
    caption: caption(part),
    scale: CHIP_SCALE,
    ink: chipInk(theme),
    // **ピンの名前は胴の中** (番号のすぐ内側)。この基板の線はピンの穴から出るので、胴の外の
    // 帯 (breadboard の置き場) に書くと、ピンから出る線が必ず名前を横切った。
    namesInside: true,
    // IC ソケットの枠 (DIP だけ。`dipChip` が読む)。
    socket: part.socket === true,
  };
  const numbers = points.map((_, index) => String(index + 1));

  // ピンに名前のある DIP 型。ピンの名前と品名 (7 セグは面) を載せる (52 の docs/66)。
  const named = kind === 'named' ? lookupNamedChip(part.type, part.variant) : null;
  if (named !== null) {
    // 何も書かなければ品名を出す (breadboard と同じ)。
    const shown = part.value === null ? `${part.id} ${named.name}` : shared.caption;
    return drawNamedChip({ ...shared, caption: shown, names: named.pins.map((pin) => pin.name), chip: named });
  }

  if (kind === 'dip') {
    // **1 番ピンはピンの並びの先頭** (`parts/footprint.ts` の pinsOf が 1 番から返す)。
    // 回してもピンの並びのほうが回るので、切り欠きは常に 0 番の側。
    // 姿があれば DIP 化した変換基板 (`dip8/sop`)。外形は DIP と同じ。
    // 型番がピンの名前の表にあれば、番号 (縁) と名前 (胴の外) の 2 段 (52 の docs/95)。
    const printed = dipPinout(part);
    // 面実装しか無い型番 (3SK291) は、変換基板に載せた実寸の胴で描く。
    const chip = printed === null ? undefined : lookupPinout(part.value, part.pins.length)?.chip;
    if (printed !== null && chip !== undefined) {
      return drawDipAdapter({ ...shared, names: printed, pinOne: 0, chip, label: part.id, paint: partInk(theme, part) });
    }
    if (printed !== null) return dipChip({ ...shared, names: printed, numbers, pinOne: 0 });
    return part.variant === null
      ? dipChip({ ...shared, names: numbers, pinOne: 0 })
      : drawDipAdapter({ ...shared, names: numbers, pinOne: 0, variant: part.variant, paint: partInk(theme, part) });
  }
  if (kind === 'sip') {
    // **名前は行の増える側へ。** この基板に溝は無いので、どちらでも読めるほうを
    // 1 つに決める (breadboard は溝の側)。
    // 型番がピンの名前の表にあれば印字の名前 (1 列の変換基板の `3SK291`)。
    const pinout = lookupPinout(part.value, part.pins.length);
    const plate = plateOf(part);
    // **色はモジュールなら基板に、1 列のモジュール (KY-040 など) なら胴に**。キットのヘッダ (銀の帯) は替えない。
    const look = plate !== null && pinout?.module === undefined ? plateLook(plate) : pinout?.look;
    if (pinout?.chip !== undefined) {
      return drawSipAdapter({ ...shared, names: dipPinout(part) ?? numbers, nameSide: 1, chip: pinout.chip, label: part.id, paint: partInk(theme, part) });
    }
    // **モジュール (キットの基板とジャック) は、基板の縁に近い脇へ張り出す。** ピンの名前は
    // 反対の脇 (基板の側) に出す — 同じ脇だと胴の上に字が載る。外形は `moduleOf` と同じ判定。
    const module = pinout?.module;
    const side = module === undefined ? null : moduleSide(points, layout.board, module);
    const nameSide: 1 | -1 = side === null ? 1 : side === 1 ? -1 : 1;
    const outline = module === undefined || side === null ? '' : drawModuleOutline({ points, pitch: layout.pitch, side, outline: module, ...(plate === null ? {} : { plate }) });
    const options = { ...shared, names: dipPinout(part) ?? numbers, nameSide, ...(look === undefined ? {} : { look }) };
    // **名前は胴の外。** 上から見た図なのでピンは胴の中心線に ○ で描き、胴に刷ると
    // 真ん中のピンの ○ と食い合う。外では線と字を避けて置く (`partLabel`)。
    const bar = sipBox(points, layout.pitch);
    const alongX = chipAlongX(points);
    const centre = { x: bar.x + bar.width / 2, y: bar.y + bar.height / 2 };
    return outline + sipHeader(options) + partLabel(
      caption(part),
      { cx: centre.x, cy: centre.y, height: alongX ? bar.height : bar.width, angle: alongX ? 0 : Math.PI / 2 },
      centre,
      theme,
      layout,
      room,
      alongX ? sipLegendDepth(options.names, layout.pitch, CHIP_SCALE) : SIP_LEGEND_DEPTH,
      nameSide,
    );
  }

  // **マイコンボードの名前は胴の下。** 基板の中に置くと長いピンの名前
  // (`ADC_VREF 35`) と食い合う。ほかの部品と側も揃う。
  const definition = lookupBoardPart(part.type);
  const box = boardBox(points, layout.pitch, definition);
  const drawn = boardChip({
    points,
    pitch: layout.pitch, scale: CHIP_SCALE, ink: chipInk(theme),
    // 使う機能 (`use=`) を選んだピンは、名前の欄に機能の名前を出す (`ADC1 32`)。
    names: (definition?.pins ?? []).map((pin) => pinLabel(pin, part.uses)),
    definition,
    // オンボードの部品 (`onboard=`)。書かなければ表の物を全部描く (52 の docs/170)。裏の物に添える語は図の言語。
    onboard: part.onboard ?? null, leds: part.leds ?? null, lang,
  });
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  return drawn + partLabel(
    caption(part), { cx: centre.x, cy: centre.y, height: box.height, angle: 0 }, centre, theme, layout, room, 0, 1, true,
  );
}

/**
 * ピンが 3 本以上ある部品。**ピンを囲む箱**として描き、ピンは穴まで短い線で出す。
 *
 * DIP は 1 番ピン側にノッチを描く。実物と同じ向きの目印が無いと、
 * **図を見ながら挿すときに 180 度回して挿せてしまう**。
 */
function renderBox(part: PlacedPart, layout: Layout, theme: Theme, room?: PartRoom, lang: Lang = 'ja'): string {
  const rect = bodyRect(part, layout);
  const first = part.pins[0];
  if (!rect || !first) return '';

  // **パッケージの姿は fence-kit が描く** (`parts/chips.ts`)。ここに残るのは
  // タクトスイッチと変圧器の 2 つだけ。
  const kind = footprintOf(part.type)?.kind;
  if (kind === 'dip' || kind === 'sip' || kind === 'board' || kind === 'named') return renderChip(part, kind, layout, theme, room, lang);

  const leads = packagePinDots(part, layout, theme);

  // **変圧器は箱の中身を fence-kit が描く** (実物の話で基板に依らない)。
  // 外の枠は要らないので、ここでは描かずに中身だけを置く。
  if (kind === 'wound') {
    const look = { variant: part.variant, model: part.value, pitch: layout.pitch };
    const core = element(
      'g',
      { transform: `translate(${num(rect.cx)} ${num(rect.cy)})` },
      transformerCore(rect.width, rect.height, REAL_INK, look),
    );
    // 名札は描いた胴の外へ — トロイダルの輪はピンの箱より大きく、箱の高さで置くと輪の真ん中に字が乗った。
    const drawn = transformerExtent(rect.width, rect.height, look);
    const shortSide = look.variant === 'toroid' ? drawn.height : Math.min(rect.width, rect.height);
    return `${core}${leads}${partLabel(
      caption(part),
      { cx: rect.cx, cy: rect.cy, height: shortSide, angle: 0 },
      { x: rect.cx, y: rect.cy },
      theme,
      layout,
      room,
    )}`;
  }

  // **タクトスイッチは黒い樹脂**。IC と同じ色にすると、図でどちらか分からない。
  // **透かさない** — 実物の胴は不透明で、下の穴には配線できない。
  const body = element('rect', {
    x: num(rect.cx - rect.width / 2), y: num(rect.cy - rect.height / 2),
    width: num(rect.width), height: num(rect.height), rx: 3,
    fill: SWITCH_FILL, stroke: SWITCH_EDGE, 'stroke-width': 1,
  });
  const tall = rect.height > rect.width;
  const label = partLabel(
    caption(part),
    { cx: rect.cx, cy: rect.cy, height: tall ? rect.width : rect.height, angle: tall ? Math.PI / 2 : 0 },
    { x: rect.cx, y: rect.cy },
    theme,
    layout,
    room,
  );

  return `${body}${switchMarks(part, rect)}${leads}${label}`;
}

/**
 * USB コネクタ。**姿は fence-kit にある** (`parts/connectors.ts`) — 変換基板ごと描き、
 * ピンの名前は基板に刷る。breadboard と同じ絵になる。
 *
 * **名札はピンの側** (基板の内側)。差し込み口が下を向くとき、胴の下に書くと
 * 基板の外へ張り出した金物のさらに先になり、画布から出て切れる。そのときだけ
 * 胴の上 (ピンの列の後ろ) に置く。
 *
 * **横はピンの列の真ん中。** 胴の真ん中にすると、横の縁へ張り出したコネクタでは
 * 字の基準が基板の外になり、基板に収める切り詰め (`fitToBoard`) で `…` だけになる
 * (図を見て直した)。ピンは必ず基板の穴にある。
 */
function renderConnector(part: PlacedPart, layout: Layout, theme: Theme, room?: PartRoom): string {
  if (part.pins.length === 0) return '';
  const shape = connectorShapeOf(part, layout);
  const box = connectorBox(shape);
  const drawn = drawConnector({ ...shape, ink: partInk(theme, part) });
  const xs = shape.points.map((point) => point.x);
  const centre = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: box.y + box.height / 2 };

  if (shape.facing === 'down') {
    const size = theme.metrics.textSize;
    return drawn + svgText(centre.x, box.y - CAPTION_GAP, fitToBoard(caption(part), centre.x, size, layout), {
      fill: theme.palette.plateText,
      'font-size': num(size),
      halo: theme.palette.plate,
      haloOpacity: BOARD_HALO_OPACITY, inkOpacity: BOARD_INK_OPACITY,
    });
  }
  return drawn + partLabel(
    caption(part),
    { cx: centre.x, cy: centre.y, height: box.height, angle: 0 },
    centre,
    theme,
    layout,
    room,
  );
}

/** タクトスイッチの樹脂。**IC より黒い** (実物も真っ黒な成型品)。 */
const SWITCH_FILL = '#23272e';
const SWITCH_EDGE = '#12151a';

/**
 * タクトスイッチの押しボタン。**胴の真ん中に立つ丸**が実物の見分けどころで、
 * これが無いと黒い箱にしか見えない。スイッチでなければ何も足さない。
 */
function switchMarks(part: PlacedPart, rect: OrientedRect): string {
  if (footprintOf(part.type)?.kind !== 'switch') return '';

  return element('circle', {
    cx: num(rect.cx), cy: num(rect.cy), r: num(Math.min(rect.width, rect.height) * 0.28),
    fill: '#c9cfd8', stroke: '#6b7280', 'stroke-width': 1,
  });
}

/**
 * 直付けの SOT。**姿は fence-kit にある** (`drawDirectSot`) — 胴を 1 番・2 番の行と
 * 3 番の行の間に置き、ピン先から穴まで半田の線を引く。当たり判定と同じ置き方
 * (`bodyRect` → `sotMountOf`)。名札は胴の下。
 */
function renderDirectSot(part: PlacedPart, layout: Layout, theme: Theme, room?: PartRoom): string {
  const rect = bodyRect(part, layout);
  if (rect === null || part.variant === null) return '';
  const drawn = drawDirectSot({
    points: part.pins.map((pin) => layout.point(pin.address)),
    variant: part.variant,
    lead: theme.palette.lead,
    ink: inkOf(theme),
  });
  // 縦に置いた胴は、長さのほうが上下に伸びる。
  const upright = Math.abs(Math.sin(rect.angle)) > Math.SQRT1_2;
  return drawn + partLabel(
    caption(part),
    { cx: rect.cx, cy: rect.cy, height: upright ? rect.width : rect.height, angle: 0 },
    { x: rect.cx, y: rect.cy },
    theme,
    layout,
    room,
  );
}

/** 形ごとの描き方。部品表の絵 (`partsListIcons.ts`) も同じ関数で描く。 */
export function renderOne(part: PlacedPart, layout: Layout, theme: Theme, room: PartRoom, lang: Lang = 'ja'): string {
  const kind = footprintOf(part.type, part.variant)?.kind;
  if (kind === 'connector') return renderConnector(part, layout, theme, room);
  if (kind === 'three-lead' && directSotSpec(part.variant) !== null) return renderDirectSot(part, layout, theme, room);
  if (isBoxed(part)) return renderBox(part, layout, theme, room, lang);
  if (kind === 'three-lead') return renderPackage(part, layout, theme, room);
  return renderTwoLead(part, layout, theme, room);
}

/**
 * 基板に載せた部品を全部。`edit` のときは**掴むための印**で 1 つずつ包む
 * (図そのものをマップにするため。52 の docs/13)。既定では包まない —
 * 貼る図は 1 バイトも変わらない。
 */
export const renderParts = (
  parts: readonly PlacedPart[],
  layout: Layout,
  theme: Theme,
  edit = false,
  // **先に場所を取っているもの** (基板に書いた注釈)。名札はそこを避ける。
  taken: readonly Rect[] = [],
  // **名札が避ける線** (基板の上の配線)。胴はここで足す。
  lines: readonly Obstacle[] = [],
  // 置いた名札を知らせる先 (fence-check の幾何。52 の docs/148)。
  record?: (owner: string, box: Rect) => void,
  lang: Lang = 'ja',
): string => {
  // **名札の逃がしは書かれた順に決まる** (`captions.ts`)。
  const room = captionRoom(theme, taken, [...lines, ...parts.flatMap((part) => bodyObstacle(part, layout))], layout.board, record);
  return parts
    .map((part) => {
      const drawn = renderOne(part, layout, theme, roomOf(room, part.id), lang);
      return edit ? element('g', { class: 'cf-chip', 'data-part': part.id }, drawn) : drawn;
    })
    .join('');
};

/** 胴を、長い軸に沿った太さのある線分として (`captions.ts` の避ける形)。 */
function bodyObstacle(part: PlacedPart, layout: Layout): Obstacle[] {
  const rect = part.pins.length === 0 ? null : bodyRect(part, layout);
  if (rect === null) return [];
  const long = rect.width >= rect.height;
  const reach = (long ? rect.width - rect.height : rect.height - rect.width) / 2;
  const angle = long ? rect.angle : rect.angle + Math.PI / 2;
  const dx = Math.cos(angle) * reach;
  const dy = Math.sin(angle) * reach;
  return [{
    from: { x: rect.cx - dx, y: rect.cy - dy },
    to: { x: rect.cx + dx, y: rect.cy + dy },
    half: Math.min(rect.width, rect.height) / 2,
    owner: part.id,
  }];
}
