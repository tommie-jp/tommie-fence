import { REWRITE_REFUSAL, normalizeNewlines } from 'fence-kit';
import type { Edit, Span } from 'fence-kit';
import { fenceError, safeToken } from '../errors.ts';
import { formatAddress, isAddressSpelling, parseAddress } from '../model/address.ts';
import { isSolderable } from '../model/board.ts';
import { parseFence } from '../parser/parseFence.ts';
import type { Address, Board } from '../types.ts';
import { holesLineOf } from './block.ts';
import { diffAfter } from './diff.ts';
import type { MoveResult } from './move.ts';
import { addressTokensOn, locateTokens } from './shared.ts';

/**
 * 節点 (穴 1 つ) を丸ごと動かす。**そこに来ているものが全部付いてくる**ので、
 * 接続は保たれる (部品を動かすほうは 1 つだけ動いて接続が変わる)。
 *
 * `points:` で名前が付いていれば、直すのは**普通はその行き先の 1 行だけ**。
 * ただし同じ穴を生の綴りでも書いていたら、そこも一緒に運ぶ
 * (置いていくと接続が切れて、「丸ごと運ぶ」の約束が破れる)。
 */

/** マップで掴める節点 1 つ。 */
export type NodeRef = {
  readonly address: Address;
  /** `points:` が付けた名前。無ければ null。 */
  readonly name: string | null;
  /** その穴を書いている場所の数。 */
  readonly uses: number;
};

const fail = (message: string, line: number | null): MoveResult =>
  ({ ok: false, error: fenceError(message, line) });

/** 書かれた 1 か所。 */
export type Written = {
  readonly line: number;
  readonly column: number;
  readonly length: number;
  readonly address: Address;
  /** `points:` の名前で書かれているか。名前は行き先を直せば付いてくる。 */
  readonly byName: boolean;
  /** どこに書かれていたか。カーソルの引き当てが行ごとの意味を見るのに使う。 */
  readonly from: 'point' | 'part' | 'wire';
};

export type Doc = {
  readonly written: readonly Written[];
  readonly names: ReadonlyMap<string, Address>;
  readonly board: Board;
  /** 部品ごとの穴 (縮退を見るのに使う)。 */
  readonly parts: readonly { readonly id: string; readonly line: number; readonly holes: readonly Address[]; readonly isLocated: boolean }[];
};

/**
 * 本文の中で穴が書かれている場所を全部集める。
 * **`points:` の行も部品の行も配線の行も同じ形で並ぶ** (掴む先はどれも穴)。
 *
 * `points:` は行番号をモデルが持っているので、本文から引き直す必要が無い
 * (breadboard は持っていないので引き直している — 揃えるならあちらを寄せる)。
 */
export function scan(source: string): Doc {
  const normalized = normalizeNewlines(source);
  const { doc } = parseFence(normalized);

  const lines = normalized.split('\n');
  const names = new Map<string, Address>();
  for (const point of doc.points) {
    const address = parseAddress(point.written, doc.board);
    if (address !== null) names.set(point.name, address);
  }

  const written: Written[] = [];

  for (const point of doc.points) {
    const address = parseAddress(point.written, doc.board);
    const text = point.line === null ? undefined : lines[point.line - 1];
    if (address === null || point.line === null || text === undefined) continue;
    const column = text.lastIndexOf(point.written);
    if (column < 0) continue;
    written.push({
      line: point.line,
      column,
      length: point.written.length,
      address,
      byName: false,
      from: 'point',
    });
  }

  const parts: { id: string; line: number; holes: Address[]; isLocated: boolean }[] = [];
  for (const part of doc.parts) {
    const at = holesLineOf(lines, part);
    if (part.line === null) continue;

    const holes: Address[] = [];
    for (const hole of part.holes) {
      const address = parseAddress(hole, doc.board) ?? names.get(hole) ?? null;
      if (address !== null) holes.push(address);
    }
    if (holes.length !== part.holes.length) continue;
    const located = at === null ? null : locateTokens(at.text, holes, names, doc.board);
    parts.push({ id: part.id, line: part.line, holes, isLocated: located !== null });
    if (at === null || located === null) continue;
    for (const [index, token] of located.tokens.entries()) {
      const address = holes[index];
      if (address === undefined) continue;
      const spelling = at.text.slice(token.column, token.column + token.length);
      written.push({
        line: at.lineNumber,
        column: token.column,
        length: token.length,
        address,
        byName: !isAddressSpelling(spelling),
        from: 'part',
      });
    }
  }

  // **行ごとに 1 度だけ読む。** 1 行に配線が 2 本以上ある (数珠つなぎ・フロー形式) と
  // 配線ごとに行を読み直して、同じ綴りを二重に数えていた (circuit は直してあった)。
  const wireLines = new Set(doc.wires.flatMap((wire) => (wire.line === null ? [] : [wire.line])));
  for (const line of wireLines) {
    const text = lines[line - 1];
    if (text === undefined) continue;
    for (const token of addressTokensOn(text, doc.board, names)) {
      const spelling = text.slice(token.column, token.column + token.length);
      written.push({
        line,
        column: token.column,
        length: token.length,
        address: token.address,
        byName: !isAddressSpelling(spelling),
        from: 'wire',
      });
    }
  }

  return { written, names, board: doc.board, parts };
}

const same = (one: Address, other: Address): boolean => one.row === other.row && one.col === other.col;

/** マップで掴める節点。**何かが書かれている穴だけ**を、読み順に並べる。 */
export function movableNodes(source: string): readonly NodeRef[] {
  const doc = scan(source);

  const byAddress = new Map<string, { address: Address; uses: number }>();
  for (const one of doc.written) {
    const key = formatAddress(one.address, doc.board);
    const found = byAddress.get(key);
    if (found === undefined) byAddress.set(key, { address: one.address, uses: 1 });
    else found.uses += 1;
  }

  const nameOf = new Map<string, string>();
  for (const [name, address] of doc.names) nameOf.set(formatAddress(address, doc.board), name);

  return [...byAddress.values()]
    .sort((a, b) => a.address.row - b.address.row || a.address.col - b.address.col)
    .map(({ address, uses }) => ({ address, name: nameOf.get(formatAddress(address, doc.board)) ?? null, uses }));
}

/** その節点が書かれている場所。エディタで光らせるのに使う。 */
export function nodeSpans(source: string, at: Address): readonly Span[] {
  const doc = scan(source);

  return doc.written
    .filter((one) => same(one.address, at))
    .map((one) => ({ line: one.line, column: one.column, length: one.length }));
}

export function movePoint(source: string, at: Address, to: Address, trial = false): MoveResult {
  const doc = scan(source);

  const here = doc.written.filter((one) => same(one.address, at));
  if (here.length === 0) return fail(`${formatAddress(at, doc.board)} には何も書かれていません`, null);
  if (same(at, to)) return { ok: true, value: { edits: [], diff: { lost: [], gained: [] } } };
  // **半田付けできる所なら通す** — 穴と、`slots:` を書いた基板の縁の銅箔。
  // 節点は配線の端でもあるので、穴だけに限ると銅箔へ寄せられない。
  if (!isSolderable(doc.board, to)) return fail(`${formatAddress(to, doc.board)} は基板の外です`, null);

  // **縮退は断る。** 寄せた先に自分のもう一方のピンがある部品は長さ 0 になり、
  // 図から消えてネットリストでは短絡になる。動かす前に名指して断る。
  for (const part of doc.parts) {
    const moves = part.holes.some((hole) => same(hole, at));
    const lands = part.holes.some((hole) => same(hole, to));
    // **書かれた場所の分からない部品は置いていかない。** 残りだけ動かすと、黙って接続が切れる。
    if (moves && !part.isLocated) return fail(`${safeToken(part.id)}: ${REWRITE_REFUSAL}`, part.line);
    if (moves && lands) {
      return fail(
        `${safeToken(part.id)} のピンが同じ穴に重なります (先に ${safeToken(part.id)} のほうを動かします)`,
        part.line,
      );
    }
  }

  // 名前で書かれた場所は**行き先の 1 行**が動けば付いてくる。生の綴りは運ぶ。
  const written = formatAddress(to, doc.board);
  const edits: Edit[] = here
    .filter((one) => !one.byName)
    .map((one) => ({ line: one.line, column: one.column, length: one.length, text: written }));

  return { ok: true, value: { edits, diff: trial ? { lost: [], gained: [] } : diffAfter(source, edits) } };
}
