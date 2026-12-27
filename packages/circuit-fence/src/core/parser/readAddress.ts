import { fail, ok, safeToken } from '../errors.ts';
import { LIMITS } from '../limits.ts';
import { ADDRESS_RANGE, addressHint, oldSpellingHint, parseAddress } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import type { Result } from '../types.ts';

/**
 * 番地に付けた名前 (`points:`) の表。番地が書ける場所ならどこでも引く。
 * 名前が無いフェンスでは空の表が渡る (呼ぶ側で場合分けしない)。
 */
export type Points = ReadonlyMap<string, Address>;

export const NO_POINTS: Points = new Map();

/**
 * 番地を読む。**名前を先に引き、無ければ番地として読む**。
 * 名前には番地の形を許していない (parseFence) ので、どちらとも読める字はない。
 */
export const readAddress = (token: string, line: number, points: Points = NO_POINTS): Result<Address> => {
  const named = points.get(token);
  if (named !== undefined) return ok(named);

  const address = parseAddress(token);
  if (address !== null) return ok(address);

  return fail(addressProblem(token, points), line, token);
};

/**
 * 番地の書き方。案内の末尾に添える。**数で書く** (`x,y` = 列, 行、1 始まり)。
 * 値の欄と違って `,` を含むので、YAML のフロー形式では引用符で囲む。
 */
export const ADDRESS_FORM = `x,y = 列,行 で ${ADDRESS_RANGE}。交点の間は小数 ${LIMITS.addressDecimals} 桁まで (2.5,1.25)`;

/**
 * 番地として読めなかった綴りへの返事。**近い書き間違いには直せる形を先に返す**
 * (`2.50,1` → `2.5,1`)。**旧い綴り (`a1f5`) は読まずに、直した綴りを返す**
 * (`a1f5 は旧い綴りです。1.5,1.5 と書きます`)。番地の形ですらないなら、書ける範囲を添える。
 */
export function addressProblem(token: string, points: Points): string {
  // 旧綴りの案内は書かれた綴りで始まる 1 文 (綴りは英数字と `._` だけなので、そのまま帯に出せる)。
  const old = oldSpellingHint(token);
  if (old !== null) return old.startsWith(token) ? old : `${safeToken(token)} は番地の形ではありません (${old})`;

  const near = addressHint(token);
  if (near !== null) return `${safeToken(token)} は番地の形ではありません (${near})`;

  // 名前のつもりで書かれた可能性がある。名前を 1 つでも書いてある図では、
  // そちらの案内も添える。
  const hint = points.size === 0 ? ADDRESS_FORM : `${ADDRESS_FORM}。points: に書いた名前でもありません`;
  return `${safeToken(token)} は番地の形ではありません (${hint})`;
}

/**
 * 番地のつもりで書かれた語か。**数字で始まり `,` を含む語は番地**
 * (ピン `U1.5` は英字で始まり、値 `4.7k` は `,` を含まない)。
 * 番地として読めなくても、ピンと読み違えずに番地の案内を返すために使う
 * (`2.555,1` を「部品 2 の 555,1 番ピン」と読まない)。
 */
export const looksLikeAddress = (token: string): boolean => /^[0-9]/.test(token) && token.includes(',');
