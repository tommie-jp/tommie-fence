import { fenceError, safeToken } from '../errors.ts';
import { endsHint } from '../model/partEnds.ts';
import type { FenceError, PartSpec } from '../types.ts';

/**
 * 番地を書く所に**部品の名前**を書いた誤りの、言い方を直す。
 *
 * 1 行ずつ読む間は、その字が部品の名前だと分からない (`wires:` は `parts:` より先にも書ける) ので、`G1` を旧い綴りの
 * 番地と見て「1,7 と書きます」と、関係の無い所へ直させていた。全部読んだ後で、部品の名前だった分だけ書き替える。
 */
export const explainPartNames = (errors: readonly FenceError[], parts: readonly PartSpec[]): FenceError[] => errors.map((error) => {
  const part = parts.find(({ id }) => id === error.token);
  if (part === undefined || !/は旧い綴りです|は番地の形ではありません/.test(error.message)) return error;
  return fenceError(`${safeToken(part.id)} は部品の名前です。${endsHint(part)}`, error.line, error.related ?? null, part.id);
});
