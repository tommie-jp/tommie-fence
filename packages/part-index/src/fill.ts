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
  /** 記号 (と、無かった参照) を足した表。足す物が無ければ、渡された表そのまま。 */
  readonly cards: CardTable | undefined;
  /** ライブラリから読んだ記号の参照 (`ライブラリ/記号`)。 */
  readonly drawn: readonly string[];
  /** 取り出せなかった記号と理由。 */
  readonly failed: readonly Untaken[];
  /** 索引に無く、元のライブラリからも取り出せない名前 (書き間違いか、今の版に無い名前)。 */
  readonly absent: readonly Untaken[];
};

type Untaken = { readonly ref: string; readonly error: string };

/** 本文にあって、内蔵にも渡された表にも無い記号の参照。 */
export const kicadRefsMissing = (text: string, cards: CardTable | undefined): readonly string[] =>
  kicadRefsIn(text).filter((ref) => !Object.hasOwn(cards?.kicad ?? {}, ref));

/** `symbols` を表に足す。**手元の写しが先** (同じ参照なら、利用者が写した物を使う)。 */
function withSymbols(cards: CardTable | undefined, symbols: Readonly<Record<string, KicadSymbolText>>): CardTable {
  const base = cards ?? EMPTY_CARD_TABLE;
  return { ...base, kicad: { ...symbols, ...base.kicad } };
}

/** 取り出した記号と、ライブラリにも無かった参照を表に足す。足す物が無ければ、渡された表そのまま。 */
function filledTable(cards: CardTable | undefined, symbols: Taken, absent: readonly Untaken[]): CardTable | undefined {
  const some = Object.keys(symbols).length === 0 ? cards : withSymbols(cards, symbols);
  return absent.length === 0 ? some : { ...(some ?? EMPTY_CARD_TABLE), kicadAbsent: absent.map(({ ref }) => ref) };
}

/** 記号 1 つぶんの字 (`extends` の親も一緒)。 */
type Taken = Readonly<Record<string, KicadSymbolText>>;

type Each = {
  readonly taken: ReadonlyMap<string, Taken>;
  /** `taken` のうち、索引に載っている参照 (= 描ける記号)。 */
  readonly indexed: ReadonlySet<string>;
  readonly failed: readonly Untaken[];
  readonly absent: readonly Untaken[];
};

/**
 * `refs` をライブラリから取り出す。**索引に無い名前も取り出してみる** — 索引に載らないのは、描けない記号 (ピンの無い物など) と
 * ライブラリに無い名前の 2 通りで、前の物は字を渡せばコアが「読めません」とわけを言う (渡さないと「写すと描けます」と、できない事を勧める)。
 */
function takeEach(index: KicadIndex, refs: readonly string[]): Each {
  const taken = new Map<string, Taken>();
  const indexed = new Set(refs.filter((ref) => index.has(ref)));
  const failed: Untaken[] = [];
  const absent: Untaken[] = [];
  takeFromIndex(index, refs).forEach((one, at) => {
    const ref = refs[at] ?? '';
    if (!one.ok) {
      (indexed.has(ref) ? failed : absent).push({ ref, error: one.error });
      return;
    }
    taken.set(ref, Object.fromEntries(one.files.map((file) => [`${one.library}/${file.name}`, { text: file.text, from: 'library' as const }])));
  });
  return { taken, indexed, failed, absent };
}

/** 開いた索引から、`refs` (多くて `most` 個) を取り出して表に足す。 */
export function fillFromIndex(index: KicadIndex, refs: readonly string[], cards: CardTable | undefined, most = MAX_FILLED): KicadFilled {
  const { taken, indexed, failed, absent } = takeEach(index, refs.slice(0, most));
  return { cards: filledTable(cards, Object.assign({}, ...taken.values()) as Taken, absent), drawn: [...taken.keys()].filter((ref) => indexed.has(ref)), failed, absent };
}

/** ライブラリから読んで描いた、という知らせ。`where` は読んだ所 (「この機械の KiCad のライブラリ」など)。 */
export const kicadDrawnNote = (refs: readonly string[], where = 'この機械の KiCad のライブラリ'): string =>
  `お知らせ: ${refs.join('・')} は、${where}から読みました。文書に残すなら .tommie-fence/kicad/ に写します`
  + ' (写さないと、KiCad の索引の無い所では描けません): VS Code の命令「KiCad の記号を探して挿入」か、part-card vendor-kicad';

/** 名前が無い、という知らせ。古い名前 (`Device/CP`) で書かれた回路図は多い。 */
export const kicadAbsentNote = ({ ref, error }: Untaken): string =>
  `お知らせ: ${ref} は、この機械の KiCad のライブラリから引けません (${error})。part-card search で探し直します (KiCad の版が上がって、名前が変わった記号かもしれません)`;

export type KicadFiller = (text: string, cards: CardTable | undefined) => KicadFilled & {
  /** 索引を読めなかった理由 (あるのに開けないとき)。無ければ null。 */
  readonly problem: string | null;
};

/** 覚えておく答え。取り出した字 (`isDrawn` は描ける記号か) か、引けなかった理由。 */
type Known = { readonly symbols: Taken; readonly isDrawn: boolean } | { readonly error: string };

const SAME = { drawn: [], failed: [], absent: [], problem: null } as const;

/**
 * 利用者の索引 (`part-card kicad-fetch` などで作った物) から足す口を作る。CLI と VS Code が使う。
 *
 * - **索引が無ければ何もしない** (今までどおり、内蔵と手元の写しだけで描く)。探せない Node でも同じ
 * - **取り出した記号は覚えておく。** 索引の元が圧縮ファイルだと、取り出すたびに全体を開く (0.3 秒・約 400 MB)。
 *   プレビューは打つたびに描き直すので、同じ記号は 2 度取り出さない。引けなかった名前も覚える
 * - 索引が作り直されたら (ファイルの時刻か大きさが変わったら)、覚えた物を捨てる
 */
export function createKicadFiller(options: { readonly cache?: string; readonly most?: number } = {}): KicadFiller {
  const { cache, most = MAX_FILLED } = options;
  const path = cache === undefined ? indexPath() : indexPath(cache);
  const known = new Map<string, Known>();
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

    const failed: Untaken[] = [];
    const unknown = wanted.slice(0, most).filter((ref) => !known.has(ref));
    if (unknown.length > 0) {
      let index: KicadIndex | null = null;
      try {
        index = cache === undefined ? openIndex() : openIndex(cache);
        if (index === null) return { cards, ...SAME };
        const taken = takeEach(index, unknown);
        failed.push(...taken.failed);
        // 索引にあるのに取り出せなかった参照は覚えない (次に直っているかもしれない)。
        for (const [ref, symbols] of taken.taken) known.set(ref, { symbols, isDrawn: taken.indexed.has(ref) });
        for (const { ref, error } of taken.absent) known.set(ref, { error });
      } catch (error) {
        return { cards, ...SAME, problem: error instanceof Error ? error.message : String(error) };
      } finally {
        index?.close();
      }
    }

    const drawn: string[] = [];
    const absent: Untaken[] = [];
    let symbols: Taken = {};
    for (const ref of wanted.slice(0, most)) {
      const one = known.get(ref);
      if (one === undefined) continue;
      if ('error' in one) {
        absent.push({ ref, error: one.error });
        continue;
      }
      if (one.isDrawn) drawn.push(ref);
      symbols = { ...symbols, ...one.symbols };
    }
    return { cards: filledTable(cards, symbols, absent), drawn, failed, absent, problem: null };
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
    const { cards: filled, drawn, failed, absent, problem } = fill(text, cards);
    if (problem !== null) once(`お知らせ: ${problem}`);
    for (const { ref, error } of failed) once(`お知らせ: ${ref}: ${error}`);
    for (const one of absent) once(kicadAbsentNote(one));
    const fresh = drawn.filter((ref) => !said.has(ref));
    for (const ref of fresh) said.add(ref);
    if (fresh.length > 0) report(kicadDrawnNote(fresh));
    return filled;
  };
}
