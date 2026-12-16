import type { Library } from './library.ts';
import { VERSION } from './version.ts';

/**
 * 手元版が起きたときに標準エラーへ書く字。Claude Desktop はこれを MCP のログに残すので、
 * **どの版が動いているか、描き方の流儀 (スキル) が入っているか**がログだけで分かる。
 * どの OS のログの画面でも化けないように、ASCII だけで書く。
 */
export function bannerOf(library: Library, runtime: string): string {
  const skills = [...new Set(Object.values(library).flatMap(({ docs }) => docs.flatMap(({ source }) => source ?? [])))];
  return [
    `fence-mcp ${VERSION} (${runtime})`,
    `fence-mcp drawing skills: ${skills.length === 0 ? 'none' : skills.join(', ')}`,
  ].join('\n');
}
