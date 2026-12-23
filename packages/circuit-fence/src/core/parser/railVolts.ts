import { safeToken } from '../errors.ts';

/**
 * 電源レールの電圧の字。`5V` `3.3V` を読む。単位の無い数 (`5`) は、書き手が
 * 電圧のつもりか分からないので断る (文法の方針 1)。向きの語などは電圧ではないので null。
 */
export function readRailVolts(
  token: string | undefined,
): { ok: true; value: string } | { ok: false; message: (written: string) => string } | null {
  if (token === undefined) return null;
  const withUnit = /^(\d+(?:\.\d+)?)V$/.exec(token);
  if (withUnit) return { ok: true, value: withUnit[1] as string };
  if (/^\d+(?:\.\d+)?$/.test(token)) {
    return { ok: false, message: (written) => `${safeToken(written)} の電圧には単位 V を付けます (${safeToken(token)}V)` };
  }
  return null;
}

/**
 * 符号を付けた電圧 (`+5V` `-5V`) への断り。符号は記号の種類 (`vcc` / `vee`) が決めるので受けず、
 * 書き手の意図した図になる 1 行を言う。符号が無ければ null。
 */
export function signedVoltsMessage(
  rail: 'vcc' | 'vee',
  written: string,
  at: string,
  token: string | undefined,
): string | null {
  const signed = /^([+\-−])(\d+(?:\.\d+)?)V?$/.exec(token ?? '');
  if (signed === null) return null;
  const wanted = signed[1] === '+' ? 'vcc' : 'vee';
  const sign = wanted === 'vcc' ? '+' : '−';
  const example = `(\`${wanted} ${safeToken(at)} ${signed[2]}V\`。図には ${sign}${signed[2]}V と出ます)`;
  return wanted === rail
    ? `${safeToken(written)} の電圧は符号を付けずに書きます ${example}`
    : `${wanted === 'vee' ? '負' : '正'}の電源は ${wanted} で書きます ${example}`;
}
