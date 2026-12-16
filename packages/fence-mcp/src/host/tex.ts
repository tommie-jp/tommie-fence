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
 * 打ち切り (タイムアウト) は置かない。待つのをやめても WASM は動き続けるので、次の 1 枚と混ざる。
 */
export type TexQueue = (tex: string) => Promise<RenderOutcome>;

const DEFAULT_LIMIT = 100;

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function createTexQueue(render: TexRenderer, limit = DEFAULT_LIMIT): TexQueue {
  const kept = new Map<string, string>();
  let chain: Promise<unknown> = Promise.resolve();

  const draw = async (tex: string): Promise<RenderOutcome> => {
    const hash = createHash('sha256').update(tex).digest('hex');
    const known = kept.get(hash);
    if (known !== undefined) {
      // 使った図を新しい側へ置き直す (Map は入れた順に並ぶ。古い側から落とす)。
      kept.delete(hash);
      kept.set(hash, known);
      return { ok: true, svg: known };
    }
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
    const turn = chain.then(() => draw(tex));
    chain = turn.catch(() => undefined);
    return turn;
  };
}
