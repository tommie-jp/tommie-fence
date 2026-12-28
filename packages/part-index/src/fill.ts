import { statSync } from 'node:fs';
import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { CardTable, KicadSymbolText } from 'fence-kit';
import { indexPath, openIndex, takeFromIndex } from './node.ts';
import type { KicadIndex } from './node.ts';
import { kicadRefsIn } from './refs.ts';

/**
 * 本文が使う KiCad の記号のうち、内蔵にも手元の写しにも無い物を、索引の元のライブラリから取り出して表に足す
 * (52 の docs/197 の段 C4)。**コアは索引を知らない** — 足した表を渡すのは宿主 (CLI・VS Code・MCP) の仕事。
 *
 * 足した記号は、その機械でだけ描ける。宿主は `kicadDrawnNote` を出して、文書に残すなら写すように言う。
 */

/** 1 つの文書のために取り出す記号の数。 */
export const MAX_FILLED = 40;

export type KicadFilled = {
  /** 記号を足した表。足す物が無ければ、渡された表そのまま。 */
  readonly cards: CardTable | undefined;
  /** ライブラリから読んだ記号の参照 (`ライブラリ/記号`)。 */
  readonly drawn: readonly string[];
  /** 取り出せなかった記号と理由。 */
  readonly failed: readonly { readonly ref: string; readonly error: string }[];
};

/** 本文にあって、内蔵にも渡された表にも無い記号の参照。 */
export const kicadRefsMissing = (text: string, cards: CardTable | undefined): readonly string[] =>
  kicadRefsIn(text).filter((ref) => !Object.hasOwn(cards?.kicad ?? {}, ref));

/** `symbols` を表に足す。**手元の写しが先** (同じ参照なら、利用者が写した物を使う)。 */
function withSymbols(cards: CardTable | undefined, symbols: Readonly<Record<string, KicadSymbolText>>): CardTable {
  const base = cards ?? EMPTY_CARD_TABLE;
  return { ...base, kicad: { ...symbols, ...base.kicad } };
}

/** 記号 1 つぶんの字 (`extends` の親も一緒)。 */
type Taken = Readonly<Record<string, KicadSymbolText>>;

/** `refs` のうち索引にある物を取り出す。無い物は結果に入らない。 */
function takeEach(index: KicadIndex, refs: readonly string[]): { readonly taken: ReadonlyMap<string, Taken>; readonly failed: KicadFilled['failed'] } {
  const known = refs.filter((ref) => index.has(ref));
  const taken = new Map<string, Taken>();
  const failed: { ref: string; error: string }[] = [];
  takeFromIndex(index, known).forEach((one, at) => {
    const ref = known[at] ?? '';
    if (!one.ok) {
      failed.push({ ref, error: one.error });
      return;
    }
    taken.set(ref, Object.fromEntries(one.files.map((file) => [`${one.library}/${file.name}`, { text: file.text }])));
  });
  return { taken, failed };
}

/** 開いた索引から、`refs` (多くて `most` 個) を取り出して表に足す。 */
export function fillFromIndex(index: KicadIndex, refs: readonly string[], cards: CardTable | undefined, most = MAX_FILLED): KicadFilled {
  const { taken, failed } = takeEach(index, refs.filter((ref) => index.has(ref)).slice(0, most));
  if (taken.size === 0) return { cards, drawn: [], failed };
  return { cards: withSymbols(cards, Object.assign({}, ...taken.values()) as Taken), drawn: [...taken.keys()], failed };
}

/** ライブラリから読んで描いた、という知らせ。`where` は読んだ所 (「この機械の KiCad のライブラリ」など)。 */
export const kicadDrawnNote = (refs: readonly string[], where = 'この機械の KiCad のライブラリ'): string =>
  `お知らせ: ${refs.join('・')} は、${where}から読みました。文書に残すなら .tommie-fence/kicad/ に写します`
  + ' (写さないと、KiCad の索引の無い所では描けません): VS Code の命令「KiCad の記号を探して挿入」か、part-card vendor-kicad';

export type KicadFiller = (text: string, cards: CardTable | undefined) => KicadFilled & {
  /** 索引を読めなかった理由 (あるのに開けないとき)。無ければ null。 */
  readonly problem: string | null;
};

const SAME = { drawn: [], failed: [], problem: null } as const;

/**
 * 利用者の索引 (`part-card kicad-fetch` などで作った物) から足す口を作る。CLI と VS Code が使う。
 *
 * - **索引が無ければ何もしない** (今までどおり、内蔵と手元の写しだけで描く)。探せない Node でも同じ
 * - **取り出した記号は覚えておく。** 索引の元が圧縮ファイルだと、取り出すたびに全体を開く (0.3 秒・約 400 MB)。
 *   プレビューは打つたびに描き直すので、同じ記号は 2 度取り出さない。索引に無かった参照も覚える
 * - 索引が作り直されたら (ファイルの時刻か大きさが変わったら)、覚えた物を捨てる
 */
export function createKicadFiller(options: { readonly cache?: string; readonly most?: number } = {}): KicadFiller {
  const { cache, most = MAX_FILLED } = options;
  const path = cache === undefined ? indexPath() : indexPath(cache);
  /** 取り出した記号。索引に無かった参照は null。 */
  const known = new Map<string, Taken | null>();
  let stamp = '';

  return (text, cards) => {
    const wanted = kicadRefsMissing(text, cards);
    if (wanted.length === 0) return { cards, ...SAME };
    const info = statSync(path, { throwIfNoEntry: false });
    if (info === undefined) return { cards, ...SAME };
    const now = `${info.mtimeMs}:${info.size}`;
    if (now !== stamp) {
      known.clear();
      stamp = now;
    }

    const failed: { ref: string; error: string }[] = [];
    const unknown = wanted.filter((ref) => !known.has(ref));
    if (unknown.length > 0) {
      let index: KicadIndex | null = null;
      try {
        index = cache === undefined ? openIndex() : openIndex(cache);
        if (index === null) return { cards, ...SAME };
        const taken = takeEach(index, unknown);
        failed.push(...taken.failed);
        const refused = new Set(taken.failed.map(({ ref }) => ref));
        // 取り出しに失敗した参照は覚えない (次に直っているかもしれない)。
        for (const ref of unknown) if (!refused.has(ref)) known.set(ref, taken.taken.get(ref) ?? null);
      } catch (error) {
        return { cards, drawn: [], failed: [], problem: error instanceof Error ? error.message : String(error) };
      } finally {
        index?.close();
      }
    }

    const drawn = wanted.filter((ref) => (known.get(ref) ?? null) !== null).slice(0, most);
    if (drawn.length === 0) return { cards, drawn, failed, problem: null };
    return { cards: withSymbols(cards, Object.assign({}, ...drawn.map((ref) => known.get(ref))) as Taken), drawn, failed, problem: null };
  };
}

/**
 * CLI のための口。足した表を返し、言うこと (読んだ記号・取り出せなかった記号・索引を読めない理由) は `report` に 1 行ずつ渡す。
 * **同じことは 1 度だけ言う** (図ごとに繰り返さない)。
 */
export function createReportingFiller(
  report: (line: string) => void, options: { readonly cache?: string; readonly most?: number } = {},
): (text: string, cards: CardTable | undefined) => CardTable | undefined {
  const fill = createKicadFiller(options);
  const said = new Set<string>();
  const once = (line: string): void => {
    if (said.has(line)) return;
    said.add(line);
    report(line);
  };
  return (text, cards) => {
    const { cards: filled, drawn, failed, problem } = fill(text, cards);
    if (problem !== null) once(`お知らせ: ${problem}`);
    for (const { ref, error } of failed) once(`お知らせ: ${ref}: ${error}`);
    const fresh = drawn.filter((ref) => !said.has(ref));
    for (const ref of fresh) said.add(ref);
    if (fresh.length > 0) report(kicadDrawnNote(fresh));
    return filled;
  };
}
