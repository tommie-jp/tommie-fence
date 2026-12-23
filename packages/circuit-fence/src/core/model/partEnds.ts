import type { PartSpec } from '../types.ts';
import { formatAddress } from './address.ts';

/**
 * 部品を**配線の端としてどう書くか**。2 端子の部品と記号には名前で指せるピンが無く、番地で指す。
 * `RA.2` や `G1` と書いた人には、書き替える番地そのものを返す (部品の行を見に戻らせない)。
 */
export function endsHint(part: PartSpec): string {
  if (part.kind === 'two-terminal') return `端の番地で指します: ${formatAddress(part.from)} か ${formatAddress(part.to)}`;
  if (part.kind === 'one-terminal') return `置いた番地で指します: ${formatAddress(part.at)}`;
  return `ピンの名前を付けて指します: ${part.id}.ピンの名前`;
}
