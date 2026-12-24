import { oldSpellingHint } from '../model/address.ts';

/**
 * 部品 ID とピンの名前。**最初の点で分ける** — ID に点は書けないが、ピンの名前には点が入る
 * (マイコンの `P1.0`、KiCad の `R2.1`)。
 */
const PIN_REFERENCE = /^([\w-]+)\.(\S+)$/;

/** `U1.out` `Q1.B` `U1.P1.0` の形を読む。ピンの形でなければ null。 */
export function readPinReference(written: string): { readonly part: string; readonly pin: string } | null {
  const [, part = '', pin = ''] = PIN_REFERENCE.exec(written) ?? [];
  if (part === '') return null;
  // 旧い番地の綴り (`a.5_1.5`) は点を 2 つ含む。ピンと読むと、書き直した綴りを案内できない。
  return pin.includes('.') && oldSpellingHint(written) !== null ? null : { part, pin };
}
