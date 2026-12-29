import { BUSY_MESSAGE } from '../core/simulate.ts';
import type { ToolResult } from '../tools.ts';
import type { ToolRunner } from './toolThread.ts';

/**
 * 道具の順番待ちを、相手 1 人に埋めさせない。
 *
 * 道具は 1 本のスレッドで順に動く。重い確かめ (`fence_check`) は 1 件で 2 秒ほど CPU を使うので、1 人がまとめて
 * 何十件も送ると、その間ほかの全員が待たされる。相手 1 人が同時に頼める数を切り、越えた分は待たせずに断る
 * (まとめて送る要求も、中の 1 つずつを数える)。計算 (`fence_simulate`) は 1 本が 10 秒かかりうるので、さらに少なく切る。
 */
export type FairLimits = {
  /** 相手 1 人が同時に頼める道具の数 (計算も数える)。 */
  readonly tools: number;
  /** そのうち、計算 (`fence_simulate`) の数。 */
  readonly simulate: number;
};

export const CLIENT_BUSY_MESSAGE = '同時に頼める呼び出しの数を越えました。前の呼び出しの返事を待ってから、もう一度呼んでください';

const refuse = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

/** 相手ごとの、今抱えている数。0 になった相手は忘れる (表を相手の数だけ伸ばさない)。 */
function createCounter(): { readonly of: (who: string) => number; readonly take: (who: string) => void; readonly give: (who: string) => void } {
  const held = new Map<string, number>();
  return {
    of: (who) => held.get(who) ?? 0,
    take: (who) => {
      held.set(who, (held.get(who) ?? 0) + 1);
    },
    give: (who) => {
      const left = (held.get(who) ?? 1) - 1;
      if (left <= 0) held.delete(who);
      else held.set(who, left);
    },
  };
}

export function createFairRunner(run: ToolRunner, limits: FairLimits): (who: string) => ToolRunner {
  const calling = createCounter();
  const simulating = createCounter();
  return (who) => async (name, args, lang, caller) => {
    const simulates = name === 'fence_simulate';
    if (simulates && simulating.of(who) >= limits.simulate) return refuse(BUSY_MESSAGE);
    if (calling.of(who) >= limits.tools) return refuse(CLIENT_BUSY_MESSAGE);
    calling.take(who);
    if (simulates) simulating.take(who);
    try {
      return await run(name, args, lang, caller);
    } finally {
      calling.give(who);
      if (simulates) simulating.give(who);
    }
  };
}
