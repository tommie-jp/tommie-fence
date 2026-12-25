// 手元のソースの MCP の道具を、サーバーを立てずに呼ぶ口。
import { fileURLToPath } from 'node:url';
import { collectLibrary } from '../../packages/fence-mcp/src/host/library.ts';
import { toolsOf } from '../../packages/fence-mcp/src/tools.ts';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const library = collectLibrary(ROOT);
const tools = toolsOf({ library, drawers: {} });

/** 道具の名前 (`compare` など) → 呼ぶ関数。 */
export const toolOf = (name) => {
  const found = tools.find((tool) => tool.name === `fence_${name}`);
  if (found === undefined) throw new Error(`fence_${name} という道具はありません`);
  return found.run;
};
export const textOf = ({ content }) => content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');
