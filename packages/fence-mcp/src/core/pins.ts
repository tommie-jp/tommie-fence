import { wiringsOfBreadboard } from 'breadboard-fence/src/core';
import { pinCellsOf } from 'circuit-fence/src/core';
import type { PartPinCells, PinCell } from 'circuit-fence/src/core';
import type { CardTable } from 'fence-kit';
import { partsOfPerfboard } from 'perfboard-fence/src/core';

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

/**
 * ブレッドボードの、溝をまたぐ IC の**ピンの穴**。番号は下の左から右、上の右から左へ回るので、AI は VCC と GND の列を
 * 取り違える (ベンチマークの 555 の題で、1 番と 8 番を同じ列に見て電源を短絡させた)。読めない行のある図は空。
 */
export const holeRowsOf = (source: string, cards?: CardTable): PinRow[] =>
  wiringsOfBreadboard(source, cards === undefined ? {} : { cards }).flatMap(({ parts }) => parts
    .filter(({ kind }) => kind === 'dip')
    .map(({ id, pins }) => ({
      part: id,
      at: pins.at(-1)?.hole ?? '',
      pins: pins.flatMap(({ name, hole }, index): PinCell[] => (hole === null ? [] : [{
        name,
        number: name === String(index + 1) ? null : String(index + 1),
        side: /[a-e]\d+$/.test(hole) ? 'top' : 'bottom',
        at: hole,
        exact: true,
      }])),
    })));

/** ユニバーサル基板の DIP の IC のピンの穴。上の行と下の行は、回していない置き方で分ける (番号の後ろ半分が上)。 */
export const perfHoleRowsOf = (source: string, cards?: CardTable): PinRow[] =>
  partsOfPerfboard(source, cards === undefined ? {} : { cards }).filter(({ type }) => /^dip\d+$/.test(type)).map(({ id, pins }) => ({
    part: id,
    at: pins.at(-1)?.hole ?? '',
    pins: pins.map(({ name, hole }, index): PinCell => ({
      name, number: name === String(index + 1) ? null : String(index + 1), side: index < pins.length / 2 ? 'bottom' : 'top', at: hole, exact: true,
    })),
  }));

/** 「VCC(8) e12」を、上の行と下の行に分けて左から並べる。 */
export function holesLine({ pins }: PinRow): string {
  const column = ({ at }: PinCell): number => Number(/\d+$/.exec(at)?.[0]);
  const row = (side: 'top' | 'bottom'): string => pins.filter((pin) => pin.side === side)
    .sort((a, b) => column(a) - column(b)).map(spoken).join('、');
  return `上の行 ${row('top')} / 下の行 ${row('bottom')}`;
}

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

const BREADBOARD_HOLES = '同じ列でも、上の a〜e 行と下の f〜j 行はつながっていない。上のピンへは a〜d 行、下のピンへは g〜j 行の同じ列に挿す';
/** ユニバーサル基板の図に添える一言。 */
export const PERFBOARD_HOLES = '線の端には、このピンの穴を書く';

/** 文面に足す行 (ブレッドボード図と、ユニバーサル基板の図)。 */
export const holeLines = (rows: readonly PinRow[], hint = BREADBOARD_HOLES): string[] => (rows.length === 0 ? [] : [
  `  IC のピンの穴 (${hint}):`,
  ...rows.slice(0, SHOWN).map((row) => `    ${row.part}: ${holesLine(row)}`),
  ...(rows.length > SHOWN ? [`    …ほか ${rows.length - SHOWN} 個の部品は省きました`] : []),
]);

/** 文面に足す行 (回路図)。 */
export const pinLines = (rows: readonly PinRow[]): string[] => (rows.length === 0 ? [] : [
  '  ピンの番地 (列,行。左右のピンは同じ行、上下のピンは同じ列の番地から -- でまっすぐ届く。「約」は丸めた値なので -| か |- で引く):',
  ...rows.slice(0, SHOWN).map(partLine),
  ...(rows.length > SHOWN ? [`    …ほか ${rows.length - SHOWN} 個の部品は省きました`] : []),
]);
