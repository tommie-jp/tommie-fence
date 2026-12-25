import type { KicadGraphic, KicadPin } from 'fence-kit';
import type { Turn } from './parts.ts';

/**
 * KiCad の記号のピンと図形を、書かれた向き (`r90` `mirror`) へ回す純関数。
 *
 * **座標は KiCad のまま (mm、y は上向き)、順は「反転してから時計回りに回す」** (`parts.ts` の `Turn`)。
 * 描き手は回したあとの記号をふつうの記号として描くので、字の置き方は向きで変わらない。
 * 字は回しても逆さにしない — 横か、下から上へ読む縦だけ (KiCad と同じ)。
 */

type Point = readonly [number, number];
type Text = Extract<KicadGraphic, { kind: 'text' }>;

/** 時計回りに 90 度回す回数ぶん。`-0` を作らない (`toEqual` と座標の字のため)。 */
export function turnPoint([x, y]: Point, turn: Turn): Point {
  const flipped = turn.mirror ? 0 - x : x;
  if (turn.rotate === 90) return [y, 0 - flipped];
  if (turn.rotate === 180) return [0 - flipped, 0 - y];
  if (turn.rotate === 270) return [0 - y, flipped];
  return [flipped, y];
}

const degrees = (angle: number): number => ((angle % 360) + 360) % 360;

export function turnKicadPin(pin: KicadPin, turn: Turn): KicadPin {
  const [x, y] = turnPoint([pin.x, pin.y], turn);
  return { ...pin, x, y, angle: degrees((turn.mirror ? 180 - pin.angle : pin.angle) - turn.rotate) };
}

/** 字の合わせ方を、合わせる点から字の広がる向き (読む向きに `along`、字の上へ `up`) で見て回す。 */
function turnText(text: Text, turn: Turn): Text {
  const upright = text.angle % 180 === 0;
  const along = text.align === 'left' ? 1 : text.align === 'right' ? -1 : 0;
  const up = text.valign === 'bottom' ? 1 : text.valign === 'top' ? -1 : 0;
  // 縦の字は上へ読むので、字の上は左。
  const [dx, dy] = turnPoint(upright ? [along, up] : [0 - up, along], turn);
  const nowUpright = upright === (turn.rotate % 180 === 0);
  const [nextAlong, nextUp] = nowUpright ? [dx, dy] : [dy, 0 - dx];
  return {
    ...text, at: turnPoint(text.at, turn), angle: nowUpright ? 0 : 90,
    align: nextAlong > 0 ? 'left' : nextAlong < 0 ? 'right' : 'center',
    valign: nextUp > 0 ? 'bottom' : nextUp < 0 ? 'top' : 'center',
  };
}

export function turnKicadGraphic(graphic: KicadGraphic, turn: Turn): KicadGraphic {
  const at = (point: Point): Point => turnPoint(point, turn);
  switch (graphic.kind) {
    case 'text': return turnText(graphic, turn);
    case 'circle': return { ...graphic, centre: at(graphic.centre) };
    case 'rectangle': return { ...graphic, from: at(graphic.from), to: at(graphic.to) };
    case 'arc': return { ...graphic, start: at(graphic.start), mid: at(graphic.mid), end: at(graphic.end) };
    default: return { ...graphic, points: graphic.points.map(at) };
  }
}
