import type { CardTable, Lang } from 'fence-kit';
import { boardDoubtsOf, boardTipsOf } from './boardTips.ts';
import { CORE_VERSIONS, runFigure } from './cores.ts';
import { jobsOf } from './document.ts';
import { doubtLines, doubtsOf } from './doubts.ts';
import { crowdedLabelsOf, labelLines } from './labels.ts';
import { LAYOUT_HEADING, layoutCountLines, layoutOf, layoutTotalOf } from './layout.ts';
import type { LayoutReport } from './layout.ts';
import type { Doc, Job } from './document.ts';
import { KIND_SPELLINGS, packageOf } from './kinds.ts';
import type { Kind } from './kinds.ts';
import { InputError } from './input.ts';
import { LIMITS, TOO_LARGE_RESULT } from './limits.ts';
import { pairDoubtsOf } from './pairs.ts';
import { perfDoubtsOf } from './perfDoubts.ts';
import { PERFBOARD_HOLES, holeLines, holeRowsOf, perfHoleRowsOf, pinLines, pinRowsOf } from './pins.ts';
import type { PinRow } from './pins.ts';
import { netlistLines } from './ran.ts';
import type { DataSource, NetRow, Ran } from './ran.ts';
import { shortsOf } from './tidy/intent.ts';
import { perfIntentOf, tidiedPerfOf } from './tidy/perf.ts';
import { boardIntentOf, tidiedLines, tidiedNote, tidiedOf } from './tidy/tidy.ts';
import type { Tidied } from './tidy/tidy.ts';
import { timerNotes } from './timer.ts';
import { tipLines, tipsOf } from './tips.ts';
import { VERSION } from './version.ts';

/**
 * `fence_check` の中身。**SDK を知らない純関数** — 入口 (stdio・後で HTTP) が変わっても同じものを呼ぶ。
 */

/** 文書の周りにあるもの。宿主 (入口) が用意して渡す。 */
export type Context = {
  readonly lang?: Lang;
  /** `data:` の読み口。種類ごとに名前の形と上限が違うので、種類を受けて返す。 */
  readonly dataFor?: (kind: Kind) => DataSource | undefined;
  /** 手元の部品カードの表。 */
  readonly cards?: CardTable;
  /** 描いた物に層の印を付ける (fence-kit の `layers.ts`)。単体で見られる SVG を返すときだけ。 */
  readonly layers?: boolean;
  /** 文書を読むときに分かったこと (部品カードの置き場の誤りなど)。結果の頭に添える。 */
  readonly notes?: readonly string[];
  /** KiCad の回路図を `path` で読んだとき、フェンスに直した中身。`fence_check` が返す。 */
  readonly converted?: string;
  /**
   * 図を読んだ**後で**分かること (渡されなかった `data:` のファイルなど)。`headLines` が、図を読み終えてから呼ぶ。
   */
  readonly lateNotes?: () => readonly string[];
};

export type Figure = Job & {
  readonly ran: Ran;
  /** 回路図の、重なるかつながって読める字の組 (`labels.ts`)。ほかの図と、読めなかった所のある図は空。 */
  readonly labels: readonly string[];
  /** 回路図の部品ごとのピンの番地と、ブレッドボードの IC のピンの穴 (`pins.ts`)。ほかの図と、図にできなかったときは空。 */
  readonly pins: readonly PinRow[];
  /** 回路図とブレッドボード図の、組んでも動かないかもしれない所 (`doubts.ts` `boardTips.ts`)。ほかの図と、読めなかった所のある図は空。 */
  readonly doubts: readonly string[];
  /** 回路図とブレッドボード図の、見た目の助言 (`tips.ts` `boardTips.ts`)。ほかの図と、読めなかった所のある図は空。 */
  readonly tips: readonly string[];
  /** 崩れの多い基板図の、置き方の案 (`tidy/tidy.ts`)。`fence_check` だけが付ける。 */
  readonly tidied?: Tidied;
  /** 線をピンの名前だけで書いた図の、同じつなぎ方で穴を決めた中身。`fence_render` はこちらを描く。 */
  readonly placed?: string;
};

/** 文書の図を全部確かめる (circuit は TeX まで。図は描かない)。 */
export function runDocument(doc: Doc, context: Context = {}): { readonly figures: readonly Figure[]; readonly dropped: number } {
  const { jobs, dropped } = jobsOf(doc);
  // **結果が上限を越えると分かった所で、残りの図を確かめずに断る。** 出口でも字の合計を測るが、そこまで行くと、
  // 道具は数十 MB の結果を組み上げた後になる (ピンの多いボードを 200 個置いた回路図は、1 枚でピンの表が 0.7 MB)。
  let weight = 0;
  const figures = jobs.map((job) => {
    const figure = runJob(job, context);
    weight += weightOf(figure);
    if (weight > LIMITS.outputChars) throw new InputError(TOO_LARGE_RESULT);
    return figure;
  });
  const pairs = pairDoubtsOf(figures, context.cards);
  return {
    figures: figures.map((figure) => {
      const said = pairs.get(figure.index);
      return said === undefined ? figure : { ...figure, doubts: [...figure.doubts, ...said], tips: [] };
    }),
    dropped,
  };
}

/** 図 1 枚の結果の重さ (構造化した結果に載る、上限の無い欄の字数)。 */
const weightOf = ({ pins, ran }: Figure): number => JSON.stringify(pins).length + JSON.stringify(ran.netlist).length;

/** 図 1 枚を確かめる。 */
export function runJob(job: Job, context: Context): Figure {
  const data = context.dataFor?.(job.kind);
  const ran = runFigure(job.kind, job.source, {
    label: job.label,
    offset: job.line,
    ...(context.lang === undefined ? {} : { lang: context.lang }),
    ...(data === undefined ? {} : { data }),
    ...(context.cards === undefined ? {} : { cards: context.cards }),
    ...(context.layers === true ? { layers: true } : {}),
  });
  // 読めなかった所のある図では言わない (落ちた部品を勘定に入れないまま、字の並びを言うことになる)。
  const labels = job.kind === 'circuit' && ran.failed === 0 ? crowdedLabelsOf(job.source, context.cards) : [];
  // 読めなかった所があっても言う (置けた部品のピンの場所は、直す手がかりになる)。
  const pins = pinsOf(job, ran, context.cards);
  return { ...job, ran, labels, pins, ...adviceOf(job, ran, pins, context.cards) };
}

function pinsOf({ kind, source }: Job, ran: Ran, cards: CardTable | undefined): readonly PinRow[] {
  if (ran.circuit !== null) return pinRowsOf(source, cards);
  if (kind === 'breadboard') return holeRowsOf(source, cards);
  return kind === 'perfboard' ? perfHoleRowsOf(source, cards) : [];
}

const pinTextOf = ({ kind, pins }: Pick<Figure, 'kind' | 'pins'>): string[] => (
  kind === 'breadboard' ? holeLines(pins) : kind === 'perfboard' ? holeLines(pins, PERFBOARD_HOLES) : pinLines(pins));

/** 組んでも動かないかもしれない所と、見た目の助言。読めなかった所のある図と、ほかの種類の図は空。 */
function adviceOf({ kind, source }: Job, ran: Ran, pins: readonly PinRow[], cards: CardTable | undefined): Pick<Figure, 'doubts' | 'tips'> {
  if (ran.failed > 0) return { doubts: [], tips: [] };
  if (kind === 'circuit') return { doubts: doubtsOf(source, ran, pins, cards), tips: tipsOf(source, cards) };
  if (kind === 'perfboard') return { doubts: perfDoubtsOf(source, ran.netlist, cards), tips: [] };
  if (kind !== 'breadboard') return { doubts: [], tips: [] };
  const doubts = boardDoubtsOf(source, cards);
  // 動かない所を直すと部品と線の置き場が変わるので、見た目の助言はその後にする (並べると、動かない所が埋もれる)。
  return { doubts, tips: doubts.length > 0 ? [] : boardTipsOf(source, cards) };
}

/**
 * ブレッドボード図の、**どこにもつながっていないピン** — そのピンのネットに、同じ部品のピンしかいない
 * (挿した列に、ほかの部品も線も来ていない)。
 *
 * 基板図 (perf) はコアの ERC が同じことを言う。ブレッドボードのコアは言わない — 文法の説明や部品の見本では
 * 部品を挿しただけの図が普通で、言うと正しい図の大半が叱られる (リポジトリのブレッドボード図 125 枚のうち
 * 114 枚に当たる)。AI が自分の書いた配線を確かめるときには要るので、**ここで、お知らせではなく
 * 事実として**並べる (`ok` もまとめの件数も変えない)。読めなかった所がある図では言わない (落ちた線を
 * 勘定に入れないまま「つながっていない」と言うことになる)。
 */
export function lonePinsOf({ kind, ran }: Pick<Figure, 'kind' | 'ran'>): string[] {
  if (kind !== 'breadboard' || ran.failed > 0) return [];
  const owner = (ref: string): string => ref.slice(0, ref.indexOf('.'));
  return ran.netlist
    .filter(({ refs }) => refs.every((ref) => ref.includes('.')) && new Set(refs.map(owner)).size === 1)
    .flatMap(({ refs }) => [...refs]);
}

const LONE_SHOWN = 12;

const loneLines = (lone: readonly string[]): string[] => (lone.length === 0 ? [] : [
  `  どこにもつながっていないピンが ${lone.length} 本あります (その列に、ほかの部品も線も来ていない): `
  + `${lone.slice(0, LONE_SHOWN).join(', ')}${lone.length > LONE_SHOWN ? ` ほか ${lone.length - LONE_SHOWN} 本` : ''}`,
  '    つなぐつもりのピンなら、穴の列を確かめます。使わないピンなら、このままで構いません',
]);

/**
 * 長い文面を行の切れ目で切る。**切ったことと、元の長さを必ず言う** (黙って切ると、全部読めたと思われる)。
 * 短ければそのまま返す。
 */
export function clipText(text: string, limit: number, note: (length: number) => string): string {
  if (text.length <= limit) return text;
  const cut = text.lastIndexOf('\n', limit);
  return `${text.slice(0, cut > 0 ? cut : limit)}\n${note(text.length)}`;
}

/** 長すぎる 1 件を切る (入力の字をそのまま文に入れる指摘がある)。 */
export const clippedEntry = (entry: string): string => (entry.length <= LIMITS.entryChars
  ? entry
  : `${entry.slice(0, LIMITS.entryChars)}…(長いので切りました。全部で ${entry.length} 字)`);

/**
 * 件数の多い指摘を先頭の `LIMITS.listEntries` 件に切り、長すぎる 1 件も切る。件数を切ったら、最後の 1 件で残りの数を言う。
 * **先に件数を切ってから、残した分だけを見る** (何万件もの指摘の全部を読み直さない)。
 */
export function capped(entries: readonly string[]): string[] {
  if (entries.length <= LIMITS.listEntries) return entries.map(clippedEntry);
  return [
    ...entries.slice(0, LIMITS.listEntries).map(clippedEntry),
    `…ほか ${entries.length - LIMITS.listEntries} 件は省きました (全部で ${entries.length} 件。先頭の ${LIMITS.listEntries} 件だけを返しています)`,
  ];
}

/**
 * 1 枚ぶんの字。**CLI を `2>&1` で見たときと同じ並び** (見出し・ネットリスト → 言うこと)。その後に、ここで足す行。
 * 長すぎる文面は `LIMITS.figureChars` 字で切る (CLI は切らない。ここは AI が 1 回で読める量にする)。
 */
export const figureText = (figure: Pick<Figure, 'kind' | 'ran' | 'labels' | 'pins' | 'doubts' | 'tips' | 'tidied'>): string =>
  clipText(
    [...figure.ran.stdout, ...figure.ran.stderr, ...loneLines(lonePinsOf(figure)), ...labelLines(figure.labels), ...pinTextOf(figure),
      ...doubtLines(figure.doubts), ...tipLines(figure.tips), ...tidiedLines(figure.kind, figure.tidied ?? null)].join('\n'),
    LIMITS.figureChars,
    (length) => `  …この図の結果は長いので、ここで切りました (${length} 字のうち、先頭の約 ${LIMITS.figureChars} 字)。`
      + `${figure.ran.failed > 0 ? `読めなかった所は全部で ${figure.ran.failed} 件あります。先頭から直して、もう一度確かめてください` : '残りは省いています'}`,
  );

export type FigureReport = {
  readonly index: number;
  readonly kind: Kind;
  /** フェンスの開き記号の行 (丸ごと 1 枚の図は 0)。 */
  readonly line: number;
  readonly label: string;
  /** 読めなかった所が無い。 */
  readonly ok: boolean;
  readonly netlist: readonly NetRow[];
  readonly readings: readonly string[];
  readonly errors: readonly string[];
  readonly notices: readonly string[];
  readonly erc: readonly string[];
  /** ブレッドボード図の、どこにもつながっていないピン (`lonePinsOf`)。ほかの図は空。 */
  readonly lone: readonly string[];
  /** 回路図の、重なるかつながって読める字の組 (部品の名前と値。`labels.ts`)。ほかの図は空。 */
  readonly labels: readonly string[];
  /** 回路図の部品ごとのピンの番地と、ブレッドボードの IC のピンの穴 (`pins.ts`)。ほかの図は空。 */
  readonly pins: readonly PinRow[];
  /** 回路図とブレッドボード図の、組んでも動かないかもしれない所 (`doubts.ts` `boardTips.ts`)。ほかの図は空。 */
  readonly doubts: readonly string[];
  /** 回路図とブレッドボード図の、見た目の助言 (`tips.ts` `boardTips.ts`)。ほかの図は空。 */
  readonly tips: readonly string[];
  /** 崩れの多い基板図の、置き方の案。案が無ければ付けない。 */
  readonly tidied?: Tidied;
};

export type Versions = Readonly<Record<string, string>>;

export type CheckReport = {
  /** 図が 1 枚以上あり、どれにも読めなかった所が無い。 */
  readonly ok: boolean;
  /** 文書を読むときに分かったこと (部品カードの誤り・渡されなかったファイル・読み切れなかった図・フェンスが無いこと) と、崩れの件数。 */
  readonly notes: readonly string[];
  readonly figures: readonly FigureReport[];
  /** 崩れの検査 (`layout` を頼んだときだけ)。 */
  readonly layout?: LayoutReport;
  /** KiCad の回路図を読んだとき、フェンスに直した中身。長すぎれば付けない。 */
  readonly converted?: string;
  readonly versions: Versions;
};

/** フェンスに直した図面を、文面に足す行。 */
function convertedLines(source: string | null, whole: string | undefined): readonly string[] {
  if (whole === undefined) return [];
  if (source === null) return ['', `フェンスに直した中身は長いので返しません (${whole.length} 字。${LIMITS.convertedChars} 字まで)。circuit-fence from-kicad でファイルに書き出します`];
  return ['', 'KiCad の回路図を、次のフェンスに直しました:', '```circuit', source.trimEnd(), '```'];
}

/** 構造化した結果に載せる 1 件。CLI の字下げを落とす (文面は同じ)。 */
const plain = (entry: string): string => entry.split('\n').map((line) => line.replace(/^ {2}/, '')).join('\n');

export const figureReport = (figure: Figure): FigureReport => {
  const { index, kind, line, label, ran } = figure;
  return {
    index,
    kind,
    line,
    label,
    ok: ran.failed === 0,
    netlist: ran.netlist.map(({ name, refs }) => ({ name, refs: [...refs] })),
    readings: capped(ran.readings),
    errors: capped(ran.errors.map(plain)),
    notices: capped(ran.notices.map(plain)),
    erc: capped(ran.erc.map(plain)),
    lone: lonePinsOf(figure),
    labels: capped(figure.labels),
    pins: figure.pins,
    doubts: figure.doubts,
    tips: figure.tips,
    ...(figure.tidied === undefined ? {} : { tidied: figure.tidied }),
  };
};

/** 使ったコアの版。**結果に必ず添える** — どの版の文法で確かめたかが残らないと、後で食い違いを追えない。 */
export function versionsOf(kinds: readonly Kind[]): Versions {
  const versions: Record<string, string> = { 'fence-mcp': VERSION };
  for (const kind of new Set(kinds)) versions[packageOf(kind)] = CORE_VERSIONS[kind];
  return versions;
}

export const versionsLine = (versions: Versions): string =>
  `版: ${Object.entries(versions).map(([name, version]) => `${name} ${version}`).join(' / ')}`;

/**
 * フェンスが 1 つも無かったときに言うこと。**構造化した結果の `notes` にも載せる** — 構造化した結果だけを
 * 見せる相手 (文面を落とす相手) には、`ok: false` の理由がほかに届かない。
 */
export const NO_FENCE = `図のフェンスが見つかりません。フェンスの綴りは ${KIND_SPELLINGS.join(' / ')} です (\`\`\`perf のように書きます)。`;

/** 文書の頭に添える行 (読むときに分かったこと・読み切れなかった図)。 */
export function headLines(context: Context, dropped: number): string[] {
  // 部品カードの誤りは、細工したカード 1 枚で何万件にもなる。ほかの指摘と同じ上限で切る。
  const lines = capped([...(context.notes ?? []), ...(context.lateNotes?.() ?? [])]);
  if (dropped > 0) lines.push(`図が多いので、先頭の ${LIMITS.figures} 枚だけを読みました (残り ${dropped} 枚)。文書を分けて渡してください。`);
  return lines;
}

/** まとめの 1 行。**読めなかった所があるのに「通った」と読めない**ように、数を先に言う。 */
export function summaryLine(figures: readonly Figure[]): string {
  const failed = figures.reduce((sum, { ran }) => sum + ran.failed, 0);
  const said = figures.reduce((sum, { ran }) => sum + ran.notices.length + ran.erc.length, 0);
  const unread = failed === 0 ? '読めなかった所はありません' : `読めなかった所が ${failed} 件あります`;
  const extra = said === 0 ? '' : ` お知らせ・検査が ${said} 件あります。`;
  return `図 ${figures.length} 枚を確かめました。${unread}。${extra}`.trimEnd();
}

/**
 * 終わりの合図。**直す所が 1 つも無いときだけ言う** — 言わないと、AI は通った図の字の位置を動かしては描き直し続ける
 * (ベンチマークのトランジスタの題で、できた図を直しているうちに時間切れになった)。
 */
/** 仕上がりまで見る図と、そのうちの基板図。 */
const DRAWN: ReadonlySet<Kind> = new Set<Kind>(['circuit', 'breadboard', 'perfboard']);
const BOARDS: ReadonlySet<Kind> = new Set<Kind>(['breadboard', 'perfboard']);
const BOARD_ADVICE = '線は、つなぐピンと同じ列の空いた穴へ挿し、同じ行にまっすぐ引く';
const PERF_ADVICE = 'GND の幹線を左の端の列、+ の幹線をその隣の列に通し、IC のまわりを 4 行空け、上のピンの部品は上、下のピンの部品は下に置く。'
  + '線は IC の下を通さず、外側を回る線ほど外の列に引く';

/** 穴を数え間違えた基板図に、数えなくてよい書き方をすすめる。 */
const PIN_WIRES = '**穴を数え直すより、線を全部ピンの名前だけで書き直すほうが確実です。** wires: を - U1.OUT -- R1.1 や - V1.+ -- U1.VCC のように'
  + '「部品.ピン -- 部品.ピン」だけにし (穴の番地は 1 つも書かない。部品の穴は重ならない仮の場所でよい)、fence_check に渡すと、部品の穴と線を全部決めた図を返します';

/** ピンの名前だけで書いた線の、読めない端。 */
function pinWireNotes(kind: Kind, source: string, cards: CardTable | undefined): string[] {
  const intent = kind === 'breadboard' ? boardIntentOf(source, cards) : kind === 'perfboard' ? perfIntentOf(source, cards) : null;
  return intent === null || intent.unknown.length === 0 ? [] : [`ピンの名前だけで書いた線のうち、読めない端があります: ${intent.unknown.join('、')}`];
}

/** 図 1 枚あたりの崩れがこれ以上なら、まだ完成と言わない。 */
const MANY_FLAWS = 5;

/**
 * 描き終わった AI に言うこと。「まとめて返します」と予告だけ書いて終わり、図が利用者に届かないことがあったので、
 * 予告を書かないこと、この次の発言が返事になることまで言う。
 */
export const ANSWER_NOW = '**返事は 1 回だけです。「まとめて返します」のような予告を書かず、次の発言に、確かめたフェンスの全文 (``` の行から ``` の行まで) を貼ります。** 利用者には、道具に渡したフェンスは見えていません。';

export function doneLines(figures: readonly Figure[], layoutTotal: number, next: string): string[] {
  const doubts = figures.reduce((sum, figure) => sum + figure.doubts.length, 0);
  if (doubts > 0) return [`**まだ完成ではありません。** 「このままでは動かないかもしれない所」が ${doubts} 件あります。直してから、もう一度 fence_check に渡します。`];
  // 避けられない交差は 1〜2 件で収まる。それより多いのは、置き方から直す図。
  if (figures.length > 0 && layoutTotal >= MANY_FLAWS * figures.length && figures.every(({ kind }) => DRAWN.has(kind)) && figures.some(({ kind }) => BOARDS.has(kind))) {
    const head = `**まだ完成ではありません。** 図の崩れが ${layoutTotal} 件あり、配線を目で追えません。`;
    // 案を付けた図では、使い方を `tidiedNote` が言う。手で直す方法を並べると、案が使われない。
    if (figures.some(({ tidied }) => tidied !== undefined)) return [head];
    return [`${head}fence_check に layout: true を付けて場所を見て、`
      + `部品と線を置き直してから、もう一度 fence_check に渡します (${figures.some(({ kind }) => kind === 'perfboard') ? PERF_ADVICE : BOARD_ADVICE})。`];
  }
  // ブレッドボード図の空いたピンは、IC の使わないピンなら構わない。2 本足の部品の空きは、つなぎ忘れ。
  const pinsOf = ({ ran }: Figure, part: string): number => ran.netlist.flatMap(({ refs }) => refs).filter((ref) => ref.startsWith(`${part}.`)).length;
  const hasLoose = (figure: Figure): boolean => lonePinsOf(figure).some((ref) => pinsOf(figure, ref.slice(0, ref.indexOf('.'))) <= 2);
  const isSound = figures.length > 0 && figures.every((figure) => {
    const { kind, ran, labels, doubts, tips } = figure;
    return DRAWN.has(kind) && ran.failed === 0 && !hasLoose(figure)
      && ran.notices.length + ran.erc.length + labels.length + doubts.length + tips.length === 0;
  });
  // 案のある図の助言は、案に差し替えれば直る。手で直すように言うと、案が使われない。
  const tips = figures.reduce((sum, figure) => sum + (figure.tidied === undefined ? figure.tips.length : 0), 0);
  if (!isSound && tips === 0 && figures.some(({ tidied }) => tidied !== undefined)) {
    return ['つなぎ方は読めています。見やすくする助言と図の崩れは、置き方の案に差し替えるとまとめて直ります。'];
  }
  // 助言は図ごとの欄にあるので、結論で言わないと見落とされる。直しは 1 回でよい (くり返すと時間切れになる)。
  if (!isSound) {
    return tips === 0 ? [] : [`つなぎ方は読めています。見やすくする助言が ${tips} 件あります (図ごとの tips)。**まとめて 1 回で直し**、もう一度 fence_check に渡します。`];
  }
  if (layoutTotal === 0) return [`直す所はありません。${next}`];
  // 基板図の十字は、IC のまわりで 2〜3 か所残るのが普通。言わないと、AI は通った図を置き直し続ける。
  const isGoodEnough = figures.every(({ kind, tidied }) => BOARDS.has(kind) && tidied === undefined);
  return isGoodEnough ? [`つなぎ方に直す所はありません。残った崩れ ${layoutTotal} 件は、この部品の数なら普通に残る量です。置き直しは要りません。${next}`] : [];
}

/** 動かない所のあるブレッドボード図では、崩れを 1 件ずつ言わない (直すと置き場が変わるので、件数だけ)。 */
const LAYOUT_LATER = '動かないかもしれない所を先に直します。直すと部品と線の置き場が変わるので、崩れの場所は、直した図で言います';

function laterLayout(laid: ReturnType<typeof layoutOf>): ReturnType<typeof layoutOf> {
  if (laid.report.total === 0) return laid;
  const notes = [`崩れが ${laid.report.total} 件あります。${LAYOUT_LATER}`];
  return { lines: [LAYOUT_HEADING, ...notes.map((line) => `  ${line}`)], report: { ...laid.report, findings: [], notes } };
}

/** 置き方の案を探す図の枚数。ブレッドボードは 1 枚に 0.3 秒、ユニバーサル基板は 1〜2 秒掛かる。 */
const TIDIED_FIGURES = { breadboard: 4, perfboard: 1 } as const;

/** 動かない所の無い基板図に、置き方の案を付ける。 */
export function withTidied(figures: readonly Figure[], cards: CardTable | undefined): readonly Figure[] {
  // 線をピンの名前だけで書いた図は、穴の番地が合っていなくても (短絡して見えても) 案を作れる。
  const isReady = ({ kind, source, ran, doubts }: Figure): boolean => (ran.failed === 0 && doubts.length === 0)
    || (kind === 'breadboard' ? boardIntentOf(source, cards) : perfIntentOf(source, cards)) !== null;
  const ready = (kind: keyof typeof TIDIED_FIGURES): readonly Figure[] =>
    figures.filter((figure) => figure.kind === kind).filter(isReady).slice(0, TIDIED_FIGURES[kind]);
  const [boards, perfs] = [ready('breadboard'), ready('perfboard')];
  const planned = figures.map((figure) => {
    const tidied = boards.includes(figure) ? tidiedOf(figure.source, cards) : perfs.includes(figure) ? tidiedPerfOf(figure.source, cards) : null;
    if (tidied === null) return figure;
    return tidied.basis === 'pins' ? plannedOf(figure, tidied, cards) : { ...figure, tidied };
  });
  // 回路図との突き合わせは、仮の穴ではなく、書いたつなぎ方のネットリストでやり直す。
  const pairs = pairDoubtsOf(planned, cards);
  return planned.map((figure) => {
    const said = figure.placed === undefined ? undefined : pairs.get(figure.index);
    if (said === undefined) return figure;
    const { tidied: _unused, ...rest } = figure;
    return { ...rest, doubts: [...figure.doubts, ...said] };
  });
}

const PLANNED_WRONG = '線をピンの名前だけで書く書き方は合っています。つなぐ相手を間違えた線があるので、その線だけを直します (穴の番地は書かないままにします。直ったら、穴を全部決めた図を返します)';
const PLANNED = '線がピンの名前だけで書いてあります。つなぎ方は全部読めました。置き方の案 (tidied.source) が、同じつなぎ方で穴を決めた図なので、そちらに差し替えます';

/**
 * ピンの名前だけで書いた図には、書いたつなぎ方のネットリストと、差し替えることだけを言う。
 * 「U1 という機器はありません」や仮の穴の短絡を案と並べると、AI は名前で書くのをやめて、穴を数え始める。
 */
function plannedOf(figure: Figure, tidied: Tidied, cards: CardTable | undefined): Figure {
  const { kind, source, label } = figure;
  const { netlist } = runFigure(kind, tidied.source, { label, offset: 0, ...(cards === undefined ? {} : { cards }) });
  const intent = kind === 'breadboard' ? boardIntentOf(source, cards) : perfIntentOf(source, cards);
  // 線そのものの間違いは、穴を決める前に言う。短絡は穴の話を混ぜず、書いた線をたどって言う。
  const others = kind === 'breadboard' ? boardDoubtsOf(tidied.source, cards) : perfDoubtsOf(tidied.source, netlist, cards);
  const doubts = [...(intent === null ? [] : shortsOf(intent)), ...others.filter((line) => !line.includes('短絡'))];
  const said = doubts.length > 0 ? PLANNED_WRONG : PLANNED;
  const errors = figure.ran.failed > 0 ? [said] : [];
  const ran: Ran = {
    ...figure.ran, netlist, errors, notices: [], erc: [], failed: errors.length,
    stdout: [label, ...netlistLines(netlist)], stderr: [`  ${said}`],
  };
  return { ...figure, ran, ...(doubts.length > 0 ? {} : { tidied }), placed: tidied.source, pins: [], doubts, tips: [] };
}

export type CheckResult = { readonly text: string; readonly report: CheckReport };

export type CheckOptions = {
  /** 図の崩れ (重なり・横切りなど) を 1 件ずつ言うか。既定は件数だけ (`layout.ts`)。 */
  readonly layout?: boolean | undefined;
};

export function checkDocument(doc: Doc, context: Context = {}, options: CheckOptions = {}): CheckResult {
  const { figures: ran, dropped } = runDocument(doc, context);
  const figures = withTidied(ran, context.cards);
  const versions = versionsOf(figures.map(({ kind }) => kind));
  const head = headLines(context, dropped);
  // 穴をこれから決める図の、仮の置き方の崩れは見ない。
  const placed = figures.filter((figure) => figure.placed === undefined);
  const laid = options.layout === true && placed.length > 0 ? layoutOf(doc.name, placed, context.cards) : null;
  const isBroken = figures.some(({ kind, doubts }) => BOARDS.has(kind) && doubts.length > 0);
  const layout = laid !== null && isBroken ? laterLayout(laid) : laid;
  const count = options.layout === true ? [] : layoutCountLines(placed, context.cards);
  // 結論は構造化した結果の `notes` にも載せる (文面を落として、構造化した結果だけを AI に見せる相手がある)。
  const isPlanned = figures.some(({ tidied }) => tidied?.basis === 'pins');
  const unknown = figures.flatMap(({ kind, source }) => pinWireNotes(kind, source, context.cards));
  const verdict = [
    ...unknown,
    ...(isPlanned || unknown.length > 0 ? ['**まだ完成ではありません。**'] : doneLines(figures, layout?.report.total ?? layoutTotalOf(figures, context.cards), 'fence_render で 1 回描けば完成です。')),
    ...figures.flatMap(({ tidied }) => (tidied === undefined ? [] : [tidiedNote(tidied)])),
    ...(figures.some(({ placed: holes, doubts }) => holes !== undefined && doubts.length > 0) ? [`**${PLANNED_WRONG}**`] : []),
    ...(figures.some(({ kind, doubts, placed: holes }) => BOARDS.has(kind) && doubts.length > 0 && holes === undefined) ? [PIN_WIRES] : []),
    ...figures.flatMap(({ source, ran, placed: holes }) => (holes !== undefined ? [] : timerNotes(source, ran.netlist))),
  ];
  // まとめの 1 行と版は、文面を切っても必ず最後に付ける。
  const said = clipText(
    [...head, ...(figures.length === 0 ? [NO_FENCE] : [...figures.map(figureText), ...(layout === null ? [] : ['', ...layout.lines])])].join('\n'),
    LIMITS.resultChars,
    (length) => `…結果が長いので、ここで切りました (${length} 字のうち、先頭の約 ${LIMITS.resultChars} 字)。文書を分けて確かめてください`,
  );
  const converted = context.converted !== undefined && context.converted.length <= LIMITS.convertedChars ? context.converted : null;
  return {
    text: [said, ...convertedLines(converted, context.converted), ...(figures.length === 0 ? [] : ['', summaryLine(figures), ...count, ...verdict]), versionsLine(versions)].join('\n'),
    report: {
      ok: figures.length > 0 && figures.every(({ ran }) => ran.failed === 0),
      notes: figures.length === 0 ? [...head, NO_FENCE] : [...verdict, ...head, ...count],
      figures: figures.map(figureReport),
      ...(layout === null ? {} : { layout: layout.report }),
      ...(converted === null ? {} : { converted }),
      versions,
    },
  };
}
