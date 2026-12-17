import { LIMITS } from '../limits.ts';
import { DEFAULT_PITCH, cornerOf, formatAddress, texNameOfAddress, toPoint } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import { wireContacts } from '../model/circuit.ts';
import type { Circuit } from '../model/circuit.ts';
import {
  DEVICE, DIP_SWITCHES, IC3, isTurned, laidOf, lookupPartType, optionsFor, optionsOf, partTypeOf, pinLabelText, pinPlaces, pinSideOf, SEG7_TYPES, seg7DeviceBox, symbolFor, symbolOf, tunableOptions, turnSide,
} from '../parts.ts';
import type { PartType, PinSide, SourceInner, Turn } from '../parts.ts';
import { lookupBoardPart, lookupNamedChip } from 'fence-kit';
import { EMPTY_STYLE } from '../parser/style.ts';
import { STANDARD_TEX, VOLTAGE_STYLE } from '../standard.ts';
import type { Standard } from '../standard.ts';
import { cellOf as addressOf, nodeNameOf, texNameOfEndpoint } from '../types.ts';
import type {
  Endpoint, MultiTerminalPart, NoteOverlay, PartSpec, PortDirection, StyleSpec, TexTarget, TwoTerminalPart, OneTerminalPart,
  WireSpec,
} from '../types.ts';
import {
  MARK_COLOR_NAME, drawNote, drawStamp, drawTitle, listingOf, noteColorLines, noteNeeds, noteOverlays,
} from './drawNotes.ts';
import { NOTE_MARK_TEXT, noteFontTex, texColorOf } from '../notes.ts';
import { escapeTex, needsTextFont } from './escape.ts';
import { valueMarkTex } from './valueMarks.ts';
import { isMathLabel, mathInnerOf, mathLabelTex } from './mathLabel.ts';
import { num } from './num.ts';
import { besideStem, underAnchor } from './valueAnchor.ts';
import { evenShiftOf, headerStepOf } from '../pinGrid.ts';
import { readScaled } from '../values.ts';
import type { ScaledValue } from '../values.ts';
import {
  deviceBox, deviceShapeName, deviceShapeTex, dipSwitchShapeTex, dualGateFetShapeTex, optoShapeTex, regulatorShapeTex, relayShapeTex, tappedTransformerShapeTex,
  sipShapeTex, smaShapeTex, connectorShapeName, connectorShapeTex,
} from './shapes.ts';
import type { DeviceBox } from './shapes.ts';
import { icBox, icShapeTex, icStepOf } from './icShape.ts';
import type { IcBox } from './icShape.ts';
import { boxPinoutOf } from '../icLayouts.ts';
import { gateNumbersOf } from '../gateNumbers.ts';

/**
 * 生成した TeX と、その行が元の YAML の何行目から来たかの対応。
 * TeX が落ちたときに、TeX の行番号を書き手の行番号へ引き戻すのに使う。
 */
export type TexOutput = {
  readonly tex: string;
  /** TeX の行 (1 始まり) → YAML の行。定型と座標の行は載らない。 */
  readonly lineMap: ReadonlyMap<number, number>;
  /** 図は組めたが、そのときに伝えることがあれば (グリッドが広すぎるなど)。 */
  readonly messages: readonly string[];
  /**
   * 描き上がった SVG に差し込む注釈の字。**書いた順**に、TeX が置いた目印へ当てる
   * (render/noteText.ts)。書き出す `.tex` は字を TeX に組ませるので空。
   */
  readonly notes: readonly NoteOverlay[];
};

export type GenerateOptions = {
  readonly pitch?: number;
  readonly style?: StyleSpec;
  /** 省略時はフェンス (プレビューと CLI の SVG)。 */
  readonly target?: TexTarget;
  /**
   * フェンスの中身そのもの。`- source` の注釈が図に書き出す。
   * 書き写すのではなくここから作るので、フェンスを直すと書き出しも動く。
   */
  readonly source?: string;
};

/** 既定の線の太さ (pt)。実機コンパイルを確認した値。 */
const DEFAULT_WIRE_WIDTH = 0.8;

/** 既定の記号の流儀。実機で検証したのは american のほう。鍵への写しは standard.ts。 */
const DEFAULT_STANDARD: Standard = 'american';

/**
 * 電流の矢と、矢で描く電圧 (european / jis) の大きさ (記号の長さをこの数で割った長さ。
 * 小さいほど大きい)。circuitikz の既定 16 は 1.2 cm の記号で 0.75 mm しかなく、線が 0.8pt
 * あると矢の形が潰れて見えない (実機で指摘)。10・8・6 を焼いて比べ、試験の図の矢に近い
 * (字の高さの 6 割ほど) 6 にしたが、教科書の図で矢が字より目立ちすぎた (実機で指摘)。
 * 6・7・8 を焼き直して比べ、形が潰れず字とも釣り合う 8 にした。記号の中の矢 (光の矢・摺動子) は `latexslim` で
 * もとから 1.8 mm ほどあるので触らない。
 *
 * **部品の線 (`to[...]`) の中だけ**に効かせる。図全体 (`\ctikzset`) に掛けると、同じ
 * `currarrow` で描くトランジスタと FET の矢まで膨らむ (実測)。
 */
const CURRENT_ARROW_SCALE = 8;

/**
 * 電源の電圧の矢を丸から離す量 (circuitikz の `voltage/bump a`。既定 1.2)。電源の矢は
 * 丸の 60°〜120° の間に短く描かれ、大きくした矢じりが軸と字を隠した (実測)。2〜3 を
 * 焼いて比べ、丸から離れて字とも重ならない 2.5 にした。試験の図も電源から離した矢。
 */
const SOURCE_VOLTAGE_BUMP = 2.5;

/**
 * 電流の字の余白 (pt)。字は矢の北の端 (矢の大きさの半分の高さ) に付くが、描かれる三角は
 * それより背が高く、大きくした矢では字が三角に触れた (実測)。3・5・7 を焼いて比べ、触れずに
 * 離れすぎない 5 にした。
 */
const CURRENT_LABEL_SEP = 5;

/** 電源として電圧を描く記号 (circuitikz の `bipole/is voltage`)。電圧の矢の置き方が違う。 */
const SOURCE_SYMBOLS: ReadonlySet<string> = new Set(['esource', 'battery1', 'pvsource']);

/**
 * 2 端子の記号の長さ (cm)。丸い電源の中身を描くのにも要るので定数にしてある
 * (circuitikz の記号の大きさはこの長さに対する割合で決まる)。
 */
const BIPOLE_LENGTH = 1.2;

/**
 * グラウンドの記号の中の、横棒 3 本の間隔 (pt)。**記号の側で決め打ち**で、
 * 線の太さでは変わらない (circuitikz 1.0 / 1.6.6 とも実測)。
 */
const GROUND_BAR_SPACING = 1.991;

/**
 * 横棒の太さ = 線の太さ × これ (circuitikz の `monopoles/ground/thickness` の既定)。
 * 棒だけが線と一緒に太るので、線を太くすると隙間が先に無くなる。
 */
const GROUND_BAR_THICKNESS = 2;

/** 横棒の間に残したい白 (pt)。circuitikz の既定の線 (0.4pt) で残る隙間に合わせた。 */
const GROUND_BAR_GAP = 1.1;

/**
 * グラウンドの記号を広げる倍率。
 *
 * 3 本の横棒の間隔は記号の側で決まっているのに、棒の太さは線に付いてくる。
 * 既定の 0.8pt では隙間が棒の 1/4 しか残らず、**棒が 1 つの塊に見える**。
 * 棒どうしの白が残る大きさまで記号を広げる (細い線なら既定のまま = 1)。
 *
 * 太さのほう (`monopoles/ground/thickness`) を細くする手もあるが、
 * 線が太いほど棒が相対的に細くなり、記号だけ痩せて見える。
 * 大きさを変えるほうが、線の太さによらず同じ形で出る。
 */
const groundScale = (wireWidth: number): number => {
  const wanted = (GROUND_BAR_THICKNESS * wireWidth + GROUND_BAR_GAP) / GROUND_BAR_SPACING;
  return Math.max(1, Math.round(wanted * 100) / 100);
};

/**
 * 標準の TeX フォントに字形が無い字を組むフォント。
 * 書き出す `.tex` に、そういう字が実際に出てくるときだけ書く
 * (**この 1 行だけが相手の環境で落ちうる**ので、要らないなら書かない)。
 */
const UNICODE_FONT = 'Noto Sans CJK JP';

/** 書き出しを等幅で組むフォント。日本語も等幅で持っているものを選ぶ。 */
const MONO_FONT = 'Noto Sans Mono CJK JP';

const monoFontLines = (): string[] => [
  '% 書き出しの等幅フォント。手元に無ければこの 1 行を書き換えてください。',
  `\\newfontfamily\\circuitmono{${MONO_FONT}}`,
  '\\newcommand{\\circuitsource}[1]{{\\circuitmono #1}}',
];

const unicodeFontLines = (): string[] => [
  '\\usepackage{fontspec}',
  '% 日本語などのフォント。手元に無ければこの 1 行を書き換えてください。',
  `\\newfontfamily\\circuitunicode{${UNICODE_FONT}}`,
  '\\newcommand{\\circuittext}[1]{{\\circuitunicode #1}}',
  // ≒ は上のフォントに字形が無い (cp932 の字でただ 1 つ)。数式の記号で組む (escape.ts)。
  '\\usepackage{amssymb}',
  '\\newcommand{\\circuitnearly}{\\ensuremath{\\fallingdotseq}}',
];

/**
 * ソースの矢を足す MOSFET。**簡易記号の 2 つだけ** — `-e` / `-d` は
 * circuitikz が既定で基板の矢を描いていて、`mos style/arrows` も効かない (実測)。
 */
const MOS_ARROW_TYPES: ReadonlySet<string> = new Set(['nmos', 'pmos']);

/**
 * 添字の大きさ (pt)。本体は 10pt。TeX の既定は 7pt (本体の 70%) で、画面で見る図では
 * `V_s` の s が潰れて読みにくい。8pt (80%) はブラウザの `<sub>` (83%) とほぼ同じで、
 * 画面で見慣れた比になる。添字の添字も同じ比で 1 段上げる (5pt → 6pt)。
 * 字は TeX が持っている cmmi8・cmr8 なので、拡大ではなくその大きさ用の字形で組まれる。
 */
const SUBSCRIPT_PT = 8;
const SUBSUBSCRIPT_PT = 6;
const SUBSCRIPT_SIZE_TEX = `\\DeclareMathSizes{10}{10}{${SUBSCRIPT_PT}}{${SUBSUBSCRIPT_PT}}`;

/**
 * 実機コンパイルを確認した定型。
 * circuitikz 1.0 (フェンス側 WASM) で通る書き方だけを使う。
 * 書き出す `.tex` はそこにパッケージを足すだけで、図の中身は同じ。
 */
const headerOf = (
  style: StyleSpec,
  target: TexTarget,
  needsUnicode: boolean,
  needsMono: boolean,
  needsArrows: boolean,
  colors: readonly string[],
  groundWidening: number,
  hasVoltage: boolean,
  hasCurrent: boolean,
  hasMos: boolean,
  shapes: readonly string[],
  needsMarkings: boolean,
): string[] => [
  '\\usepackage{circuitikz}',
  SUBSCRIPT_SIZE_TEX,
  // オペアンプの ± をアンカーからずらして置くのに要る。
  '\\usetikzlibrary{calc}',
  // 端子の向きの矢 (線の途中に矢を描く)。**向きを書いた端子があるときだけ**。
  ...(needsMarkings ? ['\\usetikzlibrary{decorations.markings}'] : []),
  // 指し棒の先端の形。**要るときだけ**書く (図に入る書き方を増やさない。約束 6)。
  ...(needsArrows ? ['\\usetikzlibrary{arrows.meta}'] : []),
  // フェンスの TeX には siunitx が無い (実測)。書き出すほうでだけ使う。
  ...(target === 'latex' ? ['\\usepackage{siunitx}'] : []),
  ...(target === 'latex' && needsUnicode ? unicodeFontLines() : []),
  ...(target === 'latex' && needsMono ? monoFontLines() : []),
  ...colors,
  // 自分で宣言する記号 (ピンヘッダ)。**図に出てくる本数のぶんだけ**書く。
  ...shapes,
  '\\begin{document}',
  `\\begin{circuitikz}[${STANDARD_TEX[style.standard ?? DEFAULT_STANDARD]}, line width=${num(style.wireWidth ?? DEFAULT_WIRE_WIDTH)}pt]`,
  `\\ctikzset{bipoles/length=${num(BIPOLE_LENGTH)}cm}`,
  // グラウンドがあって、線が太くて棒が潰れるときだけ書く
  // (図に入る書き方を無条件には増やさない。約束 6)。
  ...(groundWidening > 1 ? [`\\ctikzset{grounds/scale=${num(groundWidening)}}`] : []),
  // 電圧の + と − を素子側へ寄せ、字のほうは記号から少し離す。既定のままだと
  // 符号が 2 マス先の端に付き (どの素子の電圧か読めない)、字は記号にくっつく。
  // **電圧があるときだけ**書く (約束 6)。どちらの値も実機で見て決めた
  // (1.0 と手元の LaTeX で同じ形になることも確認)。
  ...(hasVoltage
    ? ['\\ctikzset{voltage/distance from node=.7}', '\\ctikzset{voltage/american label distance=1.4}']
    : []),
  // 電流の字を大きくした矢から離す (CURRENT_LABEL_SEP)。**電流を描く図にだけ**書く (約束 6)。
  ...(hasCurrent ? [`\\ctikzset{bipole current style/.style={inner sep=${CURRENT_LABEL_SEP}pt}}`] : []),
  // MOSFET の簡易記号にソースの矢を付ける。既定では `nmos` と `pmos` の違いが
  // ゲートの丸 1 つしか無く、印刷すると n 形か p 形か読み取れない
  // (実機で「FET に必ず矢印を入れて n・p の区別が付くように」)。
  // 矢は**電流の向き**なので n 形が外を向く (升目の記号もこれに合わせてある)。
  // **簡易記号を置いた図にだけ書く** (約束 6)。接合形と `-e` / `-d` は
  // 既定で矢が付いていて、この指定も効かない (実測)。
  ...(hasMos ? ['\\ctikzset{tripoles/mos style/arrows}'] : []),
];

/**
 * 図に出てくるピンヘッダの記号の宣言。**同じ本数は 1 回だけ**。
 * 使わない本数を書かないのは、図に入る書き方を増やさないため (約束 6)。
 */
function sipShapesFor(circuit: Circuit, pitch: number): string[] {
  const sizes = new Set<number>();
  for (const part of circuit.parts) {
    const found = /^sip(\d+)$/.exec(part.type);
    if (found !== null) sizes.add(Number(found[1]));
  }
  // ピンの刻みは pitch から (52 の docs/128)。1 つの図の pitch は 1 つなので、形の名前は変えない。
  const step = headerStepOf(pitch);
  const declared = [...sizes].sort((a, b) => a - b).flatMap((pins) => sipShapeTex(pins, step));
  // 三端子レギュレータも自分で宣言した形。**使うときだけ**書く。
  // 3 ピンの IC (`ic3`) も同じ箱。
  const withReg = circuit.parts.some((part) => part.type === 'regulator' || part.type === IC3 || part.type === 'ceramic-filter')
    ? [...declared, ...regulatorShapeTex()]
    : declared;
  const withSma = circuit.parts.some((part) => part.type === 'sma')
    ? [...withReg, ...smaShapeTex()]
    : withReg;
  // リレーとフォトカプラも自分で宣言した形 (circuitikz 1.0 に無い。52 の docs/66)。
  const uses = (type: string): boolean => circuit.parts.some((part) => part.type === type);
  const named = [
    ...(uses('relay') ? relayShapeTex() : []),
    ...(uses('photocoupler') || uses('photocoupler6') ? optoShapeTex() : []),
    ...(uses('nmos-dg') ? dualGateFetShapeTex() : []),
    ...(uses('transformer-ct') ? tappedTransformerShapeTex(false) : []),
    ...(uses('transformer-ct2') ? tappedTransformerShapeTex(true) : []),
    // DIP スイッチは連の数ごとの箱。使う数だけ宣言する。
    ...DIP_SWITCHES.filter(uses).flatMap((type) => dipSwitchShapeTex((lookupNamedChip(type, null)?.positions ?? 0) / 2)),
  ];
  // 機器も自分で宣言した形。**使う寸法 (本数・幅) だけ、1 回ずつ** (ピンヘッダと同じ)。
  const boxes = new Map<string, DeviceBox>();
  for (const part of circuit.parts) {
    if (part.kind !== 'multi-terminal' || part.type !== DEVICE || part.pinNames === undefined) continue;
    const box = deviceBox(part.pinNames, part.value);
    boxes.set(deviceShapeName(box), box);
  }
  // 7 セグ (1 桁・4 桁) は機器と同じ箱。幅は刷る型番から (同じ寸法の箱があれば 1 回で済む)。
  for (const part of circuit.parts) {
    if (!SEG7_TYPES.includes(part.type) || part.kind !== 'multi-terminal') continue;
    const box = seg7DeviceBox(part.type, part.value);
    boxes.set(deviceShapeName(box), box);
  }
  // 働きで並べた IC も自分で宣言した形。**使う型番だけ、1 回ずつ**。
  const ics = new Map<string, IcBox>();
  for (const part of circuit.parts) {
    const pinout = part.kind === 'multi-terminal' ? boxPinoutOf(part.type, part.value) : null;
    if (pinout === null) continue;
    const box = icBox(pinout, icStepOf(pitch));
    ics.set(box.name, box);
  }
  const icShapes = [...ics.keys()].sort().flatMap((name) => icShapeTex(ics.get(name) as IcBox));
  const devices = [...boxes.keys()].sort().flatMap((name) => deviceShapeTex(boxes.get(name) as DeviceBox, step));
  // USB も自分で宣言した形。**使う種類だけ、1 回ずつ**。
  const usb = [...new Set(circuit.parts.map((part) => part.type))]
    .filter((type) => connectorShapeName(type) !== null)
    .sort();
  return [...withSma, ...named, ...devices, ...icShapes, ...usb.flatMap((type) => connectorShapeTex(type))];
}

const FOOTER = ['\\end{circuitikz}', '\\end{document}'];

/**
 * 生成した TeX を、LaTeX にそのまま渡せる 1 本の原稿にする。
 * フェンス側 (node-tikzjax) は文書クラスを自分の側で用意しているので、
 * 生成する本体には `\documentclass` を書かない。書き出すときだけ足す。
 *
 * 書き出す `.tex` は紙に貼る前提なので余白を少し取る。フェンスのほうは
 * 描いた SVG をそのまま並べるので、余白を足すと図がずれる。
 */
export const standaloneTex = (tex: string, target: TexTarget): string =>
  `\\documentclass${target === 'latex' ? '[border=2mm]' : ''}{standalone}\n${tex}`;

/**
 * 図に出る字を組む。**書き方は 2 通りで、置き場所は 3 つ** (ID の代わりの
 * `l=`、電流の `i=`、電圧の `v=`)。どこでも同じ読み方をする。
 *
 * - `$…$` で囲めば数式の部分集合。教科書と同じ綴りをそのまま書ける
 *   (`$\dot{E}$`)。**生の TeX は渡さず読み直して組み直す** (mathLabel.ts)
 * - 囲まなければ回路図の慣習どおり、先頭 1 文字が本体・残りが添字
 *   (`R1` → R の添字 1、`Rload` → R の添字 load)
 *
 * 読めない `$…$` はここまで来ない (model/circuit.ts が落として ID に戻す)。
 * それでも来たときのために**必ず `fallback` (部品 ID) に落とす** — ID は
 * 英数字と `_` `-` に限ってあるので、書き手の書いた TeX が図へ漏れる道が無い。
 * 落とし先をここに置いておけば、この関門は 1 つのファイルの中で閉じる。
 */
function labelOf(written: string, fallback: string, target: TexTarget): string {
  if (isMathLabel(written)) {
    const read = mathLabelTex(mathInnerOf(written));
    return read.ok ? `$${read.tex}$` : labelOf(fallback, fallback, target);
  }

  // 標準の TeX フォントに字形が無い字は、フェンスでは目印 (値と同じ。valueMarks.ts)、
  // 書き出す `.tex` では積んだフォントの側で組む。数式で組むと例外ではなくプロセスごと落ちる。
  if (needsTextFont(written)) return target === 'fence' ? valueMarkTex(written) : `\\circuittext{${escapeTex(written)}}`;

  const [first = '', ...rest] = [...written];
  const subscript = rest.join('');
  return subscript.length === 0
    ? `$${escapeTex(first)}$`
    : `$${escapeTex(first)}_{${escapeTex(subscript)}}$`;
}


/** SI 接頭辞の siunitx での綴り。書き出す `.tex` でだけ使う。 */
const SI_PREFIXES: Readonly<Record<string, string>> = {
  k: '\\kilo', M: '\\mega', G: '\\giga', m: '\\milli', u: '\\micro', n: '\\nano', p: '\\pico',
};

/**
 * フェンスの TeX での SI 接頭辞。u だけは \\mu (数式のフォント cmmi10 の µ。斜体で出る)。
 * 字のまま \\mathrm{u} で出すと `1.5 uF` と読める図になる。立体の µ は textcomp の
 * フォントが要り、フェンスの TeX にあるかは確かめていない。
 */
const texPrefix = (prefix: string): string => {
  if (prefix === '') return '';
  return prefix === 'u' ? '\\mu' : `\\mathrm{${prefix}}`;
};

/**
 * 数式の中で、数式のフォントの別の番号に組まれてしまう記号を、文字の組 (`\mbox{…}`) に入れる。
 *
 * - `-` は数式では引き算の − (cmsy の 0 番) になって前後が空く (`HC − SR04`)。
 *   型番の `-` はハイフン
 * - `.` と `/` は数式では cmmi (斜体) の 0x3A 番・0x3D 番で組まれる。描き上がった SVG には
 *   番号がそのまま `:` `=` の字で入るので、TeX のフォントを読まない描き手 (librsvg で焼いた
 *   PNG、フォントを埋めない SVG、字の検索) では `3.3` が `3:3`、`6V/12V` が `6V=12V` に見えた
 *
 * 文字の組に入れると cmr の字になり、番号が ASCII と同じになる。`+` `(` `)` `\%` は数式でも
 * cmr の ASCII と同じ番号に組まれるので触らない (図の見た目を動かさない)。
 */
const asTextGlyphs = (tex: string): string => tex.replace(/[-./]/g, (char) => `\\mbox{${char}}`);

/** 部品の種類から来る単位。書き出す `.tex` は siunitx に組ませる。 */
type Unit = { readonly tex: string | null; readonly si: string | null };

const NO_UNIT: Unit = { tex: null, si: null };

/**
 * 種類から来る単位と、値の数の読み。**数 + SI 接頭辞 (+ 単位) に当てはまるときだけ**
 * 種類から単位を補う (`47pF` も `47p` と同じに読む。values.ts)。
 */
const unitOf = (typeName: string, value: string): Unit & { readonly scaled: ScaledValue | null } => {
  const type = lookupPartType(typeName);
  if (type === null) return { ...NO_UNIT, scaled: null };
  return { tex: type.unitTex, si: type.unitSi, scaled: type.unitTex === null ? null : readScaled(typeName, value) };
};

/**
 * 値に単位を補う。`10k` (抵抗) → 10 kΩ。
 * 当てはまらない書き方 (型番の `1N4148`、定格の `3A` など) は書かれたとおりに出す
 * (単位を勝手に足すと嘘になる)。数式モードに置くので、
 * そのままだと `1N4148` の N が変数扱いで斜体になる。立体で組む。
 */
function annotationOf(
  value: string,
  unit: Unit & { readonly scaled?: ScaledValue | null },
  target: TexTarget,
): string {
  // 標準の TeX フォントに字形が無い字。フェンスは字を TeX に渡さず、幅ぶんの目印を置いて
  // 描き上がった SVG に字を差し込む (valueMarks.ts)。書き出す `.tex` は積んだフォントの側で組む。
  // 数式で組んでしまうと、フォントが無いときに例外ではなくプロセスごと落ちる (実測)。
  if (needsTextFont(value)) return target === 'fence' ? valueMarkTex(value) : `\\circuittext{${escapeTex(value)}}`;

  const matched = unit.tex === null ? null : unit.scaled ?? null;
  // 数式の中では空白が捨てられる (`Analog Discovery` が詰まった)。空白は `\ ` にする。
  if (!matched) {
    return `$\\mathrm{${asTextGlyphs(escapeTex(value).replaceAll(' ', '\\ '))}}$`;
  }

  const { digits, prefix } = matched;
  // siunitx なら u が µ で出る。フェンスには siunitx が無いので、接頭辞は自前で組む。
  if (target === 'latex' && unit.si !== null) {
    return `\\qty{${digits}}{${SI_PREFIXES[prefix] ?? ''}${unit.si}}`;
  }

  const scale = texPrefix(prefix);
  return `$${asTextGlyphs(digits)}\\,${scale}${unit.tex ?? ''}$`;
}

/** 図に出てくる交点それぞれに、そこへ集まっている端の数。使われた順に並ぶ。 */
function cellsOf(circuit: Circuit): Map<string, { readonly address: Address; ends: number }> {
  const seen = new Map<string, { readonly address: Address; ends: number }>();
  const add = (address: Address): void => {
    const name = formatAddress(address);
    const found = seen.get(name);
    if (found) found.ends += 1;
    else seen.set(name, { address, ends: 1 });
  };

  for (const part of circuit.parts) {
    if (part.kind === 'two-terminal') {
      add(part.from);
      add(part.to);
    } else {
      add(part.at);
    }
  }

  // 同じ 2 点を結ぶ配線が 2 本書かれていても、集まっている端は 1 つと数える。
  // 二重に数えると、ただの曲がりに黒丸が出てしまう。
  const counted = new Set<string>();
  for (const wire of circuit.wires) {
    const from = addressOf(wire.from);
    const to = addressOf(wire.to);

    // 並べ替えない。`a3 -| c5` と `c5 -| a3` は曲がる場所が違う別の線なので、
    // 同じ鍵にすると片方が数えられずに黒丸が消える。
    const ends = `${texNameOfEndpoint(wire.from)}${wire.operator}${texNameOfEndpoint(wire.to)}`;
    if (counted.has(ends)) continue;
    counted.add(ends);

    // ピン (`U1.out`) は格子の上に無いので、交点としては数えない。
    if (from !== null) add(from);
    if (to !== null) add(to);

    // 曲がり角は線が入って出ていくので端 2 つぶん。ここに部品の端が乗ると
    // 合わせて 3 つになり、分岐として黒丸が付く (曲がるだけなら 2 つのまま)。
    const corner = from === null || to === null ? null : cornerOf(from, to, wire.operator);
    if (corner !== null) {
      add(corner);
      add(corner);
    }
  }

  // 端が配線の途中に乗っているところ (T 字)。線が通り抜けているぶんの
  // 端 2 つを足すと、乗っている端と合わせて 3 つになり、分岐として黒丸が付く。
  for (const contact of wireContacts(circuit)) {
    add(contact.cell);
    add(contact.cell);
  }

  return seen;
}

/**
 * 分岐に打つ黒丸。端が 3 つ以上集まったところだけ。
 * 2 つは通過か曲がりなので打たない (打つと線がただ太って見える)。
 * circuitikz は線が交わっただけでは黒丸を出さないので、こちらで置く。
 */
const JUNCTION_ENDS = 3;

/**
 * `plain amp` に書き足す ± の大きさ (TikZ の単位) と、アンカーからのずらし。
 * 実物の回路図 (三角形の高さに対して控えめ、左辺から離して内側に置く) に
 * 寄せた値。縮めても読める下限でもある。
 */
const SIGN_BAR = 0.28;
const SIGN_DX = 0.44;

/**
 * ± を置く高さ。ピンのアンカーから、**もう一方のピンのほうへ**この割合だけ寄せる。
 * 外へ寄せると三角形の縁とピンの線に挟まれて、どちらのピンの印か読めなくなる。
 * 割合で書くのは、向き (`+up`) でピンが入れ替わっても付いていくため。
 */
const SIGN_SHIFT = 0.22;

/**
 * オペアンプの ± を線で描く。
 *
 * 字では書かない。フェンス側のフォントでは `$-$` が別の字形 (ドット付きの i)
 * になり、テキストの `{-}` は + に対して細くて短く、釣り合わない (どちらも実測)。
 * 線なら太さも長さも + と揃い、線の太さの指定にも一緒に従う。
 */
function amplifierSigns(name: string, turn: Turn): string[] {
  const bar = num(SIGN_BAR);
  const dx = num(SIGN_DX);
  const shift = num(SIGN_SHIFT);
  // ピンからピンへ引いた線の上で、ピンの側に寄せた点 (calc の !割合! で取る)。
  const plus = `($(${name}.+)!${shift}!(${name}.-)$)`;
  const minus = `($(${name}.-)!${shift}!(${name}.+)$)`;

  // **向きが付いていない図は 1 バイトも変えない** (向きを書いた図だけが変わる)。
  // 立っているときの横ずらしは実物の回路図に寄せて詰めた値なので、そのまま。
  if (!isTurned(turn)) {
    return [
      // + は横棒と縦棒。縦棒は横棒の真ん中から上下へ伸ばす。
      `\\draw ($${plus}+(${dx},0)$) -- ++(${bar},0);`,
      `\\draw ($${plus}+(${num(SIGN_DX + SIGN_BAR / 2)},${num(-SIGN_BAR / 2)})$) -- ++(0,${bar});`,
      // - は横棒だけ。+ と同じ長さ・同じ太さになる。
      `\\draw ($${minus}+(${dx},0)$) -- ++(${bar},0);`,
    ];
  }

  // 回した記号では、**ピンからピンへ引いた線に直角な向き**へ同じ距離だけ入る。
  // calc の `!長さ!角度:` は向きごと回るので、記号が何度回っても体の中へ入る。
  //
  // **中心へ寄せる形は採れなかった** — + と − が同じ点へ近づいて重なる
  // (実測。0.75 まで寄せると 1 つの記号に見える)。直角ならピンの間の高さが保たれる。
  // 反転は左右の勝手が入れ替わるので、回す向きも入れ替える。
  const hand = turn.mirror ? 1 : -1;
  const into = (from: string, toward: string, quarter: number): string =>
    `($${from}!${num(SIGN_DX)}cm!${quarter * hand}:(${name}.${toward})$)`;
  const plusIn = into(plus, '-', 90);
  const minusIn = into(minus, '+', -90);

  // **回した図では点を中心に描く。** 立ちの図は点から右へ伸ばしているが、
  // それだと反転した記号で横棒が縁をまたいで外へ出る (実測)。中心に描けば
  // どちらへ入っても記号の内側に収まる。字は立てたまま (別の draw なので回らない)。
  const half = num(SIGN_BAR / 2);
  const centred = (at: string, dx: string, dy: string): string => `($${at}+(${dx},${dy})$)`;

  return [
    `\\draw ${centred(plusIn, `-${half}`, '0')} -- ++(${bar},0);`,
    `\\draw ${centred(plusIn, '0', `-${half}`)} -- ++(0,${bar});`,
    `\\draw ${centred(minusIn, `-${half}`, '0')} -- ++(${bar},0);`,
  ];
}

/** 丸い電源の記号の直径 (記号の長さに対する割合)。circuitikz の esource と同じ。 */
const SOURCE_CIRCLE = 0.6;

/**
 * 丸い電源の中身の大きさ (TikZ の単位)。波はここを半周期ぶんの幅として描く。
 * circuitikz が丸の中に描いているのと同じ値 (半径の半分) にしてあるので、
 * 記号を置き換えても大きさは変わらず、向きだけが変わる。
 */
const SOURCE_UNIT = SOURCE_CIRCLE * BIPOLE_LENGTH / 4;

/** 丸い電源の記号の半径 (TikZ の単位)。中に描くものはここを基準に決める。 */
const SOURCE_RADIUS = SOURCE_CIRCLE * BIPOLE_LENGTH / 2;

/**
 * 直流電源の + と - が、丸の真ん中から届いてよいところ。**半径の割合で決める** —
 * 長さを決め打ちにすると、記号の長さ (`bipoles/length`) を変えたときに
 * 輪郭からはみ出す。
 *
 * 実機で「+ と - が丸の輪郭と左右の導線に重なっている」と指摘された。
 * 以前は外端が半径の 75% (0.27/0.36) まで届いており、線の太さ
 * (輪郭は 1.6pt = 倍幅) を引くと隙間が 0.5mm ほどしか残らないので、
 * 導線がそのまま丸の中へ続いているように見えていた。
 */
const SOURCE_SIGN_REACH = SOURCE_RADIUS * 0.6;

/**
 * 横棒の長さと、丸の真ん中から記号の中心までのずらし (TikZ の単位)。
 * **外端が `SOURCE_SIGN_REACH` にちょうど収まる**ように 2 つで割り振る。
 * + と - の間も、輪郭との隙間と同じくらい空く。
 */
const SOURCE_SIGN_BAR = SOURCE_SIGN_REACH * 0.75;
const SOURCE_SIGN_GAP = SOURCE_SIGN_REACH - SOURCE_SIGN_BAR / 2;

type Point = { readonly x: number; readonly y: number };

/** 直流電源の + と -。オペアンプの ± と同じで、字ではなく線で描く。 */
function directCurrentSigns(mid: Point, ux: number, uy: number): string[] {
  const gap = SOURCE_SIGN_GAP;
  const half = SOURCE_SIGN_BAR / 2;
  const bar = num(SOURCE_SIGN_BAR);
  // 先に書いた番地が + 側 (ecap や battery と同じ約束)。
  const plus = { x: mid.x - ux * gap, y: mid.y - uy * gap };
  const minus = { x: mid.x + ux * gap, y: mid.y + uy * gap };

  return [
    `\\draw (${num(plus.x - half)},${num(plus.y)}) -- ++(${bar},0);`,
    `\\draw (${num(plus.x)},${num(plus.y - half)}) -- ++(0,${bar});`,
    // - は横棒だけ。+ と同じ長さ・同じ太さになる。
    `\\draw (${num(minus.x - half)},${num(minus.y)}) -- ++(${bar},0);`,
  ];
}

/**
 * 丸い電源の中身を描く。circuitikz の記号は中身を 90 度回して描くので
 * (parts.ts の「電源」の頭)、丸だけの `esource` に自分で描き足す。
 *
 * 波形は**図の座標系にまっすぐ**描く。縦にも斜めにも置ける記法なので、
 * 記号と一緒に波を回すと読めなくなる (circuitikz が計器にしているのと同じ
 * 扱い。straight instruments)。+ と - だけは配線の向きに沿って並べる。
 */
function sourceInner(inner: SourceInner, from: Point, to: Point): string[] {
  const span = Math.hypot(to.x - from.x, to.y - from.y);
  // 番地が同じなら記号そのものが出ない。中身も描かない。
  if (span === 0) return [];

  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  // 波はどれも丸の左端から右端まで、1 周期ぶん。
  const start = `\\draw (${num(mid.x - SOURCE_UNIT)},${num(mid.y)})`;
  const one = num(SOURCE_UNIT);
  const up = num(SOURCE_UNIT / 2);
  const down = num(-SOURCE_UNIT / 2);

  switch (inner) {
    case 'dc':
      return directCurrentSigns(mid, (to.x - from.x) / span, (to.y - from.y) / span);
    case 'sine':
      return [`${start} sin ++(${up},${up}) cos ++(${up},${down}) sin ++(${up},${down}) cos ++(${up},${up});`];
    case 'square':
      return [
        `${start} -- ++(0,${one}) -- ++(${one},0) -- ++(0,${num(-2 * SOURCE_UNIT)})`
        + ` -- ++(${one},0) -- ++(0,${one});`,
      ];
    case 'triangle':
      return [
        `${start} -- ++(${up},${num(0.75 * SOURCE_UNIT)}) -- ++(${one},${num(-1.5 * SOURCE_UNIT)})`
        + ` -- ++(${up},${num(0.75 * SOURCE_UNIT)});`,
      ];
  }
}

/**
 * グリッドの点の濃さ。行と列の番号は同じ色をそのまま (濃く) 使うので、
 * 点だけをこのぶん薄める。図の主役は回路で、点は位置の目安でしかない。
 */
const GRID_DOT_OPACITY = 0.35;

/** 書かれた向き → circuitikz のオプション。綴りを知っているのはここだけ。 */
const ORIENTATION_TEX: Readonly<Record<string, string>> = {
  '+up': 'noinv input up',
  '+down': 'noinv input down',
};

/**
 * 向きを circuitikz のオプションにする。**`rotate` を先に書く** —
 * TikZ は後に書いたオプションを先に効かせるので、この並びで
 * 「反転してから回す」になる (実機で確かめた。逆順だと姿が変わる)。
 *
 * 回転は書き手には**時計回り**で見せているので、TikZ へは符号を返して渡す。
 */
function turnOptions(turn: Turn): string[] {
  return [
    ...(turn.rotate === 0 ? [] : [`rotate=-${turn.rotate}`]),
    ...(turn.mirror ? ['xscale=-1'] : []),
  ];
}

/**
 * 反対の辺。2 つに使う:
 *
 * - **値を記号の上に出す**とき、下にピンがある部品 (レギュレータの GND) の
 *   逃がし先を決める
 * - 字を**外へ**向けるとき、掛けた辺の反対側に寄せる (`at (U.south)` に
 *   `anchor=north` で字が下に出る)。**回すと辺が変わる**ので、
 *   `north` の決め打ちだと回した部品で字が記号に重なる
 */
const OPPOSITE: Readonly<Record<string, string>> = {
  south: 'north', north: 'south', east: 'west', west: 'east',
};

/** 辺の名前を、TikZ のアンカー名に直す。 */
const ANCHOR_OF: Readonly<Record<string, string>> = {
  left: 'west', right: 'east', top: 'north', bottom: 'south',
};

/**
 * 値を**塞がっているピンの反対側**へ出すときの、点と寄せ。
 *
 * **点は記号の中の向きで、寄せは画面の向きで数える。** アンカーは節点ごと
 * 回るので、記号の中で「ピンの反対側」を指しておけば、回しても空いている側に
 * 付いてくる。字のほうは回らないので、**回した先でピンがどちら側にあるか**を
 * 見て、その反対へ押し出す (実機で 3 つの向きを焼いて確かめた)。
 */
function awayFrom(type: PartType, anchor: string, turn: Turn): {
  readonly place: string; readonly outward: string;
} | null {
  const inShape = pinSideOf(type, anchor);
  const onScreen = pinSideOf(type, anchor, turn);
  if (inShape === null || onScreen === null) return null;

  const place = OPPOSITE[ANCHOR_OF[inShape] ?? 'south'] ?? 'north';
  return { place, outward: ANCHOR_OF[onScreen] ?? 'north' };
}

/**
 * 部品を置ける位置を見せるグリッド。ブレッドボードと同じで、
 * 行は左に英字、列は上に数字を書く。
 *
 * 回路より薄く見えるよう gray で描く (描き上がった SVG で色を差し替えるときの
 * 目印でもある。render/theme.ts が gray をグリッドの色に塗り替える)。
 *
 * **点と字は同じ色を濃さで分ける**。点は位置を示すだけなので薄く、
 * 行と列の番号は読むものなので濃く出す。色を 2 つ持たずに不透明度で分けると、
 * `grid-color` の 1 つの指定でどちらも決まる。
 */
function drawGrid(
  cells: ReadonlyMap<string, { readonly address: Address }>,
  style: StyleSpec,
  pitch: number,
  messages: string[],
): string[] {
  const used = [...cells.values()].map((cell) => cell.address);
  const corner = style.gridTo;

  // 使っている番地を覆う範囲。grid-to が書いてあれば、そこまで広げる
  // (部品を動かす先が見えるように)。
  // 点は交点の上にだけ打つ (間の番地に点を打つと、格子と番地の対応が崩れる)。
  // 間に置いた部品まで覆えるように、はみ出したぶんは次の交点まで切り上げる。
  const lastRow = Math.ceil(Math.max(0, ...used.map((cell) => cell.row), corner?.row ?? 0));
  const lastCol = Math.ceil(Math.max(0, ...used.map((cell) => cell.col), corner?.col ?? 0));

  const wanted = (lastRow + 1) * (lastCol + 1);
  if (wanted > LIMITS.gridCells) {
    // 描けないぶんを黙って間引くと、点の間隔が番地と合わなくなって嘘になる。
    // グリッドだけ諦めて、回路はそのまま描く。
    messages.push(
      `グリッドが広すぎます (${wanted} 点。${LIMITS.gridCells} 点まで)。grid-to を狭めてください`,
    );
    return [];
  }

  const xs: number[] = [];
  for (let col = 0; col <= lastCol; col += 1) xs.push(col * pitch);
  const ys: number[] = [];
  for (let row = 0; row <= lastRow; row += 1) ys.push(-row * pitch);

  const dotSize = num(Math.max(0.4, pitch * 0.55));
  const margin = num(pitch * 0.42);

  // 行と列の番号は読んで数えるものなので、大きさと色を選べる。
  // **行も数** (番地 `x,y` の y と同じ 1 始まりの数。前は行を英字で書いていた。52 の docs/126)。
  // 書かなければ既定 (点と同じ色・点より 1 段小さい字) のまま。
  const labelColor = style.gridLabelColor === null ? 'gray' : texColorOf(style.gridLabelColor);
  const labelFont = style.gridLabelSize === null ? '\\scriptsize' : noteFontTex(style.gridLabelSize, false);
  const labelStyle = `${labelColor}, font=${labelFont}`;

  const columnLabels = xs.map(
    (x, col) => `\\node[${labelStyle}] at (${num(x)},${margin}) {${col + 1}};`,
  );
  const rowLabels = ys.map(
    (y, row) =>
      `\\node[${labelStyle}, anchor=east] at (-${margin},${num(y)}) {${row + 1}};`,
  );

  return [
    `\\foreach \\x in {${xs.map(num).join(',')}} {\\foreach \\y in {${ys.map(num).join(',')}} {\\fill[gray, opacity=${num(GRID_DOT_OPACITY)}] (\\x,\\y) circle (${dotSize}pt);}}`,
    ...columnLabels,
    ...rowLabels,
  ];
}

function drawTwoTerminal(part: TwoTerminalPart, target: TexTarget, pitch: number, standard: Standard): string[] {
  // ラベルは `l_` (下・左)、値は `a^` (上・右) と向かい合わせに置く。
  // どちらも既定の側に置くと、LED のように上へ張り出す記号とラベルが重なる
  // (回路図の定石。実機で重なりを確認して決めた)。
  const type = partTypeOf(part);
  // 種類そのものに要るオプション (抵抗計の Ω など) は記号のすぐ後ろ。
  const from = toPoint(part.from, pitch);
  const to = toPoint(part.to, pitch);
  const options = [
    symbolFor(part.type, target),
    ...optionsFor(part.type, target),
    ...tunableOptions(part.type, target, laidOf(to.x - from.x, to.y - from.y), standard),
  ];
  // ピンを指せる種類だけ、記号そのものに名前を付ける (`P1.w` の行き先になる)。
  // 指せない種類にまで付けると、要らない名前で TeX が太る。
  if (type?.pins !== undefined) options.push(`n=${nodeNameOf(part.id)}`);
  // 記号だけでは見分けが付かない種類は、ID の下にもう 1 行書く (`l2_` は
  // 2 行を組んで下に置く circuitikz の書き方。`and` が行の区切り)。
  // ラベルを書いてあれば図ではそちらを出す。配線から指す名前もネット名も ID のまま。
  // 記号を描かない種類 (素の線) は、名前を出す先が無いので書かない。
  if (type?.nameless !== true) {
    const label = labelOf(part.label ?? part.id, part.id, target);
    options.push(type?.mark === undefined ? `l_=${label}` : `l2_=${label} and ${type.mark}`);
  }
  // 光の矢のある記号は、値を `a^` に任せず矢の先より外に置く (`lightValueNode`)。
  const lightValue = part.value !== null && type?.lightArrows === true
    ? lightValueNode(from, to, annotationOf(part.value, unitOf(part.type, part.value), target))
    : null;
  if (part.value !== null && lightValue === null) {
    options.push(`a^=${annotationOf(part.value, unitOf(part.type, part.value), target)}`);
  }
  // 電流の矢は from → to、電圧の + は from の側。**どちらも極性と同じ規則**
  // (先に書いた番地が + 側) なので、書き手が覚えることは増えない。
  // 綴りは 1.0 (フェンス) と 2023 (手元の LaTeX) の両方で同じ図になると実測済み。
  // `<` を書いたときだけ矢を返す。circuitikz の綴りもそのまま `i<` / `v^<`。
  if (part.current !== null) {
    options.push(`i${part.currentReversed ? '<' : '>'}^=${labelOf(part.current, part.id, target)}`);
  }
  // 値・電流と同じ側に出るので、並べて書けないことはパーサが弾いている。
  // jis の矢は + 側を指すが、circuitikz の矢は `>` で後の番地 (−) を指す。jis では印を返す。
  const voltageStyle = VOLTAGE_STYLE[standard];
  if (part.voltage !== null) {
    const reversed = part.voltageReversed !== (voltageStyle === 'arrow-to-plus');
    options.push(`v^${reversed ? '<' : '>'}=${labelOf(part.voltage, part.id, target)}`);
  }
  const hasVoltageArrow = part.voltage !== null && voltageStyle !== 'signs';
  // 矢を大きくする (CURRENT_ARROW_SCALE)。矢を描く部品の線にだけ書く (約束 6)。
  if (part.current !== null || hasVoltageArrow) {
    options.push(`current arrow scale=${CURRENT_ARROW_SCALE}`);
  }
  if (hasVoltageArrow && SOURCE_SYMBOLS.has(type?.symbol ?? '')) {
    options.push(`voltage/bump a=${SOURCE_VOLTAGE_BUMP}`);
  }

  const drawn = `\\draw (${texNameOfAddress(part.from)}) to[${options.join(', ')}] (${texNameOfAddress(part.to)});`;
  if (lightValue !== null) return [drawn, lightValue];
  if (type?.inner === undefined) return [drawn];

  return [drawn, ...sourceInner(type.inner, toPoint(part.from, pitch), toPoint(part.to, pitch))];
}

/**
 * LED・フォトダイオードの光の矢が、記号の中心線から `a^` の側へ張り出す長さ (cm)。
 * circuitikz 1.0 の `leD` / `pD` を焼いた SVG で測った (矢の先は 17.07pt = 0.60 cm。
 * 記号の三角形は 0.30 cm)。`bipoles/length` を固定しているので番地の間隔に依らない。
 */
export const LIGHT_ARROW_REACH = 0.6;

/**
 * 光の矢の先から値のノードまでの間 (cm)。矢の先にノードを掛けるだけ (間は inner sep の
 * 0.12 cm ほど) だと、縦に置いた LED で字が矢に食い込んで見えた (プレビューで指摘)。
 */
const LIGHT_VALUE_GAP = 0.2;

/**
 * 光の矢のある 2 端子の値。**矢の先より外に、別ノードで置く。**
 *
 * circuitikz は矢を記号の枠に数えないので、`a^` の字は三角形のすぐ外 ——
 * 矢の上に乗る (横でも縦でも逆向きでも。実機で焼いて確かめた)。矢の無い
 * `_` の側は ID の名札が使っている。字を矢の分だけ外へ押し出すと、向きが
 * どれでも矢と名札の両方を避けられる。
 *
 * `a^` の側は、from → to の向きの**左**の法線 (circuitikz の決まり)。字は
 * その向きへ伸びるよう、法線の反対側のアンカーで掛ける — 右へ出すなら
 * `west`、上へ出すなら `south`。斜めは 8 方位に丸める。
 */
export function lightValueNode(from: Point, to: Point, text: string): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  // ノードは矢の先から LIGHT_VALUE_GAP だけ外に掛ける。字との間はさらに inner sep が空ける。
  const reach = LIGHT_ARROW_REACH + LIGHT_VALUE_GAP;
  const x = (from.x + to.x) / 2 + nx * reach;
  const y = (from.y + to.y) / 2 + ny * reach;
  return `\\node[anchor=${anchorFacing(-nx, -ny)}] at (${num(x)},${num(y)}) {${text}};`;
}

/** その向き (単位ベクトル) を指すアンカー。8 方位に丸める。 */
function anchorFacing(x: number, y: number): string {
  const EDGE = Math.sin(Math.PI / 8);
  const vertical = y > EDGE ? 'north' : y < -EDGE ? 'south' : '';
  const horizontal = x > EDGE ? 'east' : x < -EDGE ? 'west' : '';
  return [vertical, horizontal].filter((part) => part !== '').join(' ') || 'center';
}

function drawOneTerminal(part: OneTerminalPart, target: TexTarget): string {
  const at = texNameOfAddress(part.at);
  // 記号に要るオプション → 書かれた向き、の順。1 端子はいまオプションを持つ
  // 種類が無いので出力は変わらないが、**多端子と同じ道を通す** (種類に
  // オプションが要るようになったとき、ここだけ落ちるのを防ぐ)。
  // 回せるのは `ground` だけ (種類ごとの可否はモデルで見てある)。
  const symbol = [
    symbolFor(part.type, target),
    ...optionsFor(part.type, target),
    ...turnOptions(part.turn),
  ].join(', ');
  const id = escapeTex(part.id);

  // 名前の出し方は種類ごとに決まっている (parts.ts の idLabel)。
  // 端子は白丸の横に添え、電源レールは記号そのものの文字として出す。
  // グラウンドのように名前を持たない記号は記号だけ。
  switch (partTypeOf(part)?.idLabel) {
    case 'beside':
      return `\\draw (${at}) node[${symbol}]{} node[above left]{${id}};`;
    case 'inside':
      // 電圧を書いたレールは、ID の代わりに電圧を出す (負は TeX の数式のマイナス)。
      return `\\node[${symbol}] at (${at}) {${part.supply === undefined ? id : supplyTex(part.supply)}};`;
    default:
      return `\\node[${symbol}] at (${at}) {};`;
  }
}

/**
 * 端子の向きの矢を置く位置 (端子から線に沿って測る、cm)。白丸と名前の字を避けて少し離す。
 * 双方向は 2 つの矢を少しずらして並べる。
 */
const PORT_ARROW_AT = 0.45;
const PORT_INOUT_AT = [0.2, 0.9] as const;
/** 矢じりの大きさ。線の太さのままだと小さく、向きが読みにくかった (実測)。 */
const PORT_TIP = '[scale=1.5]{latex}';

const touches = (end: Endpoint, at: { readonly row: number; readonly col: number }): boolean =>
  end.kind === 'cell' && end.address.row === at.row && end.address.col === at.col;

/**
 * 向きを書いた端子ごとに、**端子に触れた最初の線**へ矢を付ける (線ごとの markings)。
 *
 * 矢を線の上に描くのは、線の向きを TikZ に任せるため。ピンの座標は TikZ が決めるので
 * こちらでは分からず、`|-` の折れ方や長さ 0 の区間も、線に沿って測れば正しく向く。
 * 端子が線の終わりの端なら、終わりから測る (markings の負の位置)。
 */
function portMarks(circuit: Circuit): Map<WireSpec, string[]> {
  const marks = new Map<WireSpec, string[]>();
  for (const part of circuit.parts) {
    if (part.kind !== 'one-terminal' || part.direction === undefined) continue;
    const wire = circuit.wires.find((candidate) => touches(candidate.from, part.at) || touches(candidate.to, part.at));
    if (wire === undefined) continue;
    marks.set(wire, [...(marks.get(wire) ?? []), ...markingsOf(part.direction, touches(wire.from, part.at))]);
  }
  return marks;
}

/** 1 つの端子の矢。`away` は端子から離れる向き、`toward` は端子へ向かう向き。 */
function markingsOf(direction: PortDirection, atStart: boolean): string[] {
  const sign = atStart ? '' : '-';
  const away = atStart ? `\\arrow${PORT_TIP}` : `\\arrowreversed${PORT_TIP}`;
  const toward = atStart ? `\\arrowreversed${PORT_TIP}` : `\\arrow${PORT_TIP}`;
  const mark = (at: number, tip: string) => `mark=at position ${sign}${num(at)}cm with {${tip}}`;
  if (direction === 'in') return [mark(PORT_ARROW_AT, away)];
  if (direction === 'out') return [mark(PORT_ARROW_AT, toward)];
  return [mark(PORT_INOUT_AT[0], toward), mark(PORT_INOUT_AT[1], away)];
}

const markingsOption = (marks: readonly string[] | undefined): string =>
  marks === undefined ? '' : `[postaction={decorate}, decoration={markings, ${marks.join(', ')}}]`;

/** 電源レールの電圧の字 (`+5V` / `-5V`)。マイナスは数式にして、ハイフンに見えないようにする。 */
function supplyTex(supply: string): string {
  return supply.startsWith('-') ? `$-$${escapeTex(supply.slice(1))}` : escapeTex(supply);
}

/**
 * 多端子部品。1 つの交点に記号を置き、ピンは circuitikz のアンカーに任せる。
 *
 * フェンスではオペアンプだけ記号を差し替えている (`op amp` はフォントが無くて
 * 落ちる)。`plain amp` は三角形しか描かないので、± を普通のノードとして
 * 書き足す。位置は実機で詰めた値。
 * 書き出す `.tex` は本物の `op amp` を使うので、書き足しは要らない。
 */
function drawMultiTerminal(part: MultiTerminalPart, target: TexTarget, pitch: number): string[] {
  const type = partTypeOf(part);
  // 機器 (`device`) はピンの本数で記号が決まるので、種類名ではなく部品から引く。
  // 働きで並べた IC はピンの間隔が図の pitch で決まるので、ここで形を選ぶ。
  const icPinout = boxPinoutOf(part.type, part.value);
  const symbol = icPinout !== null
    ? icBox(icPinout, icStepOf(pitch)).name
    : type === null ? symbolFor(part.type, target) : symbolOf(type, target);
  // 種類そのものに要るオプション (DIP のピンの本数) が先、書かれた向きが後。
  const options = [symbol, ...(type === null ? optionsFor(part.type, target) : optionsOf(type, target))];
  const turned = part.orientation === null ? null : ORIENTATION_TEX[part.orientation];
  if (turned !== undefined && turned !== null) options.push(turned);
  options.push(...turnOptions(part.turn));
  // **向きの後ろに置く** — ずらしが回った箱のピンの列に沿う (TikZ は後の変換を回った座標で読む)。
  options.push(...dipGridOptions(type, pitch));
  const at = texNameOfAddress(part.at);
  const name = nodeNameOf(part.id);
  const annotation = part.value === null ? null : annotationOf(part.value, NO_UNIT, target);
  // 箱で描く IC は型番を中に書く (回路図の慣習どおり)。ただし**回した箱の中の
  // 字は一緒に回る** (実機で確認。`r180` で逆さま) ので、向きが付いたら中心に
  // 立てた別ノードへ移す。向きを書いた図だけが変わる。
  const boxTurned = isTurned(part.turn);
  // **マイコンボードは箱の中に種類を書く** (`pico2`)。ピンの名前は左右の縁に
  // 寄るので真ん中が空いていて、そこが実物のチップの場所でもある。
  // 型番を書いてあればそれは箱の外へ回す (2 つを重ねない。実機で頼まれた)。
  const boardDef = lookupBoardPart(part.type);
  const kind = boardDef === null ? null : escapeTex(boardDef.mark ?? part.type);
  // **立てた DIP の型番は箱の下の外。** 番号の列の間に字の入る幅が無い
  // (`valueBelowUpright`)。中に書かない型番は、ほかの部品と同じ道で下に出る。
  const valueBelow = type?.valueBelowUpright === true && (part.turn.rotate === 0 || part.turn.rotate === 180);
  const valueInside = type?.valueInside === true && !valueBelow;
  // 回した箱の中の字を掛ける先。片側にピンが並ぶ箱はピンの名前の反対側 (`value`)。
  const inner = `${name}.${type?.turnedValueAnchor ?? 'center'}`;
  const boxed = kind !== null || valueInside;
  const inside = boxTurned ? '' : (kind ?? (valueInside ? (annotation ?? '') : ''));
  const node = `\\node[${options.join(', ')}] (${name}) at (${at}) {${inside}};`;
  // それ以外の型番は記号の下に来るアンカーに掛ける。`label=below:` はノードの
  // (空の) 文字を基準にするので、記号の体の上に字が乗る (実機で確認)。
  // **下が塞がっている部品は上に出す。** レギュレータは下がグラウンドのピンで、
  // 値を下に置くとピンの線と `GND` の字に重なる (実機で指摘された)。
  const blocked = type?.valueAwayFrom;
  const free = type !== null && blocked !== undefined ? awayFrom(type, blocked, part.turn) : null;
  const place = free?.place ?? underAnchor(part.turn);
  // **寄せを変えるのは、逃がし先を持つ部品だけ。** ほかは今までどおり
  // `north` に寄せる (回した先で下に来るアンカーを選ぶ形で実機で確かめてある)。
  const outward = free?.outward ?? 'north';
  // トランジスタ・FET の型番は、下へ出る線 (エミッタ・ソース) に触れない側へ寄せる。
  const aside = free === null ? besideStem(part, type, name) : null;
  // 回した箱の中の字は一緒に回る (`r180` で逆さま) ので、向きが付いたら
  // 別ノードへ移す (掛け先は `inner`)。
  const turnedInside = boxTurned && (kind ?? (valueInside ? annotation : null));
  // 記号の外の辺に出す型番 (リレー)。画面でどの辺に来たかを見て、字をその外へ寄せる。
  const besideSide = valueInside && type?.turnedValueSide !== undefined ? turnSide(type.turnedValueSide, part.turn) : null;
  const besideAnchor = besideSide === null ? null : (OPPOSITE[ANCHOR_OF[besideSide] ?? 'west'] ?? null);
  const number = annotation === null && turnedInside === null
    ? []
    : kind !== null
      // ボードは中が種類。型番は箱の外 (ピンの無い辺) へ。
      ? [
        ...(boxTurned && turnedInside !== null && turnedInside !== ''
          ? [`\\node[font=\\scriptsize] at (${inner}) {${turnedInside}};`] : []),
        ...(annotation === null
          ? [] : [`\\node[font=\\scriptsize, anchor=${outward}] at (${name}.${place}) {${annotation}};`]),
      ]
      : valueInside
        ? (boxTurned && annotation !== null
          ? [`\\node[font=\\scriptsize${besideAnchor === null ? '' : `, anchor=${besideAnchor}`}] at (${inner}) {${annotation}};`]
          : [])
        : (annotation === null
          ? [] : [`\\node[font=\\scriptsize, anchor=${aside?.anchor ?? outward}] at (${aside?.at ?? `${name}.${place}`}) {${annotation}};`]);
  // 値がどちらの側に出ているか (名札はそこを避ける)。**箱の中の値は外を塞がない。**
  // **寄せの反対が字の出る側** — `anchor=south` なら点の上に出る。
  const outside = annotation === null || (boxed && kind === null)
    ? null
    : (SIDE_OF[OPPOSITE[outward] ?? 'south'] ?? null);
  const valueSide = besideSide !== null && boxTurned && annotation !== null ? besideSide : outside;
  const named = nameNode(part, name, type, valueSide);
  if (symbol === 'plain amp') return [node, ...number, named, ...amplifierSigns(name, part.turn)];

  return [node, ...number, named, ...pinNameNodes(part, name, type, target), ...gateNumberNodes(part, name, type, target)];
}

/**
 * DIP とマイコンボード (circuitikz の `dipchip`) のピンを**番地の刻みに乗せる** (52 の docs/128)。
 * 既定の刻みは `bipoles/length` の 0.4 倍 (0.48 cm) で、番地の間に落ちる。刻みは
 * `bipoles/length` との比で渡すので、**6 桁まで書く** (`0.416667`) — `num` の 3 桁に丸めると
 * 40 本の端で 0.2 pt ずれる。式 (`0.5/1.2`) はフェンスの circuitikz 1.0 が読めず、
 * TeX が `Illegal unit of measure` で止まった (実機で確かめた)。片側の本数が偶数なら箱を半刻み下へずらす
 * (機器の箱と同じ決め。`pinGrid.ts`)。
 */
const ratioText = (value: number): string => String(Number(value.toFixed(6)));

function dipGridOptions(type: PartType | null, pitch: number): string[] {
  if (type?.symbol !== 'dipchip') return [];
  const step = headerStepOf(pitch);
  const perSide = Object.keys(type.pinRow ?? {}).length / 2;
  const shift = evenShiftOf(perSide) * step;
  return [
    `/tikz/circuitikz/multipoles/dipchip/pin spacing=${ratioText(step / BIPOLE_LENGTH)}`,
    ...(shift === 0 ? [] : [`yshift=${num(shift)}cm`]),
  ];
}

/**
 * ゲートのピンの番号 (`gateNumbers.ts`)。**ピンの外側の少し上**に小さく置く — 入力は線の上で左へ、
 * 出力は線の上で右へ、上下のピンは線の脇。字はピンの名前と同じく目印のノードで、差し込む側が
 * 同じ辺で揃える (`drawNotes.ts` の `gateNumberOverlays`)。
 */
function gateNumberNodes(part: MultiTerminalPart, name: string, type: PartType | null, target: TexTarget): string[] {
  if (type === null) return [];
  const places = pinPlaces(type, part.turn);
  return gateNumbersOf(part).numbers.flatMap(({ anchor, text }) => {
    const side = places.find((place) => place.anchor === anchor)?.side;
    if (side === undefined) return [];
    const put = gateNumberPlace(side);
    const options = [
      ...(target === 'latex' ? [] : [MARK_COLOR_NAME]),
      'font=\\scriptsize', `anchor=${put.anchor}`, put.shift, 'inner sep=0',
    ];
    return [`\\node[${options.join(', ')}] at (${name}.${anchor}) {${target === 'latex' ? text : NOTE_MARK_TEXT}};`];
  });
}

/** 番号を置く辺ごとの寄せ。左右のピンは線の上 (左のピンは左へ、右のピンは右へ伸ばす)、上下のピンは線の右。 */
export function gateNumberPlace(side: PinSide): { readonly anchor: string; readonly shift: string } {
  if (side === 'left') return { anchor: 'south west', shift: 'xshift=-1pt, yshift=1pt' };
  if (side === 'right') return { anchor: 'south west', shift: 'xshift=1pt, yshift=1pt' };
  // 上下のピンは線の脇。下のピンだけ 2pt 胴の側へ寄せる (ピンの先に置くと下の型番に触れる)。
  return { anchor: 'west', shift: side === 'bottom' ? 'xshift=2pt, yshift=2pt' : 'xshift=2pt' };
}

/** 辺の名前 (画面の側)。**アンカー名から辺へ**戻すとき使う。 */
const SIDE_OF: Readonly<Record<string, PinSide>> = {
  north: 'top', south: 'bottom', east: 'right', west: 'left',
};

/** 名札を出す辺を探す順。**上が第一希望** — 回路図で名札は記号の上に来る。 */
const NAME_ORDER: readonly PinSide[] = ['top', 'bottom', 'left', 'right'];

/** 名札を値の外側へ 1 行ぶん逃がすときの押し出し。 */
const STACK: Readonly<Record<PinSide, string>> = {
  top: 'yshift=9pt', bottom: 'yshift=-9pt', left: 'xshift=-9pt', right: 'xshift=9pt',
};

/**
 * 多端子部品の名札 (`Q1` `U2` `J1`)。**記号だけでは何番の部品か分からない**ので、
 * 2 端子の `l_=` と同じように図に出す。circuitikz は多端子の記号に名札を
 * 付けてくれないので、こちらでノードを 1 つ足す (実機で「SMA と U2 の名前が
 * 出ていない」と指摘された。全種類で出ていなかった)。
 *
 * **置き場は空いている辺**。ピンのある辺に出すと線と字が重なる。
 * 塞がっていない辺が 1 つも無いとき (レギュレータ: 左右と下がピンで、上は値) は、
 * **値のさらに外側**へ積む — 値の置き場は空くように選んであるので、
 * その 1 行外も空いている。
 */
function nameNode(part: MultiTerminalPart, name: string, type: PartType | null, valueSide: PinSide | null): string {
  // ID は英数字と `_` `-` だけなので、どちら向けでも同じ字になる。
  const label = labelOf(part.id, part.id, 'latex');
  if (type === null) return `\\node[anchor=south] at (${name}.north) {${label}};`;
  // 4 辺ともピンが出る箱は、左上の角の上 (上のピンは中心から右へ並ぶ)。
  if (type.nameAtCorner === true) return `\\node[anchor=south west] at (${name}.north west) {${label}};`;

  const taken = new Set<PinSide>(pinPlaces(type, part.turn).map((place) => place.side));
  if (valueSide !== null) taken.add(valueSide);
  if (type.ornament !== undefined) taken.add(turnSide(type.ornament, part.turn));

  const free = NAME_ORDER.find((side) => !taken.has(side));
  const side = free ?? valueSide ?? 'top';
  const options = [
    `anchor=${OPPOSITE[ANCHOR_OF[side] ?? 'north'] ?? 'south'}`,
    ...(free === undefined ? [STACK[side]] : []),
  ];
  return `\\node[${options.join(', ')}] at (${name}.${anchorAt(side, part.turn)}) {${label}};`;
}

/**
 * 画面のその側に来る**記号の中のアンカー**。アンカーは節点ごと回るので、
 * 回した部品で「画面の上」を指すには、回す前のどの辺が上へ来るかを引き戻す。
 */
function anchorAt(side: PinSide, turn: Turn): string {
  const inShape = NAME_ORDER.find((one) => turnSide(one, turn) === side) ?? side;
  return ANCHOR_OF[inShape] ?? 'north';
}

/**
 * 箱のピンに書く名前 (マイコンボードだけ)。**左の列は右向き、右の列は左向き**に
 * 出して、字が箱の中へ入るようにする。
 *
 * フェンスでは**字を TeX に渡さない** — 目印を 1 文字置いて、描き上がった SVG に
 * 差し込む (約束 7)。TeX に描かせると字送りが狂う (`AGND` が「A GND」になった。
 * 実機で確かめた)。書き出す `.tex` は本物の TeX なのでそのまま書く。
 *
 * **差し込みは目印の出てくる順**で当たる。部品は注釈より先に書かれるので、
 * 名前の並びも `noteOverlays` の先頭に来る。
 */
function pinNameNodes(part: MultiTerminalPart, name: string, type: PartType | null, target: TexTarget): string[] {
  const labels = type?.pinLabels;
  if (labels === undefined || type === null) return [];

  return labels.map((_label: string, index: number) => {
    const place = pinNamePlace(type, part.turn, index);
    const options = [
      // フェンスは目印の色で置く (SVG で本物の字に差し替わる)。
      ...(target === 'latex' ? [] : [MARK_COLOR_NAME]),
      // 既定は **40 本が箱に収まる大きさ**。`\scriptsize` だと左右の列が
      // 箱の真ん中でぶつかった (実機で焼いて確かめた)。ピンの少ない箱は種類が大きくする (`pinFont`)。
      `font=${type.pinFont ?? '\\tiny'}`,
      `anchor=${place.anchor}`,
      // 縁のすぐ内側へ。**`bpin` は枠の上のピン** (`pin` はピンの先) なので、
      // 線の太さぶんだけ逃がせば中に収まる。
      place.shift,
      // **回すのは書き出す `.tex` のときだけ。** フェンスは目印を置くだけで、
      // 回すのは差し込む側 (`noteOverlays` の `rotate`)。両方で回すと
      // 二重になって字が逆さまになる (実機で焼いて見つけた)。
      ...(place.rotate === 0 || target !== 'latex' ? [] : [`rotate=${place.rotate}`]),
      'inner sep=0',
    ];
    // 名前と番号は 1 つの字。番号の付く端は辺で決まる (`pinLabelText`)。
    const text = target === 'latex' ? escapeTex(pinLabelText(type, index, place.side)) : NOTE_MARK_TEXT;
    return `\\node[${options.join(', ')}] at (${name}.bpin ${index + 1}) {${text}};`;
  });
}

/**
 * ピンの名前を、**回した先の辺**に合わせて置く向き。
 *
 * 箱を回すとピンも回る (`pinPlaces` が辺を返す)。左右の辺なら横書きのまま
 * 内側へ、上下の辺なら**縦に回して**内側へ書く — 横のままだと、隣り合う
 * ピンの名前どうしが重なって読めない (40 本なら間隔は 1 文字ぶんも無い)。
 *
 * TeX の `rotate` は反時計回り。上の辺は下へ読ませたいので -90 度。
 */
function pinNamePlace(type: PartType, turn: Turn, index: number): {
  readonly anchor: string; readonly shift: string; readonly rotate: number; readonly side: PinSide;
} {
  const side = pinPlaces(type, turn).find((place) => place.anchor === `pin ${index + 1}`)?.side ?? 'left';
  if (side === 'left') return { anchor: 'west', shift: 'xshift=2pt', rotate: 0, side };
  if (side === 'right') return { anchor: 'east', shift: 'xshift=-2pt', rotate: 0, side };
  // 上の辺: 字は下 (箱の中) へ読む。下の辺: 上へ読む。
  // 上下は縁から 4pt 離す。2pt では縦書きの字の頭がピンの線の端に触れて読みにくかった。
  if (side === 'top') return { anchor: 'west', shift: 'yshift=-4pt', rotate: -90, side };
  return { anchor: 'west', shift: 'yshift=4pt', rotate: 90, side };
}

const drawPart = (part: PartSpec, target: TexTarget, pitch: number, standard: Standard): string[] =>
  part.kind === 'two-terminal'
    ? drawTwoTerminal(part, target, pitch, standard)
    : part.kind === 'one-terminal'
      ? [drawOneTerminal(part, target)]
      : drawMultiTerminal(part, target, pitch);

/** 部品の値に、積んだフォントが要る字があるか。注釈の側は drawNotes.ts が見る。 */
/**
 * 図に出る字のうち、積んだフォントで組むものがあるか。
 * **値だけでなくラベルと矢の字も見る** — どれも同じ `\circuittext` で組むので、
 * 1 つでも見落とすと書き出した `.tex` にフォントの行が足りず、組んでも字が出ない。
 */
const valuesNeedUnicodeFont = (circuit: Circuit): boolean =>
  circuit.parts.some((part) => {
    if (part.kind === 'one-terminal') return false;
    const written = part.kind === 'two-terminal' ? [part.value, part.label, part.current, part.voltage] : [part.value];
    return written.some((text) => text !== null && needsTextFont(text));
  });

/**
 * 検証済みの図を circuitikz TeX にする。
 * 図の 1 行ごとに `% line N` を書き、TeX が落ちたときに元の行へ戻れるようにする。
 */
export function generateTex(circuit: Circuit, options: GenerateOptions = {}): TexOutput {
  const style = options.style ?? EMPTY_STYLE;
  const target = options.target ?? 'fence';
  const pitch = options.pitch ?? style.pitch ?? DEFAULT_PITCH;
  const lineMap = new Map<number, number>();
  const messages: string[] = [];
  const listing = listingOf(options.source ?? '');
  const needs = noteNeeds(circuit, listing);
  const lines = headerOf(
    style,
    target,
    valuesNeedUnicodeFont(circuit) || needs.unicodeFont,
    needs.monoFont,
    needs.arrowTips,
    // グリッドの字に選んだ色も宣言に混ぜる (注釈と同じパレットから引く)。
    noteColorLines(
      circuit, target, style.grid === true && style.gridLabelColor !== null ? [style.gridLabelColor] : [], style.stamp !== false,
    ),
    circuit.parts.some((part) => part.type === 'ground')
      ? groundScale(style.wireWidth ?? DEFAULT_WIRE_WIDTH)
      : 1,
    circuit.parts.some((part) => part.kind === 'two-terminal' && part.voltage !== null),
    circuit.parts.some((part) => part.kind === 'two-terminal' && part.current !== null),
    circuit.parts.some((part) => MOS_ARROW_TYPES.has(part.type)),
    sipShapesFor(circuit, pitch),
    circuit.parts.some((part) => part.kind === 'one-terminal' && part.direction !== undefined),
  );
  const cells = cellsOf(circuit);
  const byId = new Map(circuit.parts.map((part) => [part.id, part]));

  // グリッドは回路より先に描く (後から描くと部品の上に点が乗る)。
  if (style.grid === true) lines.push(...drawGrid(cells, style, pitch, messages));
  // 書いても効かない指定は、黙って捨てずに伝える。
  if (style.grid !== true && style.gridTo !== null) {
    messages.push('grid-to は grid: on のときに効きます');
  }

  for (const cell of cells.values()) {
    const { x, y } = toPoint(cell.address, pitch);
    lines.push(`\\coordinate (${texNameOfAddress(cell.address)}) at (${num(x)},${num(y)});`);
  }

  const marks = portMarks(circuit);
  const drawings: { readonly tex: string; readonly line: number }[] = [
    ...circuit.parts.flatMap((part) =>
      drawPart(part, target, pitch, style.standard ?? DEFAULT_STANDARD).map((tex) => ({ tex, line: part.line })),
    ),
    ...circuit.wires.map((wire) => ({
      tex: `\\draw${markingsOption(marks.get(wire))} (${texNameOfEndpoint(wire.from)}) ${wire.operator} (${texNameOfEndpoint(wire.to)});`,
      line: wire.line,
    })),
  ];

  for (const drawing of drawings) {
    lines.push(`${drawing.tex} % line ${drawing.line}`);
    lineMap.set(lines.length, drawing.line);
  }

  for (const cell of cells.values()) {
    if (cell.ends >= JUNCTION_ENDS) lines.push(`\\node[circ] at (${texNameOfAddress(cell.address)}) {};`);
  }

  // 注釈はいちばん最後に描く。図の上に重ねる印と字なので、回路にも黒丸にも
  // 隠れないようにする。
  const notes = circuit.notes.flatMap((note) =>
    drawNote(note, byId, pitch, target, listing, circuit.points).map((tex) => ({ tex, line: note.line })),
  );
  for (const drawing of notes) {
    lines.push(`${drawing.tex} % line ${drawing.line}`);
    lineMap.set(lines.length, drawing.line);
  }

  // 題と刻印は注釈より後。どちらも図がどこまで広がったかを測ってから掛ける
  // (番地には a より上も、図の右下より外も無い)。フェンスのどの行から来た
  // ものでもないので `% line` は付けない。
  //
  // 題が先。題は図を上へ、そして題が図より長ければ右へも広げるので、
  // 刻印は**題まで含めた**箱の右下に付く。逆にすると、長い題を書いたときだけ
  // 刻印が図の途中の幅に取り残される。
  lines.push(...drawTitle(circuit, target));
  if (style.stamp !== false) lines.push(...drawStamp(target));

  lines.push(...FOOTER);

  return {
    tex: lines.join('\n'),
    lineMap,
    messages,
    notes: noteOverlays(circuit, target, listing, style.stamp !== false),
  };
}
