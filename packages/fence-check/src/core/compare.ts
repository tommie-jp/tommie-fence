import { compareNetlists, comparisonLines } from 'fence-kit';
import type { ComparedNet, ComparedPart, Comparison } from 'fence-kit';

/**
 * 1 本の文書の中で、**同じ回路を描いた図どうし**を選んでネットリストを突き合わせる。
 *
 * 突き合わせそのもの (ピンの組が同じか) は fence-kit の `compareNetlists`。ここが決めるのは
 * **どの図をどの図と比べるか**だけ。DOM も Node も使わない (CLI と MCP サーバーの両方が呼ぶ)。
 *
 * 組の決め方 (選ばなかったとき):
 *
 * 1. **題が同じ図**を 1 組にする。題の頭の「回路図03」「図03」は落として比べる
 *    (例の書き方: 回路図と基板図に同じ題を付け、頭の呼び名だけを変える)。末尾の「(実体配線図)」のような図の呼び名も落とす
 * 2. 組の基準は**回路図**。回路図が無い組は先に書いた図
 *
 * **当て推量で組まない。** 題が違う図を「2 枚しか無いから」「回路図が 1 枚だから」と比べると、
 * 別の回路どうしの食い違いを誤報する — 例の文書で実際に出た (図が 2 枚だけの文書の多くは、
 * 別々の回路を 1 枚ずつ描いている)。組めなかった図は名前を挙げて、番号での選び方を言う。
 */

/** 比べる候補の図 1 枚。 */
export type NetFigure = {
  /** 図を選ぶ番号。呼び手が決める (MCP は何枚目か、CLI はフェンスの行)。 */
  readonly id: number;
  /** 文面に出す呼び名。**番号を含める** (選べる図を並べるときにこれだけを出す)。 */
  readonly label: string;
  /** 回路図か (基準の候補)。 */
  readonly circuit: boolean;
  /** 図の題 (`title:`)。無ければ null。 */
  readonly title: string | null;
  readonly netlist: readonly ComparedNet[];
  /** 部品の種類と値。両方の図にあれば、種類で決まる読みと、値の違い・部品の抜けも見る。 */
  readonly parts?: readonly ComparedPart[];
  /** 読めなかった所の数。0 でない図は比べない (欠けたネットリストで食い違いを言わない)。 */
  readonly failed: number;
};

export type CompareRequest = {
  /** 比べる図の番号。書かなければ題で組む。 */
  readonly figures?: readonly number[] | undefined;
  /** 基準にする図の番号。書かなければ回路図 (無ければ先に書いた図)。 */
  readonly base?: number | undefined;
  /** 呼び名の違う同じ物 (`基準の名前=この図の名前`)。全部の組に当てる。 */
  readonly same?: readonly string[] | undefined;
};

export type FigurePair = {
  readonly base: NetFigure;
  readonly here: NetFigure;
  readonly result: Comparison;
};

export type DocumentComparison = {
  /** 組が 1 つ以上あり、どの組にも合わない所が無い。 */
  readonly ok: boolean;
  readonly pairs: readonly FigurePair[];
  /** 比べなかった図と、選び方の誤り。 */
  readonly notes: readonly string[];
};

const HEAD = /^(?:回路図|図|schematic|figure|fig\.?)\s*\d+(?:[.-]\d+)*\s*[:：.、]?\s*/i;

/** 題の末尾に添えた図の呼び名 (「(回路図)」「(実体配線図)」)。同じ回路の 2 枚を呼び分ける字で、回路の名前ではない。 */
const TAIL = /\s*[（(]\s*(?:回路図|(?:実体)?配線図|実体図|(?:ブレッドボード|ユニバーサル基板|基板)(?:の?(?:実体)?配線図|図)?|schematic|(?:breadboard|perfboard)(?: (?:wiring|layout))?(?: diagram)?|wiring(?: diagram)?)\s*[)）]\s*$/i;

/** 題から頭の呼び名 (「回路図03」「図03」) と、末尾の図の呼び名 (「(実体配線図)」) を落とす。組を決める鍵。題が無ければ null。 */
export function topicOf(title: string | null): string | null {
  if (title === null) return null;
  const topic = title.trim().replace(HEAD, '').replace(TAIL, '').trim();
  return topic === '' ? null : topic;
}

const pairOf = (base: NetFigure, here: NetFigure, same: readonly string[] | undefined): FigurePair => ({
  base, here, result: compareNetlists(base.netlist, here.netlist, {
    ...(same === undefined ? {} : { same }),
    ...(base.parts === undefined || here.parts === undefined ? {} : { parts: { base: base.parts, here: here.parts } }),
  }),
});

/** 比べられない図に言うこと。比べられるなら null。 */
function unusable(figure: NetFigure): string | null {
  if (figure.failed > 0) return `${figure.label}: 読めなかった所があるので比べません (先にそこを直します)`;
  if (figure.netlist.length === 0) return `${figure.label}: ネットリストが空なので比べません`;
  return null;
}

const compareOk = (pairs: readonly FigurePair[]): boolean => pairs.length > 0 && pairs.every(({ result }) => result.ok);

const listing = (figures: readonly NetFigure[]): string => figures.map(({ label }) => label).join(' / ');

/** 番号で選ばれた図を比べる。 */
function chosenPairs(figures: readonly NetFigure[], request: CompareRequest): DocumentComparison {
  const notes: string[] = [];
  const byId = new Map(figures.map((figure) => [figure.id, figure]));
  const pick = (id: number, what: string): NetFigure | null => {
    const figure = byId.get(id);
    if (figure === undefined) {
      notes.push(`${what} ${id} は、ネットリストを持つ図 (回路図・基板図) の番号ではありません。選べるのは ${listing(figures)}`);
      return null;
    }
    const reason = unusable(figure);
    if (reason !== null) notes.push(reason);
    return reason === null ? figure : null;
  };
  const ids = [...new Set(request.figures ?? figures.map(({ id }) => id))];
  const chosen = ids.filter((id) => id !== request.base).flatMap((id) => {
    const figure = pick(id, 'figures の');
    return figure === null ? [] : [figure];
  });
  const base = request.base === undefined
    ? chosen.find(({ circuit }) => circuit) ?? chosen[0] ?? null
    : pick(request.base, 'base の');
  if (base === null) return { ok: false, pairs: [], notes };
  const targets = chosen.filter((figure) => figure !== base);
  if (targets.length === 0) notes.push(`${base.label} と比べる図がありません。figures に 2 枚以上を選びます`);
  const pairs = targets.map((here) => pairOf(base, here, request.same));
  return { ok: compareOk(pairs), pairs, notes };
}

/** 題で組んで比べる。 */
function topicPairs(figures: readonly NetFigure[], same: readonly string[] | undefined): DocumentComparison {
  const notes: string[] = [];
  const usable = figures.filter((figure) => {
    const reason = unusable(figure);
    if (reason !== null) notes.push(reason);
    return reason === null;
  });
  const groups = new Map<string, NetFigure[]>();
  const loose: NetFigure[] = [];
  for (const figure of usable) {
    const topic = topicOf(figure.title);
    if (topic === null) loose.push(figure);
    else groups.set(topic, [...(groups.get(topic) ?? []), figure]);
  }
  const pairs: FigurePair[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) {
      loose.push(...group);
      continue;
    }
    const base = group.find(({ circuit }) => circuit) ?? group[0]!;
    pairs.push(...group.filter((figure) => figure !== base).map((here) => pairOf(base, here, same)));
  }
  if (pairs.length === 0) {
    notes.push(usable.length < 2
      ? '比べられる図 (ネットリストを持つ回路図・基板図) が 2 枚以上ありません'
      : `同じ題の図の組が見つかりません (題の頭の「回路図03」「図03」と、末尾の「(実体配線図)」などを除いて比べます)。比べる図を番号で選びます: ${listing(usable)}`);
  } else if (loose.length > 0) {
    notes.push(`同じ題の相手が無いので比べなかった図: ${loose.sort((a, b) => a.id - b.id).map(({ label }) => label).join(' / ')}`);
  }
  return { ok: compareOk(pairs), pairs, notes };
}

/** 文書の図を突き合わせる。`figures` は書いてある順。 */
export function compareFigures(figures: readonly NetFigure[], request: CompareRequest = {}): DocumentComparison {
  return request.figures === undefined && request.base === undefined
    ? topicPairs(figures, request.same)
    : chosenPairs(figures, request);
}

/** まとめの 1 行。**合わない所があるのに「合った」と読めない**ように、数を先に言う。 */
export function compareSummary({ pairs }: DocumentComparison): string {
  if (pairs.length === 0) return '突き合わせた組はありません。';
  const wrong = pairs.filter(({ result }) => !result.ok && (result.matched > 0 || result.mismatches.length > 0)).length;
  const blind = pairs.filter(({ result }) => result.matched === 0 && result.mismatches.length === 0).length;
  const partial = pairs.filter(({ result }) => result.ok && !result.complete).length;
  const said = [
    wrong > 0 ? `${wrong} 組に合わない所があります` : '合わない所はありません',
    ...(blind > 0 ? [`${blind} 組は比べられるネットがありませんでした`] : []),
    ...(partial > 0 ? [`${partial} 組は比べなかった物があります`] : []),
  ];
  const verdict = wrong === 0 && blind === 0 && partial === 0 ? 'どれも同じ回路です' : said.join('。');
  return `図 ${pairs.length} 組を突き合わせました。${verdict}。`;
}

/** 文面。組ごとの結果 → 比べなかった図 → まとめ。 */
export function compareText(comparison: DocumentComparison): string[] {
  return [
    ...comparison.pairs.flatMap(({ base, here, result }) => comparisonLines(base.label, here.label, result)),
    ...comparison.notes,
    ...(comparison.pairs.length === 0 ? [] : ['']),
    compareSummary(comparison),
  ];
}
