import { fail, ok, safeToken } from '../errors.ts';
import { NO_TURN, type Turn } from '../parts.ts';
import type { Result } from '../types.ts';

/** 部品の行に書く向きの語 (`r90` `mirror` `+up`)。 */

/** オペアンプの ± の並び。回転では書けない別の鍵なので、回転と併記できる。 */
const SIGNS = ['+up', '+down'] as const;

/** 回転の語 → **時計回り**の角度。`r0` は書かない (向きを書かないのと同じ)。 */
const ROTATIONS: Readonly<Record<string, 90 | 180 | 270>> = { r90: 90, r180: 180, r270: 270 };

const MIRROR = 'mirror';

/**
 * 向きの語。**値ではないもの**の一覧として外からも引く (`edit/field.ts`)。
 * ここに足した語は、値を拾う側でも自動で値から外れる。
 */
export const ORIENTATIONS = [...SIGNS, ...Object.keys(ROTATIONS), MIRROR] as const;

/**
 * 回転の角度 → 語。**0 は空** (向きを書かないのと同じなので、語を消す)。
 * 語と角度の対応を知るのはこのファイルだけにする — 書き換える側 (`edit/turn.ts`)
 * が自前の表を持つと、語を足したときに片方だけ古くなる。
 */
export const rotationWord = (rotate: Turn['rotate']): string =>
  Object.keys(ROTATIONS).find((word) => ROTATIONS[word] === rotate) ?? '';

/** その綴りが回転の語か。 */
export const isRotationWord = (token: string): boolean => Object.hasOwn(ROTATIONS, token);

/** 左右反転の語。 */
export const MIRROR_WORD = MIRROR;

/** 読み取った向き。`turn` が回転と反転、`orientation` が ± の並び。 */
export type Turned = { readonly turn: Turn; readonly orientation: string | null };

export const NO_TURNED: Turned = { turn: NO_TURN, orientation: null };

/**
 * 向きの語を 1 つ読む。語でなければ null (値かもしれない)、
 * **同じ種類を 2 回書いていたら `'twice'`**。
 *
 * 後勝ちで黙らない — `r90 r180` と書いた人がどちらのつもりかは決められない。
 */
export function withTurn(got: Turned, token: string): Turned | 'twice' | null {
  const rotate = Object.hasOwn(ROTATIONS, token) ? ROTATIONS[token] : undefined;
  if (rotate !== undefined) {
    return got.turn.rotate === 0 ? { ...got, turn: { ...got.turn, rotate } } : 'twice';
  }
  if (token === MIRROR) {
    return got.turn.mirror ? 'twice' : { ...got, turn: { ...got.turn, mirror: true } };
  }
  if ((SIGNS as readonly string[]).includes(token)) {
    return got.orientation === null ? { ...got, orientation: token } : 'twice';
  }
  return null;
}
export const isTurnWord = (token: string): boolean => withTurn(NO_TURNED, token) !== null;

export const turnTwice = (written: string): string =>
  `${safeToken(written)} に向きが 2 つ書かれています (回転・mirror・± はそれぞれ 1 つまで)`;

/**
 * 向きの語だけの並び (`r90 mirror`) を読む。マップ形式の `turn:` が使う
 * (1 行形式と**同じ語・同じ決まり**にするため、読み方はここ 1 つ)。
 * ± の並びはオペアンプだけのものなので、ここでは読まない。
 */
export function readTurnWords(written: string, tokens: readonly string[], line: number): Result<Turn> {
  let turned: Turned = NO_TURNED;
  for (const token of tokens) {
    const next = withTurn(turned, token);
    if (next === 'twice') return fail(turnTwice(written), line);
    if (next === null || next.orientation !== null) {
      return fail(`向き ${safeToken(token)} は読めません (${[...Object.keys(ROTATIONS), MIRROR].join(' / ')})`, line, token);
    }
    turned = next;
  }
  return ok(turned.turn);
}
