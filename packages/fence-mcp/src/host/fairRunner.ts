import { BUSY_MESSAGE } from '../core/simulate.ts';
import type { ToolRunner } from './toolThread.ts';

/**
 * 計算 (`fence_simulate`) の順番待ちを、相手 1 人に埋めさせない。計算は全員で同時に 1 本しか回らず、1 本が長いと 10 秒かかる。
 * ほかの道具はそのまま通す。
 */
export function createFairRunner(run: ToolRunner, perClient: number): (who: string) => ToolRunner {
  const running = new Map<string, number>();
  return (who) => async (name, args, lang) => {
    if (name !== 'fence_simulate') return run(name, args, lang);
    const mine = running.get(who) ?? 0;
    if (mine >= perClient) return { content: [{ type: 'text', text: BUSY_MESSAGE }], isError: true };
    running.set(who, mine + 1);
    try {
      return await run(name, args, lang);
    } finally {
      const left = (running.get(who) ?? 1) - 1;
      if (left === 0) running.delete(who);
      else running.set(who, left);
    }
  };
}
