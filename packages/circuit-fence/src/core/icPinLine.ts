import { boxPinoutOf } from './icLayouts.ts';
import { icBox, icGeometry, icStepOf } from './tex/icShape.ts';
import type { MultiTerminalPart } from './types.ts';

/**
 * 働きで並べた IC (`ic`) のピンが乗る番地の行か列。左右へ出るピンは行、上下へ出るピンは列が合えば
 * `--` でまっすぐ入る (`pinGrid.ts` の `gridPinLine`・`kicadPart.ts` の `kicadPinSpot` と同じ考え方)。
 * `ic` でない部品と、知らない型番・ピンは null。
 */
export function icPinLine(part: MultiTerminalPart, anchor: string, pitch: number): { readonly axis: 'h' | 'v'; readonly value: number } | null {
  const pinout = boxPinoutOf(part.type, part.value);
  if (pinout === null) return null;
  const { anchors } = icGeometry(icBox(pinout, icStepOf(pitch)));
  const tip = anchors[anchor];
  // 箱の縁 (`bpin`) から先 (`pin`) への向きが、ピンの出る向き。
  const edge = anchors[`b${anchor}`];
  if (tip === undefined || edge === undefined) return null;
  // 箱の中の y は上向き。`ic` は回せない (`model/circuit.ts` が向きを落とす) ので、そのまま足す。
  return Math.abs(tip[0] - edge[0]) > Math.abs(tip[1] - edge[1])
    ? { axis: 'h', value: part.at.row - tip[1] / pitch }
    : { axis: 'v', value: part.at.col + tip[0] / pitch };
}
