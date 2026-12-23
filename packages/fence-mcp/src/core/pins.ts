import { pinCellsOf } from 'circuit-fence/src/core';
import type { PartPinCells, PinCell } from 'circuit-fence/src/core';
import type { CardTable } from 'fence-kit';

/**
 * 回路図の、IC・トランジスタなどの**ピンの番地**。
 *
 * 箱の幅は種類・ピンの名前・`pitch` で変わるので、書いただけではピンがどの番地に来るか分からない。
 * 言わないと、AI は 1 ピンずつ試しに描いて画像から読み取ろうとする (ベンチマークの 555 の題で、試し描きを 8 回して
 * 時間切れになった)。`labels` `lone` と同じく**事実として**並べる (`ok` もお知らせの数も変えない)。
 */

export type PinRow = {
  readonly part: string;
  readonly at: string;
  readonly pins: readonly PinCell[];
};

const rowOf = ({ id, at, pins }: PartPinCells): PinRow => ({ part: id, at, pins });

export const pinRowsOf = (source: string, cards?: CardTable): PinRow[] => pinCellsOf(source, cards).map(rowOf);

const SIDES = { left: '左', right: '右', top: '上', bottom: '下' } as const;

/** 文面に並べる部品の数。越えた分は構造化した結果 (`figures[].pins`) にある。 */
const SHOWN = 20;

/** 「OUT(3) 6,4」。丸めた番地には「約」を付ける。 */
const spoken = ({ name, number, at, exact }: PinCell): string =>
  `${name}${number === null ? '' : `(${number})`} ${exact ? '' : '約'}${at}`;

function partLine({ part, at, pins }: PinRow): string {
  const sides = (Object.keys(SIDES) as (keyof typeof SIDES)[]).flatMap((side) => {
    const here = pins.filter((pin) => pin.side === side);
    return here.length === 0 ? [] : [`${SIDES[side]} ${here.map(spoken).join('、')}`];
  });
  return `    ${part} (${at}): ${sides.join(' / ')}`;
}

/** 文面に足す行。 */
export const pinLines = (rows: readonly PinRow[]): string[] => (rows.length === 0 ? [] : [
  '  ピンの番地 (列,行。左右のピンは同じ行、上下のピンは同じ列の番地から -- でまっすぐ届く。「約」は丸めた値なので -| か |- で引く):',
  ...rows.slice(0, SHOWN).map(partLine),
  ...(rows.length > SHOWN ? [`    …ほか ${rows.length - SHOWN} 個の部品は省きました`] : []),
]);
