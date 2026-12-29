import type { PartSize, PlugKind } from 'fence-kit';
import type { PartRatings } from 'fence-kit';
import type { Lang, LedStates, LedWritten } from 'fence-kit';
import type { Turn } from './parts/orient.ts';
// フェンス構文からレンダリングまでで共有する型。DOM にも Node にも依存しない。

import type { NoteAlign, NoteColor, NoteKind, NoteLeading, NotePlace, NoteSize, NoteTurn } from './notes.ts';

export const HOLE_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;
export type HoleRow = (typeof HOLE_ROWS)[number];

export const RAIL_ROWS = ['+t', '-t', '-b', '+b'] as const;
export type RailRow = (typeof RAIL_ROWS)[number];

/**
 * 交点からの端数 (行・列とも 0〜0.9)。**注釈だけが持つ** — 部品と配線は穴に
 * 挿すものなので交点そのものを指す (`isCrossing` が見張る)。
 * 綴りは circuit と同じ「行の英字 + 列の数字」の組 (`b5c3`)。
 */
export type Fraction = { readonly rows?: number; readonly cols?: number };

/**
 * 継いだ基板の何枚めか (`board: stack:`。52 の docs/159)。**2 枚め以降だけが持つ** —
 * 1 枚めの番地は今までと同じ形のまま (`{ kind, row, col }` を比べているところが多い)。
 */
export type Tier = { readonly tier?: number };

export type HoleAddress = Fraction & Tier & {
  readonly kind: 'hole'; readonly row: HoleRow; readonly col: number;
};

export type RailAddress = Fraction & Tier & {
  readonly kind: 'rail';
  readonly polarity: '+' | '-';
  readonly side: 't' | 'b';
  readonly col: number;
};

export type Address = HoleAddress | RailAddress;

export type Point = { readonly x: number; readonly y: number };

/**
 * ボード外の機器を置く帯。上下は基板の上と下、**左右は基板の横** (52 の docs/159)。
 * 左右に置けるのは箱の機器だけ (姿のある機器は上下のまま)。
 */
export const DEVICE_SIDES = ['top', 'bottom', 'left', 'right'] as const;
export type DeviceSide = (typeof DEVICE_SIDES)[number];

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** 実売のサイズ系列に合わせた 3 段。mini は 170 穴 (17 列)、half は 400 穴、full は 830 穴。 */
export const BOARD_SIZES = ['mini', 'half', 'full'] as const;
export type BoardSize = (typeof BOARD_SIZES)[number];

/** レール 4 本の上から下への並び。既定は実物で最も普及した +--+ (RAIL_ROWS の順)。 */
export type RailOrder = readonly [RailRow, RailRow, RailRow, RailRow];

export const LETTER_CASES = ['lower', 'upper'] as const;
export type LetterCase = (typeof LETTER_CASES)[number];

export const COLUMN_NUMBERS = ['every-5', 'all'] as const;
export type ColumnNumbers = (typeof COLUMN_NUMBERS)[number];

/**
 * フェンスの `board:` に書かれたボードの種類と印字。印字はメーカーごとに割れているので
 * 手元のボードに図を寄せられるようにする。番地系はどの印字でも共通。
 */
export type BoardSpec = {
  readonly size: BoardSize;
  /**
   * 電源レールの並び。**null はレールが無いボード** (170 穴のミニなど)。
   * 実物でもレールは両面テープ留めの独立ストリップで、剥がしたり継ぎ足したりできるので、
   * サイズとは独立に持つ。
   */
  readonly rails: RailOrder | null;
  readonly letters: LetterCase;
  readonly numbers: ColumnNumbers;
  /**
   * 縦に継ぐ枚数 (1 = 継がない)。**N 枚とも同じ基板**で、縁を接して上から 1 枚め・2 枚め…と並べる。
   * 2 枚め以降の穴は番地の頭に枚の番号を付けて書く (`2:a5`)。導通は枚ごとに別 (52 の docs/159)。
   */
  readonly stack: number;
};

/** 継げる枚数の上限。図が読める大きさで切る。 */
export const MAX_STACK = 4;

export const DEFAULT_BOARD: BoardSpec = {
  size: 'half',
  rails: RAIL_ROWS,
  letters: 'lower',
  numbers: 'every-5',
  stack: 1,
};

export type Board = BoardSpec & { readonly columns: number };

/**
 * フェンスの `parts-list:` に書く、部品リストの出し方。
 * 既定で出すのは、図だけを渡されても何を用意すればよいか分かるようにするため。
 */
/**
 * 図の下の部品リスト。`symbols` は最後の欄を図の中の部品の絵にする (見出しは「記号」)。
 */
export const PARTS_LIST_MODES = ['below', 'symbols', 'none'] as const;
export type PartsListMode = (typeof PARTS_LIST_MODES)[number];

export const DEFAULT_PARTS_LIST: PartsListMode = 'symbols';

/**
 * 導通グループの識別子。`top:5` / `bottom:5` / `rail:+t` / `pin:AD2.W1`。
 * 継いだ基板の 2 枚め以降は頭に枚を付ける (`2/top:5` / `2/rail:+t`)。
 */
export type StripId = string;

export type Net = { readonly name: string; readonly strips: readonly StripId[]; readonly refs: readonly string[] };

/**
 * 読めなかったところと、読めてはいるが思ったとおりに出ないところ。
 * 行番号は 1 始まりで、位置が特定できないときだけ null。
 */
export type FenceError = {
  readonly message: string;
  readonly line: number | null;
  /** 読めなかった綴り。行の中で 1 か所に決まるときだけ、報告に印が付く。 */
  readonly token?: string;
  /** その行の中身。`attachSourceText` が添える。 */
  readonly text?: string;
  /** 行の中で指す範囲 (0 始まりの桁と、コードポイントで数えた長さ)。 */
  readonly at?: { readonly column: number; readonly length: number };
  /** お知らせ (読めているが思ったとおりに出ない)。`style: debug: off` で伏せられる。 */
  readonly notice?: boolean;
  /** `expect:` で承知したお知らせの理由 (52 の docs/145)。 */
  readonly expected?: string;
  /** 指摘ではない知らせ (計算した値など)。 */
  readonly info?: boolean;
};

export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: FenceError };

/**
 * 穴 1 つ。`addr` は書かれた番地の綴り (`points:` の名前でも書ける)、
 * `tag` はピンの名前 (`b12(A)` の `A`)。
 *
 * **`tagged` は「ピンの名前を書いたか」。** 書いていなければ `tag` には
 * 1 から数えた番号が入るので、これが無いと**書き戻すときに書いていない
 * `(1)` `(2)` が足される** (52 の docs/54 の段 1)。
 */
export type HoleRef = {
  readonly addr: string;
  readonly tag: string;
  readonly tagged: boolean;
  /**
   * 書かれた綴り。**`points:` の名前で書けば名前のまま** (`addr` は解決後の番地)。
   * 書き戻すときに名前が番地へ化けないように持つ (52 の docs/54 の段 1)。
   */
  readonly written: string;
};

export type PartSpec = {
  readonly id: string;
  readonly type: string;
  /**
   * 書かれたままの種類の綴り (`c/foo`)。略記を畳んだあとの `type` とは違うことがある。
   * **報告で行の中の綴りを指すのに要る** — 畳んだ綴りは行のどこにも無いので、
   * それで探すと印が消えるか、たまたま同じ字が並んだ別の語を指す。
   */
  readonly written: string;
  /** 姿 (`capacitor/ceramic` の `/` の後ろ)。書かれなければ null で、種類ごとの既定で描く。 */
  readonly variant: string | null;
  readonly holes: readonly HoleRef[];
  /**
   * 向き。**アンカー 1 つで置く形 (DIP / SIP / ボード) だけ**が持つ。
   * ピンを並べて書く部品の向きは穴の順そのものなので、語では書かない
   * (`parts/orient.ts`)。
   */
  readonly turn: Turn;
  readonly value: string | null;
  readonly label: string | null;
  readonly at: DeviceSide | null;
  readonly pins: readonly string[] | null;
  /** 部品の基板の色 (書かれたままの綴り。`blue`)。基板のある部品だけが持つ。 */
  readonly color?: string | null;
  /** 機器の型番 (`model:`、表の代表の綴り)。機器だけが持つ。 */
  readonly model?: string | null;
  /** 姿の大きさ (`size:`)。姿のある機器だけが持つ。書かなければ null (既定の medium)。 */
  readonly size?: PartSize | null;
  /** マイコンボードの使う機能 (`use=GP27:ADC1`、ピンの名前 → 機能の名前)。書いた綴りは `usesWritten`。 */
  readonly uses?: Readonly<Record<string, string>> | null;
  readonly usesWritten?: string | null;
  /** 描くオンボードの部品 (`onboard=S1,TF`。fence-kit の `readOnboardChoice` で読んだ名前)。書いた綴りは `onboardWritten`。 */
  readonly onboard?: readonly string[] | null;
  readonly onboardWritten?: string | null;
  /** オンボードの LED の状態 (`led=0,4 blink=2,3`。fence-kit の `readLedStates`)。書いた綴りは `ledsWritten`。 */
  readonly leds?: LedStates | null;
  readonly ledsWritten?: LedWritten | null;
  /** 名札の置き場所 (`cap=above`)。書かなければ null で、今までどおり自動で胴の下に置く。 */
  readonly caption?: CaptionSpec | null;
  /** 胴を半穴ずらす向き (`shift=down`)。2 ピンの部品だけ。 */
  readonly shift?: BodyShift | null;
  /** 定格・想定値 (`i=3mA` `vf=2.0V` `v=16V`、書かれたまま)。図には出さず、部品表の値の欄に添える。 */
  readonly ratings?: PartRatings | null;
  /**
   * アンカーの穴 1 つで置く形か (`SW1: button e5`。`@` で書いた物も)。**書き戻すときに `@` を落とさない**
   * ために持つ (52 の docs/54 の段 1)。読んだ中身からは見分けられない —
   * `@` の形も穴 1 つの形も、同じ `holes` 1 つに落ちる。
   */
  readonly anchored: boolean;
  /** アンカー 1 つの形を `@` を書かずに置いたか。書き戻すときに `@` を足さないために持つ。 */
  readonly bareAnchor?: boolean;
  /**
   * ラベルを `l=` と書いたか。**裸で書いても同じ意味に読む**ので、
   * これが無いと書き戻しで `l=` が落ちる (理由は `anchored` と同じ)。
   */
  readonly labelTagged: boolean;
  /**
   * マップ (ブロック) で書いたか。**1 行に落ちない**ので、組み直す側は
   * 手を出さず、書かれた行をそのまま残す (52 の docs/54 の段 1)。
   */
  readonly block: boolean;
  /**
   * 読めはしたが、書いたとおりには図に出ない指定の理由。
   * **図は書いたとおりに描いたうえで**お知らせに出す
   * (マップ形式の `schema.ts` が返すものと同じ立て付け)。
   */
  readonly notes?: readonly string[];
  readonly line: number;
};

/** 名札を置く側。 */
export type CaptionSide = 'above' | 'below' | 'left' | 'right';

/**
 * 書いて決めた名札の置き場所 (`cap=left`、`cap=below:0.5,0`)。**ずらす量は穴の数** (右・下が正)。
 * `written` は書かれた綴り (書き戻しで使う)。
 */
export type CaptionSpec = {
  readonly side: CaptionSide;
  readonly dx: number;
  readonly dy: number;
  readonly written: string;
};

/** 2 ピンの胴を半穴ずらす向き。リードは穴から曲げて描く。 */
export type BodyShift = 'up' | 'down' | 'left' | 'right';

/** 配線の迂回ヒント。`v-20` で上へ 20 (= 穴 1 つぶん)、`h30` で右へ 30。 */
export type WireHint = { readonly axis: 'v' | 'h'; readonly delta: number };

export type WireSpec = {
  readonly from: string;
  readonly to: string;
  readonly color: string | null;
  readonly hints: readonly WireHint[];
  readonly line: number;
  /**
   * 書かれた端の綴り (`[from, to]`)。**`points:` の名前で書けば名前のまま**
   * (`from` / `to` は解決後の番地)。書き戻すときに名前が番地へ化けないように
   * 持つ (52 の docs/54 の段 1)。
   */
  readonly spelling: readonly [string, string];
  /**
   * 迂回ヒントを書いた字 (角括弧の中身)。書かなければ null。
   *
   * **区切りは `,` でも空白でもよい**ので、読んだ `hints` からは書かれた形へ
   * 戻せない (`[h-10, v74]` が `[h-10 v74]` になる)。書き戻しで書いた人の
   * 綴りを変えないために、そのまま持つ。
   */
  readonly hintsWritten: string | null;
};

/**
 * フェンスの `notes:` に書かれた注釈 1 つ。**回路の一員ではない**ので、
 * ネットにも部品リストにも数えない。語彙は `src/core/notes.ts`。
 */
export type NoteSpec = {
  readonly kind: NoteKind;
  /**
   * 書かれた語 (**種類の語も含む**)。**そのまま書き戻す**ために持つ
   * (52 の docs/54 の段 1) — 色は書かなくても既定で埋まり、見た目の語は
   * 並びが自由なので、読んだ値からは書かれた形に戻せない。
   */
  readonly written: readonly string[];
  /**
   * `text` の本文を書かれたまま (**引用符も含む**)。規則で引用し直すと、
   * 要らない引用を外してしまう行がある。字を持たない注釈では null。
   */
  readonly bodyWritten: string | null;
  /**
   * 部品 ID か穴番地。circle は 1 つ、box / arrow / line は 2 つ。
   * `text` / `source` は**場所を書かなければ空**で、`place` のほうが効く。
   */
  readonly targets: readonly string[];
  /** 図の外に置く場所。番地を書いたときは null。 */
  readonly place: NotePlace | null;
  readonly color: NoteColor | null;
  readonly size: NoteSize | null;
  readonly align: NoteAlign | null;
  readonly bold: boolean;
  /** `box` の枠を実線にする。既定は破線。 */
  readonly solid: boolean;
  /**
   * 字の向き (`text` だけ)。回るのは**指し先のまわり**で、`mirror` は字を
   * 裏返さず**指し先の反対側へ移す** (鏡文字は読めない)。
   */
  readonly turn: NoteTurn;
  /** `source` の行送り。 */
  readonly leading: NoteLeading | null;
  /** `text` に書かれた字。それ以外は null。 */
  readonly text: string | null;
  readonly line: number;
};

export type StyleRange = { readonly min: number; readonly max: number };

/**
 * フェンスの `style:` に書かれた見た目の指定。書かれなかったところは null で、
 * 解決 (`render/theme.ts`) のときにテーマの値が入る。色は `#rrggbb` に揃えてある。
 */
export type StyleSpec = {
  readonly theme: string | null;
  readonly textSize: number | null;
  readonly textColor: string | null;
  readonly textBackground: string | null;
  readonly wireWidth: number | null;
  readonly boardColor: string | null;
  readonly holeSize: number | null;
  readonly holeColor: string | null;
  readonly width: number | null;
  /** お知らせを図の下に出すか。読めなかった行はこれに関わらず必ず出る。 */
  readonly debug: boolean | null;
  /** 図の右下に処理系の版を刻むか。null は既定の on (`stamp: off` で消す)。 */
  readonly stamp: boolean | null;
  /**
   * 図の中身の検査を掛けるか (`check: off` で外す)。null は既定の on。
   *
   * **`debug: off` とは違う。** あちらは「言うのをやめる」、こちらは
   * **「見るのをやめる」**。まだ描きかけの図で外す。外れるのは
   * **読めているものへの検査**だけで、読めなかった行は必ず出る。
   */
  readonly check: boolean | null;
  /** `style:` が書かれた行。読めなかった項目の報告に使う。 */
  readonly line: number | null;
};

/**
 * USB ケーブル (`type: usb-cable`。52 の docs/157) と HDMI ケーブル (`type: hdmi-cable`)。
 * 部品の ID の名前空間を共有するが、基板にも帯にも置かない。
 */
export type CableSpec = {
  readonly id: string;
  /** 挿す口を持つ部品 (`MCU.USB` の `MCU`)。 */
  readonly partId: string;
  /** 挿す口の名前 (`USB` か `HDMI`)。 */
  readonly port: 'USB' | 'HDMI';
  /** 向こうの端の差し込みの種類。 */
  readonly far: PlugKind;
  readonly label: string | null;
  /** 大きさ (`size:`)。書かなければ medium。 */
  readonly size: PartSize;
  readonly line: number;
};

/** `view:` に書いた、囲みたい物の並び (部品・ボードに載った部品・ピン・穴)。読むのは置いた後 (`render/view.ts`)。 */
export type ViewSpec = { readonly targets: readonly string[]; readonly line: number | null };

export type FenceDocument = {
  /** 図の左上に載せる 1 行の題。書かなければ null。 */
  readonly title: string | null;
  readonly board: BoardSpec;
  readonly style: StyleSpec;
  readonly partsList: PartsListMode;
  /** `parts-list:` を自分で書いたか。`view:` の図は、書いていなければ部品リストを出さない。 */
  readonly partsListWritten?: boolean;
  /** 図の一部だけを描く (`view: U1.LED c12`)。書かなければ null か無し。 */
  readonly view?: ViewSpec | null;
  /** 図の中の固定の字の言語。YAML の `lang:`。書かなければ null (呼び出し側の指定か既定の ja)。 */
  readonly lang: Lang | null;
  /** `points:` の名前 → 穴番地。番地はもう部品や配線に埋め込んであり、ネット名に使う。 */
  readonly points: ReadonlyMap<string, string>;
  readonly parts: readonly PartSpec[];
  readonly wires: readonly WireSpec[];
  readonly notes: readonly NoteSpec[];
  /** USB ケーブル。書いていなければ空。 */
  readonly cables: readonly CableSpec[];
};

export type PartKind =
  | 'two-lead' | 'three-lead' | 'wound' | 'switch' | 'connector' | 'dip' | 'sip' | 'board' | 'device';

export type PlacedPin = {
  readonly name: string;
  readonly address: Address | null;
  /**
   * DIP のピンの番号 (`1`〜)。**名前で呼ぶ DIP 型だけが持つ** (ピンの名前の表にある型番か
   * `pins:` を書いた `dipN`、リレーなど)。配線はこちらでも指せ (`U1.2` = `U1.TRIG`)、胴には名前の外側に刷る。
   */
  readonly number?: string;
  /** DIP の胴に刷る名前 (表の印字か、`pins:` に書いた名前)。呼び名が番号になった `NC` も、ここは `NC`。 */
  readonly printed?: string;
};

/**
 * 部品の中でつながっているピンの組。**押した・倒した状態に依らない導通だけ**を載せる
 * (タクトスイッチの同じ側の 2 本など)。ネットの導出はこれも配線と同じ結び目として扱うので、
 * 状態で変わる導通を入れるとネットリストが嘘になる。
 */
export type PinBridge = readonly [string, string];

export type PlacedPart = {
  readonly id: string;
  readonly type: string;
  /** 書かれたままの種類の綴り。報告で行の中の綴りを指すのに使う。 */
  readonly written: string;
  /** 姿。`placement/place.ts` で種類に合うことを確かめてある。 */
  readonly variant: string | null;
  readonly kind: PartKind;
  readonly pins: readonly PlacedPin[];
  /**
   * 穴に挿さらないパッド (Pico の SWD の 3 つ)。**`pins` とは分けて持つ** — `pins` は
   * 全部が穴に落ちる前提で描く所が多い。線の端としてはボード外の機器のピンと同じに扱う
   * (`MCU.SWCLK`、導通は `pin:MCU.SWCLK`)。マイコンボードだけが持つ。
   */
  readonly pads?: readonly PlacedPin[];
  readonly bridges: readonly PinBridge[];
  readonly value: string | null;
  readonly label: string | null;
  readonly at: DeviceSide | null;
  /** 部品の基板の色 (書かれたままの綴り)。描くときに `partPlateColor` で色に直す。 */
  readonly color?: string | null;
  /** 機器の型番 (表の代表の綴り)。姿・刷る字・線の既定の色を引く。 */
  readonly model?: string | null;
  /** 姿の大きさ。書かなければ null (既定の medium)。 */
  readonly size?: PartSize | null;
  /** マイコンボードの使う機能 (ピンの名前 → 機能の名前)。ピンの名前の欄に機能の名前を出し、配線からも指せる。 */
  readonly uses?: Readonly<Record<string, string>> | null;
  /** 描くオンボードの部品の名前。null なら表の物を全部 (裏の物は描かない)。 */
  readonly onboard?: readonly string[] | null;
  /** オンボードの LED の状態。null なら状態を示さない絵。 */
  readonly leds?: LedStates | null;
  /** 書いて決めた名札の置き場所。無ければ自動 (`render/captions.ts`)。 */
  readonly caption?: CaptionSpec | null;
  /** 胴を半穴ずらす向き (2 ピンだけ)。 */
  readonly shift?: BodyShift | null;
  /** 定格・想定値 (`i=3mA` `vf=2.0V` `v=16V`、書かれたまま)。図には出さず、部品表の値の欄に添える。 */
  readonly ratings?: PartRatings | null;
  readonly line: number;
};
