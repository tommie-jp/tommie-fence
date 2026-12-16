import { createHash } from 'node:crypto';
import type { RenderOutcome, TexRenderer } from 'circuit-fence/queue';

/**
 * circuit の TeX を図にする順番待ち。**必ず 1 枚ずつ**描く — node-tikzjax は書き換え可能な
 * グローバルを持つシングルトンで、同時に 2 枚描くと互いの状態を壊す (circuit-fence の
 * `renderQueue.ts` と同じ理由)。
 *
 * 描けた図は TeX のハッシュで覚えておく (同じ TeX なら同じ SVG)。AI は 1 か所直しては
 * 描き直すので、直していない図をもう一度 TeX に通さない。**落ちた図は覚えない** —
 * 読み込みに失敗しただけのこともあり、次に呼ばれたらもう一度試す。
 *
 * 打ち切り (タイムアウト) は**ここには**置かない。待つのをやめても WASM は動き続けるので、次の 1 枚と混ざる。
 * 打ち切るなら、TeX を別のスレッドで回してスレッドごと止める (`texWorker.ts`。公開版が使う)。
 *
 * `maxWaiting` を渡すと、順番待ちがその数に達しているあいだは新しい図を断る (公開版が使う)。
 * 待ち行列に上限が無いと、描くのが追いつかないときに待ち時間が際限なく延びる。
 */
export type TexQueue = (tex: string) => Promise<RenderOutcome>;

export type TexQueueOptions = {
  /** 覚えておく図の枚数。 */
  readonly limit?: number;
  /** 順番を待てる図の枚数 (描いている 1 枚は数えない)。省けば上限なし。 */
  readonly maxWaiting?: number;
};

const DEFAULT_LIMIT = 100;

export const BUSY_MESSAGE = '図を描く順番待ちが混んでいます。少し置いてから、もう一度呼んでください';

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const hashOf = (tex: string): string => createHash('sha256').update(tex).digest('hex');

export function createTexQueue(render: TexRenderer, { limit = DEFAULT_LIMIT, maxWaiting = Infinity }: TexQueueOptions = {}): TexQueue {
  const kept = new Map<string, string>();
  let chain: Promise<unknown> = Promise.resolve();
  /** 描いている 1 枚と、その後ろで待っている図の数。 */
  let pending = 0;

  /** 覚えている図。使った図を新しい側へ置き直す (Map は入れた順に並ぶ。古い側から落とす)。 */
  const recall = (hash: string): RenderOutcome | null => {
    const known = kept.get(hash);
    if (known === undefined) return null;
    kept.delete(hash);
    kept.set(hash, known);
    return { ok: true, svg: known };
  };

  const draw = async (tex: string, hash: string): Promise<RenderOutcome> => {
    // 待っているあいだに、同じ図を前の人が描き終えていることがある。
    const known = recall(hash);
    if (known !== null) return known;
    let outcome: RenderOutcome;
    try {
      outcome = await render(tex);
    } catch (error) {
      outcome = { ok: false, kind: 'message', message: `TeX を動かせませんでした: ${reason(error)}` };
    }
    if (outcome.ok) {
      kept.set(hash, outcome.svg);
      while (kept.size > limit) {
        const oldest = kept.keys().next();
        if (oldest.done === true) break;
        kept.delete(oldest.value);
      }
    }
    return outcome;
  };

  return (tex) => {
    const hash = hashOf(tex);
    // 覚えている図は、混んでいても待たせずに返す。
    const known = recall(hash);
    if (known !== null) return Promise.resolve(known);
    if (pending > maxWaiting) return Promise.resolve({ ok: false, kind: 'message', message: BUSY_MESSAGE });
    pending += 1;
    const turn = chain.then(() => draw(tex, hash)).finally(() => {
      pending -= 1;
    });
    chain = turn.catch(() => undefined);
    return turn;
  };
}
