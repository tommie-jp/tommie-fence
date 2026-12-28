import { safeToken } from '../errors.ts';
import { GIVEN_LIMITS, readGivenModel } from './givenModel.ts';
import type { GivenModel } from './givenModel.ts';
import { isSubcktText, readGivenSubckt } from './givenSubckt.ts';
import type { GivenSubckt } from './givenSubckt.ts';

/** 渡されたモデルを全部読む。1 つでも読めなければ、その名前と理由を言う。 */
export function readGivenModels(given: Readonly<Record<string, string>>, celsius?: number): { readonly models: readonly GivenModel[]; readonly subckts: readonly GivenSubckt[]; readonly problems: readonly string[] } {
  const entries = Object.entries(given);
  if (entries.length > GIVEN_LIMITS.models) return { models: [], subckts: [], problems: [`models: モデルが多すぎます (${GIVEN_LIMITS.models} 個まで)`] };
  const read = entries.filter(([, text]) => !isSubcktText(text)).map(([name, text]) => ({ name, result: readGivenModel(name, text) }));
  const subckts = entries.filter(([, text]) => isSubcktText(text)).map(([name, text]) => ({ name, result: readGivenSubckt(name, text, celsius) }));
  return {
    models: read.flatMap(({ result }) => (result.ok ? [result.model] : [])),
    subckts: subckts.flatMap(({ result }) => (result.ok ? [result.subckt] : [])),
    problems: [...read, ...subckts].flatMap(({ name, result }) => (result.ok ? [] : [`models の ${safeToken(name)}: ${result.message}`])),
  };
}
