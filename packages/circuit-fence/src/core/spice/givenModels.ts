import { safeToken } from '../errors.ts';
import { GIVEN_LIMITS, readGivenModel } from './givenModel.ts';
import type { GivenModel } from './givenModel.ts';
import { isSubcktText, readGivenSubckt } from './givenSubckt.ts';
import type { GivenSubckt } from './givenSubckt.ts';

/** `.subckt` を受けない所 (公開版と CLI) での断り方。 */
const NO_SUBCKT = '.subckt は、ここでは受け取れません (受けるのは、自分の PC で動かす手元版の fence-mcp だけです)。数だけの .model の 1 文なら受け取れます';

/** 渡されたモデルを全部読む。1 つでも読めなければ、その名前と理由を言う。`subcircuits` は `.subckt` も受けるか。 */
export function readGivenModels(given: Readonly<Record<string, string>>, subcircuits = false): { readonly models: readonly GivenModel[]; readonly subckts: readonly GivenSubckt[]; readonly problems: readonly string[] } {
  const entries = Object.entries(given);
  if (entries.length > GIVEN_LIMITS.models) return { models: [], subckts: [], problems: [`models: モデルが多すぎます (${GIVEN_LIMITS.models} 個まで)`] };
  const read = entries.filter(([, text]) => !isSubcktText(text)).map(([name, text]) => ({ name, result: readGivenModel(name, text) }));
  const subckts = entries.filter(([, text]) => isSubcktText(text)).map(([name, text]) => ({ name, result: subcircuits ? readGivenSubckt(name, text) : { ok: false as const, message: NO_SUBCKT } }));
  return {
    models: read.flatMap(({ result }) => (result.ok ? [result.model] : [])),
    subckts: subckts.flatMap(({ result }) => (result.ok ? [result.subckt] : [])),
    problems: [...read, ...subckts].flatMap(({ name, result }) => (result.ok ? [] : [`models の ${safeToken(name)}: ${result.message}`])),
  };
}
