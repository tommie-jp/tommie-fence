import type { PartSpec } from '../types.ts';
import { formatAddress } from './address.ts';

/**
 * 部品を**配線の端としてどう書くか**。2 端子の部品は `RA.1` `RA.2`、1 端子の記号は置いた番地で指す。
 * 部品の名前だけを書いた人 (`RA` `G1`) には、書き替える綴りそのものを返す (部品の行を見に戻らせない)。
 */
export function endsHint(part: PartSpec): string {
  if (part.kind === 'two-terminal') return `端は ${part.id}.1 か ${part.id}.2 で指します (番地なら ${formatAddress(part.from)} か ${formatAddress(part.to)})`;
  if (part.kind === 'one-terminal') return `置いた番地で指します: ${formatAddress(part.at)}`;
  return `ピンの名前を付けて指します: ${part.id}.ピンの名前`;
}
