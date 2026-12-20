import { scenesOfCircuit } from 'circuit-fence/src/core';
import { checkScene } from 'fence-check';
import type { CardTable } from 'fence-kit';

/**
 * 回路図の、**字どうしの重なりと、つながって読める並び** (部品の名前と値)。
 *
 * 部品の値のすぐ隣に次の部品の名前が来ると、図では 1 つの語に読める (`240 µH` と `VC1` が `240 µHVC1`)。
 * ネットリストは合っているので、確かめた結果には何も出ず、**図を見られない相手 (画像が届かないクライアントの AI) は
 * 気づけない**。fence-check の `caption` (重なり) と `caption-gap` (間が語の間より狭い) のうち、字どうしの組だけを
 * `lone` と同じく**事実として**並べる (`ok` もまとめの件数も変えない)。崩れの検査の全部は `fence_check` の `layout`。
 *
 * 見られるのは、自前の描き手が描ける回路図だけ (TeX に任せる図は字の置き場が分からない)。字の幅は字送りの表からの
 * 見積もりなので、読み手の字体で 1 px ほど変わる。
 */

const CAPTION = /^(caption|value):(.+)$/s;

/** `value:L1` → 「L1 の値」、`caption:VC1` → 「VC1 の名前」。字でない相手 (部品の胴・線) は null。 */
function spoken(name: string): string | null {
  const matched = CAPTION.exec(name);
  return matched === null ? null : `${matched[2]} の${matched[1] === 'value' ? '値' : '名前'}`;
}

/** 回路図 1 枚の、重なるかつながって読める字の組 (「L1 の値 と VC1 の名前 (間 0.5px)」)。 */
export function crowdedLabelsOf(source: string, cards?: CardTable): string[] {
  let scenes: ReturnType<typeof scenesOfCircuit>;
  try {
    scenes = scenesOfCircuit(source, null, cards);
  } catch {
    // 幾何に起こせない図では言わない (読めなかった所は、確かめた段でもう言ってある)。
    return [];
  }
  return scenes.flatMap((scene) => checkScene(scene).flatMap(({ kind, a, b, amount }) => {
    if (kind !== 'caption' && kind !== 'caption-gap') return [];
    const [one, other] = [spoken(a), spoken(b)];
    if (one === null || other === null) return [];
    return [`${one} と ${other} (${kind === 'caption' ? '重なり' : '間'} ${amount}px)`];
  }));
}

const SHOWN = 12;

/** 文面に足す行。 */
export const labelLines = (labels: readonly string[]): string[] => (labels.length === 0 ? [] : [
  `  字が重なるか、つながって読める所が ${labels.length} か所あります (図では 1 つの語に見えます): `
  + `${labels.slice(0, SHOWN).join('、')}${labels.length > SHOWN ? ` ほか ${labels.length - SHOWN} 組` : ''}`,
  '    部品の間を空けます (番地を離すか、style: の pitch を大きくします)。字の幅は見積もりなので、図でも確かめます',
]);
