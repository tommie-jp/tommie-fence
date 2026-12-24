import { safeToken } from '../errors.ts';
import type { MultiTerminalPart, PartSpec, TwoTerminalPart } from '../types.ts';
import type { GivenModel } from './givenModel.ts';
import { KIND_OF, LED_COLORS, STANDARD, modelOf, zenerVolts } from './models.ts';
import type { SpiceModel } from './models.ts';
import type { SpiceSetting } from './spec.ts';

/** 書き出しの入れ物のうち、ここで使う分 (`deck.ts` の `Deck`)。 */
export type ModelDeck = {
  refuse(part: PartSpec, message: string): void;
  assume(message: string, line?: number | null): void;
  model(name: string, model: SpiceModel): string;
  /** 渡されたモデルを名前で引く。使った印も付ける。 */
  given(name: string): GivenModel | null;
  givenName(model: GivenModel): string;
};

/** 部品のモデルを決めて、その名前を返す。順は、渡されたモデル → 表のモデル → 種類ごとの標準。 */
export function modelNameOf(deck: ModelDeck, part: TwoTerminalPart | MultiTerminalPart, setting: SpiceSetting): string | null {
  const wanted = KIND_OF[part.type];
  const written = setting.model ?? part.value;
  const given = written === null ? null : deck.given(written);
  if (given !== null) {
    if (given.fits !== wanted) {
      deck.refuse(part, `models の ${safeToken(given.name)} は ${given.kind}${given.kind === 'VDMOS' ? ` (${given.fits} の向き)` : ''} のモデルで、記号と合いません`);
      return null;
    }
    const dropped = given.dropped.length === 0 ? '' : `。計算に使わない鍵は落としました: ${given.dropped.map(safeToken).join(' / ')}`;
    deck.assume(`${part.id} は、渡された ${safeToken(given.name)} のモデルで回します (モデルの利用条件は、渡した人が確かめます${dropped})`, part.line);
    return deck.givenName(given);
  }
  if (part.type === 'zener') {
    const volts = written === null ? null : zenerVolts(written);
    if (volts === null || volts <= 0) {
      deck.refuse(part, `ツェナー電圧が分かりません (値に 5.1V と書くか、spice: に ${part.id}: model=5V1 と書きます)`);
      return null;
    }
    return deck.model(`Z${volts}`, { kind: 'D', params: `IS=1e-14 RS=5 CJO=100p BV=${volts} IBV=5m` });
  }
  const color = part.type === 'led' && written !== null && Object.hasOwn(LED_COLORS, written) ? LED_COLORS[written] : undefined;
  if (color !== undefined) return deck.model(`LED_${written}`, color);
  const found = written === null ? null : modelOf(written);
  if (found !== null && found.model.kind === wanted) return deck.model(found.name, found.model);
  if (found !== null) {
    deck.refuse(part, `${safeToken(written ?? '')} は ${found.model.kind} の型番で、記号と合いません`);
    return null;
  }
  if (setting.model !== undefined) {
    deck.refuse(part, `model=${safeToken(setting.model)} のモデルがありません (fence_simulate なら、models でその名前の .model を渡せます)`);
    return null;
  }
  const standard = STANDARD[part.type];
  if (standard === undefined) return null;
  deck.assume(`${part.id}${written === null ? '' : ` (${safeToken(written)})`} は標準の ${part.type} のモデルで代用します (その型番のモデルはありません)`, part.line);
  return deck.model(`STD_${part.type}`, standard);
}
