import { connectorStyle, lookupConnectorSymbol } from 'fence-kit';
import { num } from './num.ts';
import { isFullWidth } from '../notes.ts';
import { evenShiftOf } from '../pinGrid.ts';

/**
 * circuitikz に無くて、**この拡張が自分で宣言する記号**の置き場。
 *
 * 回路図のヘッダは「箱の片側にピンが並ぶ」形で、circuitikz 1.0 にはその記号が
 * 無い (`nport` も無いことを実機で確かめた)。`\pgfdeclareshape` は WASM の
 * TeX でも通り、**ピンのアンカーが節点ごと回る**ので、回した図でも配線が
 * 正しいピンに付く。
 *
 * **形はピンの数ごとに 1 つ宣言する。** ピンの数を register で持たせると、
 * アンカーの位置を使う側で数え直すことになる — 図に出てくる数だけ
 * 宣言するほうが読みやすく、書き出す `.tex` もそのまま組める。
 *
 * アンカーは 2 通り: `pin K` がピンの先 (配線が付く)、`bpin K` が箱の縁
 * (番号を書く場所)。circuitikz の `dipchip` と同じ呼び方に揃えてある。
 */

/**
 * ピンヘッダ (`sipN`)。回路図のヘッダは「箱の片側にピンが並ぶ」形。
 *
 * ピンの間隔と箱の大きさ (cm)。**DIP と同じ見た目**に揃えてある。
 */
const STEP = 0.5;
const HALF_WIDTH = 0.55;
const LEAD = 0.4;

/** その本数のピンの高さ (箱の中心から測る)。 */
const halfHeightOf = (pins: number, step = STEP): number => (pins * step) / 2;

/** ピン K (1 始まり) の高さ。1 番が上で、下へ数える (DIP と同じ回り方)。 */
const pinYOf = (pins: number, at: number, step = STEP): number =>
  halfHeightOf(pins, step) - step / 2 - step * (at - 1);

/**
 * 箱の四辺のアンカー。**宣言しないと `\node ... at (U.south)` が中心に落ちる**
 * (実機で、型番が箱の真ん中に重なって気づいた)。値を記号の下に出す道
 * (`underAnchor`) が回した向きに応じて 4 つとも使う。
 */
const edgeAnchors = (halfWidth: number, halfHeight: number, dy = 0): string[] => [
  `  \\anchor{north}{\\pgfpoint{0cm}{${num(halfHeight + dy)}cm}}`,
  `  \\anchor{south}{\\pgfpoint{0cm}{${num(-halfHeight + dy)}cm}}`,
  `  \\anchor{east}{\\pgfpoint{${num(halfWidth)}cm}{${num(dy)}cm}}`,
  `  \\anchor{west}{\\pgfpoint{${num(-halfWidth)}cm}{${num(dy)}cm}}`,
];

/** その本数の記号の名前。**部品の `symbol` と同じ字**にする。 */
export const sipShapeName = (pins: number): string => `sip${pins}`;

/**
 * 記号 1 つぶんの宣言。**使う本数のぶんだけ**前口上に書く
 * (読める数だけ書く。約束 6 と同じ考え方)。
 */
export const sipShapeTex = (pins: number, step = STEP): string[] =>
  headerShapeTex(sipShapeName(pins), pins, HALF_WIDTH, SIP_NUMBER_AREA, step);

/** ピンヘッダのピンの番号 (2 桁まで) が占める幅。中の値はその右の真ん中に置く。 */
const SIP_NUMBER_AREA = 0.3;

/**
 * 基板の外の機器・モジュール (`device`)。**ピンヘッダと同じ「箱の片側にピン」の形**で、
 * 左の縁にピンの名前、その右に機器の名前を刷る。**幅は名前の長さから決める** —
 * 決め打ちの幅だと、`ECHO` と `HC-SR04` が重なり、`Analog Discovery` は縁から
 * はみ出した (実機で焼いて確かめた)。
 *
 * 字の幅は見積もり (cm / 字)。ピンの名前も機器の名前も `\scriptsize`。
 */
const PIN_NAME_CHAR = 0.14;
const LABEL_CHAR = 0.15;
/**
 * 全角の字 (日本語) の幅。`\scriptsize` (7 pt) の 1.05 em (notes.ts の見積もりと同じ比)。
 * 半角と同じ幅で数えると、`クラップ発振器` がピンの名前 `OUT` に重なった (52 の docs/179)。
 */
const WIDE_LABEL_CHAR = 0.26;
/** ピンの名前の列の左右の余白と、機器の名前の左右の余白。 */
const PIN_NAME_PAD = 0.2;
const LABEL_PAD = 0.25;
const DEVICE_MIN_HALF_WIDTH = 0.8;

/** 機器の箱の寸法 (cm)。**ピンの本数・半幅・ピンの名前の列の幅**で形が決まる。 */
export type DeviceBox = { readonly pins: number; readonly halfWidth: number; readonly nameArea: number };

/** 0.1 cm に切り上げる (形の名前に載せるので、細かい違いで形を増やさない)。 */
const tenthsUp = (length: number): number => Math.ceil(length * 10 - 1e-9) / 10;

const labelWidth = (label: string): number =>
  [...label].reduce((sum, char) => sum + (isFullWidth(char) ? WIDE_LABEL_CHAR : LABEL_CHAR), 0);

export function deviceBox(names: readonly string[], label: string | null): DeviceBox {
  const nameArea = tenthsUp(PIN_NAME_PAD + Math.max(0, ...names.map((name) => [...name].length)) * PIN_NAME_CHAR);
  const labelArea = label === null ? 0 : labelWidth(label) + LABEL_PAD * 2;
  return { pins: names.length, halfWidth: tenthsUp(Math.max(DEVICE_MIN_HALF_WIDTH, (nameArea + labelArea) / 2)), nameArea };
}

/** 形の名前。**寸法が違えば別の形**にする (TeX の形は寸法を引数に取れない)。 */
export const deviceShapeName = (box: DeviceBox): string =>
  `dev${box.pins}w${Math.round(box.halfWidth * 10)}n${Math.round(box.nameArea * 10)}`;

export const deviceShapeTex = (box: DeviceBox, step = STEP): string[] =>
  headerShapeTex(deviceShapeName(box), box.pins, box.halfWidth, box.nameArea, step);

/** 点 (cm)。 */
type CmPoint = readonly [number, number];

/**
 * 片側にピンが並ぶ箱の寸法 (cm)。**TeX に書く数と同じ丸め** (`num` の 3 桁) にしてある —
 * 自前の描き手 (draw/) もここを読むので、2 つの道でアンカーが 1 つも食い違わない。
 */
export type HeaderGeometry = {
  /** ピンの先 (`pin K`)・箱の縁 (`bpin K`)・四辺 (`north` …)・中の字の真ん中 (`value`)・`center`。 */
  readonly anchors: Readonly<Record<string, CmPoint>>;
  /** 箱の左下と右上。 */
  readonly corners: readonly [CmPoint, CmPoint];
  /** ピンの線 (ピンの先 → 箱の縁)。 */
  readonly leads: readonly (readonly [CmPoint, CmPoint])[];
  /** 偶数本の箱を下へずらした量 (中の字の高さが要る)。 */
  readonly dy: number;
};

const rounded = (value: number): number => Number(num(value));

export function headerGeometry(pins: number, halfWidth: number, nameArea: number, step: number): HeaderGeometry {
  // **ピンは番地の刻みに乗せる** (52 の docs/128)。偶数本の箱は箱ごと半刻み下へずらし、
  // 上から `floor((n−1)/2)` 本目 (0 始まり) を中心の高さに置く (`pinGrid.ts`)。
  const dy = evenShiftOf(pins) * step;
  const half = halfHeightOf(pins, step);
  const legs = Array.from({ length: pins }, (_, index) => index + 1);
  const yOf = (at: number): number => rounded(pinYOf(pins, at, step) + dy);
  const point = (x: number, y: number): CmPoint => [rounded(x), rounded(y)];
  return {
    anchors: {
      center: [0, 0],
      // **その場所の真ん中そのもの。** 回した・反転した箱では字を別ノードに移すので
      // (箱の中の字は一緒に回る)、掛け先がここになる。アンカーは節点ごと裏返るので、
      // 反転した箱でもピンの名前の反対側を指す。`center` に掛けると、反転した
      // 機器の名前がピンの名前に重なった (実機で焼いて見つけた)。
      value: point(nameArea / 2, dy),
      north: point(0, half + dy), south: point(0, -half + dy), east: point(halfWidth, dy), west: point(-halfWidth, dy),
      ...Object.fromEntries(legs.flatMap((at) => [
        [`pin ${at}`, [rounded(-halfWidth - LEAD), yOf(at)]],
        [`bpin ${at}`, [rounded(-halfWidth), yOf(at)]],
      ])),
    },
    corners: [point(-halfWidth, -half + dy), point(halfWidth, half + dy)],
    leads: legs.map((at) => [[rounded(-halfWidth - LEAD), yOf(at)], [rounded(-halfWidth), yOf(at)]] as const),
    dy,
  };
}

const pgfPoint = ([x, y]: CmPoint): string => `\\pgfpoint{${num(x)}cm}{${num(y)}cm}`;

/**
 * 片側にピンが並ぶ箱。ピンヘッダと機器が幅だけ違えて使う。`nameArea` は左の縁で
 * ピンの名前 (番号) が占める幅で、中の字 (値) はその右の残りの真ん中に置く。
 */
function headerShapeTex(name: string, pins: number, halfWidth: number, nameArea: number, step: number): string[] {
  const shape = headerGeometry(pins, halfWidth, nameArea, step);
  const { dy } = shape;
  const at = (anchor: string): string => pgfPoint(shape.anchors[anchor] ?? [0, 0]);
  const legs = Array.from({ length: pins }, (_, index) => index + 1);
  const anchors = legs.flatMap((leg) => [
    `  \\anchor{pin ${leg}}{${at(`pin ${leg}`)}}`,
    `  \\anchor{bpin ${leg}}{${at(`bpin ${leg}`)}}`,
  ]);
  const leads = shape.leads.map(([from, to]) => `    \\pgfpathmoveto{${pgfPoint(from)}}\\pgfpathlineto{${pgfPoint(to)}}`);

  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${name}}{`,
    '  \\anchor{center}{\\pgfpointorigin}',
    // **中の字は、ピンの名前の列の右に残る場所の真ん中に置く。** `text` は字の左下を
    // 置く点なので、原点のままだと字が右上へずれて縁からはみ出し、箱の真ん中に
    // 置くとピンの名前に掛かった (実機で `HC-SR04` と `UART` を焼いて確かめた)。
    // 偶数本の箱は箱の真ん中が `dy` だけ下にある。
    `  \\anchor{text}{\\pgfpoint{${num(nameArea / 2)}cm-.5\\wd\\pgfnodeparttextbox}{${dy === 0 ? '' : `${num(dy)}cm`}-.5\\ht\\pgfnodeparttextbox}}`,
    `  \\anchor{value}{${at('value')}}`,
    `  \\anchor{north}{${at('north')}}`,
    `  \\anchor{south}{${at('south')}}`,
    `  \\anchor{east}{${at('east')}}`,
    `  \\anchor{west}{${at('west')}}`,
    ...anchors,
    '  \\backgroundpath{',
    `    \\pgfpathrectanglecorners{${pgfPoint(shape.corners[0])}}{${pgfPoint(shape.corners[1])}}`,
    ...leads,
    '  }',
    '}',
    '\\makeatother',
  ];
}

/**
 * 三端子レギュレータ (`regulator`)。**箱の左から入り、右から出て、下が
 * グラウンド**という回路図の慣習どおりの形。circuitikz に無いので宣言する。
 *
 * ピンはどれも**中心線に乗る** (左右は横の中心線、下は縦の中心線) ので、
 * `--` でまっすぐ引ける。番号は実物の TO-220 と同じ 1=IN / 2=GND / 3=OUT。
 */
// **字 3 つと型番が中に収まる大きさ。** 詰めると `IN` と `OUT` が型番に
// 重なる (実機で焼いて決めた)。
const REG_HALF_WIDTH = 0.95;
const REG_HALF_HEIGHT = 0.62;
const REG_LEAD = 0.4;

export const REGULATOR_SHAPE = 'reg3';

export function regulatorShapeTex(): string[] {
  const [w, h, lead] = [REG_HALF_WIDTH, REG_HALF_HEIGHT, REG_LEAD];
  const legs: readonly (readonly [number, number, number, number, number])[] = [
    // [アンカー番号, ピンの先 x, ピンの先 y, 箱の縁 x, 箱の縁 y]
    [1, -w - lead, 0, -w, 0],
    [2, 0, -h - lead, 0, -h],
    [3, w + lead, 0, w, 0],
  ];

  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${REGULATOR_SHAPE}}{`,
    '  \\anchor{center}{\\pgfpointorigin}',
    '  \\anchor{text}{\\pgfpointorigin}',
    ...edgeAnchors(w, h),
    ...legs.flatMap(([at, px, py, bx, by]) => [
      `  \\anchor{pin ${at}}{\\pgfpoint{${num(px)}cm}{${num(py)}cm}}`,
      `  \\anchor{bpin ${at}}{\\pgfpoint{${num(bx)}cm}{${num(by)}cm}}`,
    ]),
    '  \\backgroundpath{',
    `    \\pgfpathrectanglecorners{\\pgfpoint{${num(-w)}cm}{${num(-h)}cm}}`
      + `{\\pgfpoint{${num(w)}cm}{${num(h)}cm}}`,
    ...legs.map(([, px, py, bx, by]) =>
      `    \\pgfpathmoveto{\\pgfpoint{${num(px)}cm}{${num(py)}cm}}`
      + `\\pgfpathlineto{\\pgfpoint{${num(bx)}cm}{${num(by)}cm}}`),
    '  }',
    '}',
    '\\makeatother',
  ];
}

/**
 * 同軸コネクタ (`sma`)。**丸の中に中心導体、外周が外皮**という回路図の
 * 慣習どおりの形。circuitikz 1.0 に同軸コネクタの記号が無いので宣言する
 * (`coax` `plug` `socket` `jack` は無く、`bnc` は通るが線しか描かない。
 * 実機で確かめた)。
 *
 * ピンは 2 本 — **1 が中心導体 (左から入る)、2 が外皮 (下へ出る)**。
 * 実物の SMA は外皮が 4 ピンだが、図とネットリストで意味を持つのは
 * 「どこが中心でどこが外皮か」の 2 つだけ (実体配線図の 2 つと同じ決め方)。
 *
 * **外皮の丸は中心導体が入る側を開ける。** 閉じた丸にすると、中心導体の線が
 * 縁を横切って外皮と中心が繋がって見える (実機で「アースは中心に接続しない」と
 * 指摘された)。circuitikz 自身の `bnc` も同じで、ピンの出る側の丸を切り欠いて
 * 描いている (吐かせた SVG が丸をその帯で clip していた)。
 */
const SMA_RADIUS = 0.3;
const SMA_LEAD = 0.4;
const SMA_CORE = 0.07;
/** 外皮の丸を開ける角度 (中心導体の入る向きから上下へ、度)。 */
const SMA_GAP = 24;

export const SMA_SHAPE = 'smacoax';

/** 丸の上の点 (角度は度、真右が 0 度で反時計回り)。 */
const onCircle = (degrees: number, radius: number): string => {
  const radians = (degrees * Math.PI) / 180;
  return `\\pgfpoint{${num(radius * Math.cos(radians))}cm}{${num(radius * Math.sin(radians))}cm}`;
};

export function smaShapeTex(): string[] {
  const [r, lead] = [SMA_RADIUS, SMA_LEAD];
  // 中心導体は真横 (180 度) から入る。その前後を開けて、残りを弧で描く。
  const [from, to] = [180 + SMA_GAP, 180 - SMA_GAP + 360];
  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${SMA_SHAPE}}{`,
    '  \\anchor{center}{\\pgfpointorigin}',
    '  \\anchor{text}{\\pgfpointorigin}',
    ...edgeAnchors(r, r),
    // 1 = 中心導体 (左)、2 = 外皮 (下)。
    `  \\anchor{pin 1}{\\pgfpoint{${num(-r - lead)}cm}{0cm}}`,
    `  \\anchor{pin 2}{\\pgfpoint{0cm}{${num(-r - lead)}cm}}`,
    `  \\anchor{bpin 1}{\\pgfpoint{${num(-r)}cm}{0cm}}`,
    `  \\anchor{bpin 2}{\\pgfpoint{0cm}{${num(-r)}cm}}`,
    '  \\backgroundpath{',
    // 外皮は中心導体の入る側を開けた弧。閉じた丸だと中心導体の線が縁を貫く。
    `    \\pgfpathmoveto{${onCircle(from, r)}}`,
    `    \\pgfpatharc{${from}}{${to}}{${num(r)}cm}`,
    // 中心導体は丸の真ん中まで引いて、先を塗り潰した点にする。
    `    \\pgfpathmoveto{\\pgfpoint{${num(-r - lead)}cm}{0cm}}\\pgfpathlineto{\\pgfpointorigin}`,
    // 外皮は丸の縁まで (中心には触れない)。
    `    \\pgfpathmoveto{\\pgfpoint{0cm}{${num(-r - lead)}cm}}\\pgfpathlineto{\\pgfpoint{0cm}{${num(-r)}cm}}`,
    '  }',
    '  \\foregroundpath{',
    `    \\pgfpathcircle{\\pgfpointorigin}{${num(SMA_CORE)}cm}`,
    '    \\pgfusepath{fill}',
    '  }',
    '}',
    '\\makeatother',
  ];
}

/**
 * USB コネクタ (`usb-a` / `usb-c`)。**箱の右にピンが並び、左に差し込み口**という
 * 置き方 (KiCad の USB の記号と同じ)。circuitikz 1.0 にコネクタの記号は無いので
 * 宣言する。ピンの数は表の長さ (fence-kit。Type-A は 4 本、Type-C は 6 本) で、
 * 名前は箱の中に書く (`pinLabels`。字は SVG に差し込む — 約束 7)。
 *
 * **口の形で種類を見分ける** — 正面から見た穴の形で、Type-C は長丸、Type-A は
 * 角に舌が片側へ寄った形。回路図でオス・メスは描き分けない (ピンの意味は同じ)。
 *
 * ピンはどれも**中心線に乗らない** (`pinRow`)。ピンの間隔と箱の縦はピンヘッダと同じ。
 */
const USB_HALF_WIDTH = 0.95;
const USB_LEAD = 0.4;
/** 口の中心。箱の左寄り (右半分はピンの名前が入る)。 */
const USB_MOUTH_X = -0.5;

const USB_SHAPES: Readonly<Record<string, string>> = { 'usb-a': 'usbacon', 'usb-c': 'usbccon' };

/** TeX の形の名前に数字は使わない (`terminal2` → `terminaltwocon`)。 */
const DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/**
 * その種類の記号の名前。コネクタの表 (fence-kit) に無ければ null。USB は前からの名前、
 * ほか (ターミナルブロック。52 の docs/140) は綴りから作る。
 */
export const connectorShapeName = (type: string): string | null => {
  if (Object.hasOwn(USB_SHAPES, type)) return USB_SHAPES[type] ?? null;
  if (connectorStyle(type) === null) return null;
  return `${type.replace(/[0-9]/g, (digit) => DIGIT_WORDS[Number(digit)] ?? '').replace(/[^a-z]/g, '')}con`;
};

const point = (x: number, y: number): string => `\\pgfpoint{${num(x)}cm}{${num(y)}cm}`;
const rectangle = (x0: number, y0: number, x1: number, y1: number): string =>
  `\\pgfpathrectanglecorners{${point(x0, y0)}}{${point(x1, y1)}}`;

/**
 * 差し込み口の輪郭 (線) と舌 (塗り)。Type-C は縦に長い長丸の中に細い舌、
 * Type-A は縦長の角の中に、片側へ寄った舌。
 */
function usbMouth(round: boolean): { readonly outline: string[]; readonly tongue: string } {
  const cx = USB_MOUTH_X;
  if (round) {
    const [r, straight] = [0.14, 0.34];
    return {
      outline: [
        `    \\pgfpathmoveto{${point(cx - r, -straight)}}`,
        `    \\pgfpathlineto{${point(cx - r, straight)}}`,
        `    \\pgfpatharc{180}{0}{${num(r)}cm}`,
        `    \\pgfpathlineto{${point(cx + r, -straight)}}`,
        `    \\pgfpatharc{0}{-180}{${num(r)}cm}`,
        '    \\pgfpathclose',
      ],
      tongue: rectangle(cx - 0.035, -0.26, cx + 0.035, 0.26),
    };
  }
  const [halfW, halfH] = [0.17, 0.44];
  return {
    outline: [`    ${rectangle(cx - halfW, -halfH, cx + halfW, halfH)}`],
    tongue: rectangle(cx - halfW + 0.05, -halfH + 0.09, cx - 0.01, halfH - 0.09),
  };
}

/**
 * ターミナルブロックの印。**ピンごとにねじの頭** (丸に斜めの溝) を箱の左寄りに並べる。
 * 口の形は無い。
 */
function terminalScrews(pins: number): { readonly outline: string[]; readonly tongue: string } {
  const cx = USB_MOUTH_X;
  const r = 0.11;
  return {
    outline: Array.from({ length: pins }, (_, index) => {
      const y = pinYOf(pins, index + 1);
      return `    \\pgfpathcircle{${point(cx, y)}}{${num(r)}cm}`
        + `\\pgfpathmoveto{${point(cx - r * 0.7, y - r * 0.7)}}\\pgfpathlineto{${point(cx + r * 0.7, y + r * 0.7)}}`;
    }),
    tongue: '',
  };
}

export function connectorShapeTex(type: string): string[] {
  const name = connectorShapeName(type);
  const pins = lookupConnectorSymbol(type)?.pins.length ?? 0;
  if (name === null || pins === 0) return [];

  const [w, lead] = [USB_HALF_WIDTH, USB_LEAD];
  const half = halfHeightOf(pins);
  const legs = Array.from({ length: pins }, (_, index) => index + 1);
  const mouth = connectorStyle(type) === 'terminal' ? terminalScrews(pins) : usbMouth(type === 'usb-c');

  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${name}}{`,
    '  \\anchor{center}{\\pgfpointorigin}',
    '  \\anchor{text}{\\pgfpointorigin}',
    ...edgeAnchors(w, half),
    ...legs.flatMap((at) => [
      `  \\anchor{pin ${at}}{${point(w + lead, pinYOf(pins, at))}}`,
      `  \\anchor{bpin ${at}}{${point(w, pinYOf(pins, at))}}`,
    ]),
    '  \\backgroundpath{',
    `    ${rectangle(-w, -half, w, half)}`,
    ...legs.map((at) =>
      `    \\pgfpathmoveto{${point(w, pinYOf(pins, at))}}\\pgfpathlineto{${point(w + lead, pinYOf(pins, at))}}`),
    ...mouth.outline,
    '  }',
    '  \\foregroundpath{',
    `    ${mouth.tongue}`,
    '    \\pgfusepath{fill}',
    '  }',
    '}',
    '\\makeatother',
  ];
}

/** 線分 1 本 (cm)。宣言の中の道の 1 行。 */
const segment = (x0: number, y0: number, x1: number, y1: number): string =>
  `    \\pgfpathmoveto{\\pgfpoint{${num(x0)}cm}{${num(y0)}cm}}`
  + `\\pgfpathlineto{\\pgfpoint{${num(x1)}cm}{${num(y1)}cm}}`;

/** 塗った三角 (矢の先) 1 つ。先端と、残りの 2 点。 */
const triangle = (points: readonly (readonly [number, number])[]): string =>
  points.map(([x, y], index) =>
    `\\pgfpath${index === 0 ? 'moveto' : 'lineto'}{\\pgfpoint{${num(x)}cm}{${num(y)}cm}}`).join('')
  + '\\pgfpathclose';

/** ピンのアンカーと、枠の上の同じ点 (`bpin`。ここではピンの根元)。 */
const pinAnchors = (pins: readonly (readonly [number, number, number])[]): string[] =>
  pins.flatMap(([at, x, y]) => [
    `  \\anchor{pin ${at}}{\\pgfpoint{${num(x)}cm}{${num(y)}cm}}`,
    `  \\anchor{bpin ${at}}{\\pgfpoint{${num(x)}cm}{${num(y)}cm}}`,
  ]);

/**
 * リレー (2c。`relay`)。**左にコイル、右に c 接点 2 つ**、コイルと接点を破線で
 * 結ぶ。circuitikz 1.0 にリレーの記号は無い (`relay` も `relais` も落ちる。
 * 52 の docs/66 の段 0) ので宣言する。
 *
 * ピンは**上と下の辺だけ**に出る — 上がコイルの A1 と接点の NC・NO、下が A2 と
 * 共通 (COM)。アンカーの番号は DIP の位置 (G5V-2 のピンの番号) で、ピンの名前は
 * 表 (fence-kit) が当てる。接点は**コイルに電流が流れていない形** (共通が NC 側)。
 */
export const RELAY_SHAPE = 'relay2c';

const RELAY_HALF_HEIGHT = 0.9;
const COIL = { left: -1.35, right: -0.75, half: 0.45 } as const;
/** 接点 1 つの幅と、2 つ目の接点までのずれ。 */
const CONTACT = { width: 0.5, step: 1.0, pivot: -0.35, fixed: 0.3 } as const;

export function relayShapeTex(): string[] {
  const coilX = (COIL.left + COIL.right) / 2;
  const h = RELAY_HALF_HEIGHT;
  const contacts = [0, CONTACT.step];
  const lines = [
    // コイル: 箱と上下のピン。
    segment(COIL.left, -COIL.half, COIL.right, -COIL.half),
    segment(COIL.right, -COIL.half, COIL.right, COIL.half),
    segment(COIL.right, COIL.half, COIL.left, COIL.half),
    segment(COIL.left, COIL.half, COIL.left, -COIL.half),
    segment(coilX, COIL.half, coilX, h),
    segment(coilX, -COIL.half, coilX, -h),
    ...contacts.flatMap((x0) => {
      const pivotX = x0 + CONTACT.width / 2;
      return [
        // 共通は下から支点まで。NC (左) と NO (右) は上から接点の高さまで下り、内側へ短く折れる。
        segment(pivotX, -h, pivotX, CONTACT.pivot),
        segment(x0, h, x0, CONTACT.fixed),
        segment(x0, CONTACT.fixed, x0 + 0.1, CONTACT.fixed),
        segment(x0 + CONTACT.width, h, x0 + CONTACT.width, CONTACT.fixed),
        segment(x0 + CONTACT.width, CONTACT.fixed, x0 + CONTACT.width - 0.1, CONTACT.fixed),
        // 可動片は支点から NC の接点へ (電流が流れていない形)。
        segment(pivotX, CONTACT.pivot, x0 + 0.08, CONTACT.fixed - 0.02),
      ];
    }),
  ];
  const right = CONTACT.step + CONTACT.width;
  const centreX = (COIL.left + right) / 2;
  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${RELAY_SHAPE}}{`,
    `  \\anchor{center}{\\pgfpoint{${num(centreX)}cm}{0cm}}`,
    `  \\anchor{north}{\\pgfpoint{${num(centreX)}cm}{${num(h)}cm}}`,
    `  \\anchor{south}{\\pgfpoint{${num(centreX)}cm}{${num(-h)}cm}}`,
    `  \\anchor{east}{\\pgfpoint{${num(right)}cm}{0cm}}`,
    `  \\anchor{west}{\\pgfpoint{${num(COIL.left)}cm}{0cm}}`,
    // 型番は**接点の右**に出す (上下はピンで塞がっている)。字の左端を右の縁の少し外へ。
    `  \\anchor{text}{\\pgfpoint{${num(right + 0.15)}cm}{-.5\\ht\\pgfnodeparttextbox}}`,
    // 回した・反転した図の型番の置き場 (字は回らない別のノード)。接点の右の縁の外、
    // 破線の高さ。字は画面で外へ寄せるので、破線にも接点にも重ならない。
    `  \\anchor{value}{\\pgfpoint{${num(right + 0.15)}cm}{0cm}}`,
    // DIP の位置: 1 A1 / 16 A2 / 4 COM1 / 6 NC1 / 8 NO1 / 13 COM2 / 11 NC2 / 9 NO2。
    ...pinAnchors([
      [1, coilX, h], [16, coilX, -h],
      [4, CONTACT.width / 2, -h], [6, 0, h], [8, CONTACT.width, h],
      [13, CONTACT.step + CONTACT.width / 2, -h], [11, CONTACT.step, h], [9, CONTACT.step + CONTACT.width, h],
    ]),
    '  \\backgroundpath{',
    ...lines,
    '  }',
    '  \\foregroundpath{',
    // 支点の点。
    ...contacts.map((x0) => `    \\pgfpathcircle{\\pgfpoint{${num(x0 + CONTACT.width / 2)}cm}{${num(CONTACT.pivot)}cm}}{0.04cm}`),
    '    \\pgfusepath{fill}',
    // コイルと可動片を結ぶ破線 (連動していることの印)。
    '    \\pgfsetdash{{0.07cm}{0.05cm}}{0cm}',
    segment(COIL.right, 0, CONTACT.step + CONTACT.width / 2 - 0.08, 0),
    '    \\pgfusepath{stroke}',
    '    \\pgfsetdash{}{0cm}',
    '  }',
    '}',
    '\\makeatother',
  ];
}

/**
 * DIP スイッチ (`dip-switch4` / `dip-switch8`)。**開閉スイッチを連の数だけ縦に並べた箱**。
 * 左のピンが `Ak`、右のピンが `Bk` で、同じ高さの 2 本の間が k 番のスイッチ (開いた形)。
 * アンカーの番号は DIP の位置 (左が 1〜n を上から、右が 2n〜n+1 を上から)。
 * ピンの名前は箱の縁の内側に刷る (`pinLabels`) ので、接点は箱の真ん中に寄せる。
 * ピンの間隔はピンヘッダと同じ。
 */
export const dipSwitchShapeName = (ways: number): string => `dipsw${ways}`;

const DIPSW = { halfWidth: 0.95, lead: 0.4, contact: 0.22, dot: 0.035, lift: 0.17 } as const;

export function dipSwitchShapeTex(ways: number): string[] {
  const { halfWidth: w, lead, contact, dot, lift } = DIPSW;
  const half = halfHeightOf(ways);
  const rows = Array.from({ length: ways }, (_, index) => index + 1);
  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${dipSwitchShapeName(ways)}}{`,
    '  \\anchor{center}{\\pgfpointorigin}',
    // 型番は箱の下 (箱の中はスイッチで塞がっている)。
    `  \\anchor{text}{\\pgfpoint{-.5\\wd\\pgfnodeparttextbox}{${num(-half - 0.15)}cm-\\ht\\pgfnodeparttextbox}}`,
    ...edgeAnchors(w, half),
    ...rows.flatMap((row) => {
      const y = pinYOf(ways, row);
      return [
        `  \\anchor{pin ${row}}{${point(-w - lead, y)}}`,
        `  \\anchor{bpin ${row}}{${point(-w, y)}}`,
        `  \\anchor{pin ${ways * 2 + 1 - row}}{${point(w + lead, y)}}`,
        `  \\anchor{bpin ${ways * 2 + 1 - row}}{${point(w, y)}}`,
      ];
    }),
    '  \\backgroundpath{',
    `    ${rectangle(-w, -half, w, half)}`,
    ...rows.flatMap((row) => {
      const y = pinYOf(ways, row);
      return [
        segment(-w - lead, y, -w, y),
        segment(w, y, w + lead, y),
        // 可動片は左の接点から右上へ開く。
        segment(-contact, y, contact - 0.04, y + lift),
      ];
    }),
    '  }',
    '  \\foregroundpath{',
    ...rows.flatMap((row) => [-contact, contact].map((x) =>
      `    \\pgfpathcircle{${point(x, pinYOf(ways, row))}}{${num(dot)}cm}`)),
    '    \\pgfusepath{fill}',
    '  }',
    '}',
    '\\makeatother',
  ];
}

/**
 * フォトカプラ (`photocoupler`)。**左に LED、右にフォトトランジスタ**、間に光の
 * 矢 2 本。外枠は 1 つの部品であることの印。circuitikz 1.0 には無い
 * (`optocoupler` は落ちる) ので宣言する。ピンは左に A (上)・K (下)、右に C (上)・E (下)。
 * アンカーの番号は PC817 のピンの番号 (1 A / 2 K / 3 E / 4 C)。
 */
export const OPTO_SHAPE = 'opto4';

export function optoShapeTex(): string[] {
  const box = { x: 0.8, y: 0.7 };
  const pinX = 1.1;
  const pinY = 0.5;
  const led = { x: -0.4, top: 0.15, bottom: -0.15, half: 0.2 };
  const base = 0.25;
  const lines = [
    // 外枠。
    segment(-box.x, -box.y, box.x, -box.y), segment(box.x, -box.y, box.x, box.y),
    segment(box.x, box.y, -box.x, box.y), segment(-box.x, box.y, -box.x, -box.y),
    // LED: 下向きの三角と棒。A は上から、K は下から。
    segment(led.x - led.half, led.top, led.x + led.half, led.top),
    segment(led.x + led.half, led.top, led.x, led.bottom),
    segment(led.x, led.bottom, led.x - led.half, led.top),
    segment(led.x - led.half, led.bottom, led.x + led.half, led.bottom),
    segment(led.x, led.top, led.x, pinY), segment(led.x, pinY, -pinX, pinY),
    segment(led.x, led.bottom, led.x, -pinY), segment(led.x, -pinY, -pinX, -pinY),
    // フォトトランジスタ: ベースの棒、コレクタとエミッタ。
    segment(base, -0.25, base, 0.25),
    segment(base, 0.1, 0.5, 0.3), segment(0.5, 0.3, 0.5, pinY), segment(0.5, pinY, pinX, pinY),
    segment(base, -0.1, 0.5, -0.3), segment(0.5, -0.3, 0.5, -pinY), segment(0.5, -pinY, pinX, -pinY),
    // 光の矢 2 本 (LED からトランジスタへ)。
    segment(-0.12, 0.08, 0.13, 0.08), segment(-0.12, -0.08, 0.13, -0.08),
  ];
  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${OPTO_SHAPE}}{`,
    '  \\anchor{center}{\\pgfpointorigin}',
    '  \\anchor{text}{\\pgfpointorigin}',
    ...edgeAnchors(box.x, box.y),
    ...pinAnchors([[1, -pinX, pinY], [2, -pinX, -pinY], [3, pinX, -pinY], [4, pinX, pinY]]),
    '  \\backgroundpath{',
    ...lines,
    '  }',
    '  \\foregroundpath{',
    // 矢の先 (光の矢 2 本と、エミッタの矢)。
    `    ${triangle([[0.2, 0.08], [0.1, 0.13], [0.1, 0.03]])}`,
    `    ${triangle([[0.2, -0.08], [0.1, -0.03], [0.1, -0.13]])}`,
    `    ${triangle([[0.5, -0.3], [0.38, -0.29], [0.45, -0.2]])}`,
    '    \\pgfusepath{fill}',
    '  }',
    '}',
    '\\makeatother',
  ];
}

/**
 * 中点タップ付きのトランス (`transformer-ct` = 2 次だけ、`transformer-ct2` = 両側)。
 * circuitikz 1.0 の `transformer core` にはタップが無い (`tapped transformer` は 1.1 以降) ので宣言する。
 *
 * **鉄芯の 2 本線を挟んで、左に 1 次・右に 2 次**。巻線は外へ張り出す 4 つの山で、
 * 山と山の継ぎ目 (巻線の真ん中) からタップの線が外へ出る。アンカーは circuitikz の
 * `transformer` と同じ `A1` `A2` `B1` `B2` に、中点 (2 次だけなら `CT`、両側なら `ACT` `BCT`) を足したもの。
 */
export const TAPPED_TRANSFORMER_SHAPES = { secondary: 'xfmrct', both: 'xfmrct2' } as const;

export function tappedTransformerShapeTex(primaryTap: boolean): string[] {
  const name = primaryTap ? TAPPED_TRANSFORMER_SHAPES.both : TAPPED_TRANSFORMER_SHAPES.secondary;
  const pinX = 0.9;
  const pinY = 0.75;
  const coilX = 0.32;
  const bump = 0.15;
  const bumps = 4;
  const reach = bump * bumps;
  const core = 0.1;
  // 山 1 つ (下から上へ)。外側 (side = -1 が左、+1 が右) へ張り出す半円。
  const arc = (side: number, y0: number): string =>
    `\\pgfpathmoveto{\\pgfpoint{${num(side * coilX)}cm}{${num(y0)}cm}}`
    + `\\pgfpatharc{-90}{${side < 0 ? -270 : 90}}{${num(bump)}cm}`;
  const winding = (side: number): string[] =>
    Array.from({ length: bumps }, (_, index) => `    ${arc(side, -reach + index * 2 * bump)}`);
  const lead = (side: number, y: number, to: number): string => segment(side * pinX, y, side * coilX, y)
    + segment(side * coilX, y, side * coilX, to);
  // 巻線と鉄芯は太く、巻線の端とタップの線は細く (circuitikz の `transformer core` と同じ)。
  const thick = [
    ...winding(-1), ...winding(1),
    segment(-core, -reach, -core, reach), segment(core, -reach, core, reach),
  ];
  const thin = [
    lead(-1, pinY, reach), lead(-1, -pinY, -reach), lead(1, pinY, reach), lead(1, -pinY, -reach),
    // タップ (巻線の真ん中)。2 次は必ず、1 次は両側のとき。
    segment(coilX, 0, pinX, 0),
    ...(primaryTap ? [segment(-coilX, 0, -pinX, 0)] : []),
  ];
  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${name}}{`,
    '  \\anchor{center}{\\pgfpointorigin}',
    '  \\anchor{text}{\\pgfpointorigin}',
    ...edgeAnchors(pinX, pinY),
    `  \\anchor{A1}{\\pgfpoint{${num(-pinX)}cm}{${num(pinY)}cm}}`,
    `  \\anchor{A2}{\\pgfpoint{${num(-pinX)}cm}{${num(-pinY)}cm}}`,
    ...(primaryTap ? [`  \\anchor{ACT}{\\pgfpoint{${num(-pinX)}cm}{0cm}}`] : []),
    `  \\anchor{B1}{\\pgfpoint{${num(pinX)}cm}{${num(pinY)}cm}}`,
    `  \\anchor{B2}{\\pgfpoint{${num(pinX)}cm}{${num(-pinY)}cm}}`,
    `  \\anchor{${primaryTap ? 'BCT' : 'CT'}}{\\pgfpoint{${num(pinX)}cm}{0cm}}`,
    '  \\backgroundpath{',
    '    \\pgfscope\\pgfsetlinewidth{1.8\\pgflinewidth}',
    ...thick,
    '    \\pgfusepath{stroke}\\endpgfscope',
    ...thin,
    '  }',
    '}',
    '\\makeatother',
  ];
}

/**
 * デュアルゲート MOSFET (N。`nmos-dg`)。**丸の中にチャネルの棒 1 本とゲートの基板 2 枚**、
 * 基板の矢はチャネルへ向く (N チャネル)。circuitikz 1.0 にピンが 4 本の FET の記号が
 * 無いので宣言する。
 *
 * D と S は**中心線に乗る** (ほかの FET と同じ高さ。`--` でまっすぐ引ける)。ゲートは
 * 左に 2 本で、**G1 (信号) が S に近い下、G2 (バイアス・AGC) が上**。アンカーは
 * `pin 1` = G1、`pin 2` = G2 (3SK291 のピンの番号)、`drain`、`source`。`bpin K` は
 * ピンの名前を書く場所 (ピンの線の外側。G2 は線の上、G1 は線の下)。
 */
export const DGFET_SHAPE = 'dgfetn';

const DGFET = {
  /** D・S のピンの先の高さ (circuitikz の FET と同じ)。 */
  reach: 0.77,
  /** ゲートのピンの先の x と高さ。 */
  gateX: -1.2, gateY: 0.3,
  /** ゲートの基板とチャネルの棒の x。 */
  plateX: -0.54, channelX: -0.42,
  /** 丸の中心の x と半径。 */
  circleX: -0.3, radius: 0.58,
  /** ピンの名前をピンの線からどれだけ離すか。 */
  nameOff: 0.14,
  /**
   * 型番を掛ける点 (`north` / `south`) の x。**D・S の線より左**に寄せる — 線の上に
   * 掛けると型番をピンの線が貫く (実機で焼いて見つけた)。circuitikz の FET も同じ寄せ方。
   */
  valueX: -0.6,
} as const;

export function dualGateFetShapeTex(): string[] {
  const { reach, gateX, gateY, plateX, channelX, circleX, radius, nameOff, valueX } = DGFET;
  const lines = [
    // ゲート 2 本: ピンと、チャネルに沿った基板。
    segment(gateX, gateY, plateX, gateY), segment(plateX, 0.08, plateX, 0.4),
    segment(gateX, -gateY, plateX, -gateY), segment(plateX, -0.08, plateX, -0.4),
    // チャネルは端から端までの 1 本。
    segment(channelX, -0.44, channelX, 0.44),
    // ドレインは上へ、ソースは下へ。基板の線は真ん中からソースへ落とす。
    segment(channelX, gateY, 0, gateY), segment(0, gateY, 0, reach),
    segment(channelX, -gateY, 0, -gateY), segment(0, -gateY, 0, -reach),
    segment(channelX, 0, 0, 0), segment(0, 0, 0, -gateY),
  ];
  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${DGFET_SHAPE}}{`,
    '  \\anchor{center}{\\pgfpointorigin}',
    '  \\anchor{text}{\\pgfpointorigin}',
    `  \\anchor{north}{\\pgfpoint{${num(valueX)}cm}{${num(radius)}cm}}`,
    `  \\anchor{south}{\\pgfpoint{${num(valueX)}cm}{${num(-radius)}cm}}`,
    `  \\anchor{east}{\\pgfpoint{${num(circleX + radius)}cm}{0cm}}`,
    `  \\anchor{west}{\\pgfpoint{${num(gateX)}cm}{0cm}}`,
    `  \\anchor{pin 1}{\\pgfpoint{${num(gateX)}cm}{${num(-gateY)}cm}}`,
    `  \\anchor{pin 2}{\\pgfpoint{${num(gateX)}cm}{${num(gateY)}cm}}`,
    `  \\anchor{bpin 1}{\\pgfpoint{${num(gateX)}cm}{${num(-gateY - nameOff)}cm}}`,
    `  \\anchor{bpin 2}{\\pgfpoint{${num(gateX)}cm}{${num(gateY + nameOff)}cm}}`,
    `  \\anchor{drain}{\\pgfpoint{0cm}{${num(reach)}cm}}`,
    `  \\anchor{source}{\\pgfpoint{0cm}{${num(-reach)}cm}}`,
    '  \\backgroundpath{',
    `    \\pgfpathcircle{\\pgfpoint{${num(circleX)}cm}{0cm}}{${num(radius)}cm}`,
    ...lines,
    '  }',
    '  \\foregroundpath{',
    // 基板の矢。N チャネルなのでチャネルへ向く。
    `    ${triangle([[channelX, 0], [channelX + 0.17, 0.07], [channelX + 0.17, -0.07]])}`,
    '    \\pgfusepath{fill}',
    '  }',
    '}',
    '\\makeatother',
  ];
}
