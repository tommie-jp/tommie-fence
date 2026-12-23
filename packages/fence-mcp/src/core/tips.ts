import { compileCircuit, looksOfCircuit, scenesOfCircuit } from 'circuit-fence/src/core';
import type { CircuitLooks } from 'circuit-fence/src/core';
import { checkScene } from 'fence-check';
import type { CardTable } from 'fence-kit';

/**
 * 回路図の**見た目の助言**。間の空きすぎ・電池で描いた電源・消し忘れた升目の 3 つ。
 *
 * どれも回路としては正しいので、エラーにも崩れ (重なり・十字) にも出ない。図を目で見ない相手 (画像の届かない AI) は
 * 気づけず、見る相手も描き直しを重ねる。**何をどう書き替えるかまで 1 行で言う** — 言うだけだと、直し方を探して往復が増える。
 * `ok` もお知らせの数も変えない (わざとそう描く図もある)。
 */

/** 部品 1 つあたりの図の広さ (cm²)。これ以上は、線が長く部品と字が小さく見える (ベンチマークの図を目で見て決めた境)。 */
const WIDE_CM2 = 9;
/** 大きい箱は、ピン 3 本で部品 1 つ分の場所を取ると見る。 */
const PINS_PER_PART = 3;
/** 部品が少ない図は、並べ方で広さが大きく変わるので見ない。 */
const FEWEST_PARTS = 3;
/** 勧める 1 マスの長さ (cm)。大きいほうから試す。2 端子の記号が 1.2 cm なので、それより詰めない。 */
const PITCHES = [1.6, 1.4, 1.2] as const;

const areaOf = ({ width, height, parts, boxPins }: CircuitLooks): number =>
  (width * height) / (parts + boxPins.reduce((sum, pins) => sum + pins / PINS_PER_PART - 1, 0));

/** 本文の `pitch` を書き替える。`style: dark` のように 1 行で書いた図は、書き替え方が決まらないので null。 */
export function withPitch(source: string, pitch: number): string | null {
  if (/^\s+pitch:.*$/m.test(source)) return source.replace(/^(\s+pitch:).*$/m, `$1 ${pitch}`);
  if (/^style:\s*(#.*)?$/m.test(source)) return source.replace(/^style:.*$/m, `style:\n  pitch: ${pitch}`);
  return /^style:/m.test(source) ? null : `${source.trimEnd()}\nstyle:\n  pitch: ${pitch}\n`;
}

/** 図の悪い所の数 (読めなかった所・お知らせ・崩れ)。詰めて増えないかを比べる。 */
function faultsOf(source: string, cards: CardTable | undefined): number {
  const { errors, notices } = compileCircuit(source);
  return errors.length + notices.length + scenesOfCircuit(source, cards).reduce((sum, scene) => sum + checkScene(scene).length, 0);
}

function wideTip(source: string, looks: CircuitLooks, cards: CardTable | undefined): string[] {
  const area = areaOf(looks);
  if (looks.parts < FEWEST_PARTS || area < WIDE_CM2) return [];
  const said = `部品の間が空きすぎです (${looks.width.toFixed(0)}×${looks.height.toFixed(0)} cm に部品 ${looks.parts} 個)。`;
  const before = faultsOf(source, cards);
  const safe = PITCHES.filter((pitch) => pitch < looks.pitch).flatMap((pitch) => {
    const tighter = withPitch(source, pitch);
    return tighter !== null && faultsOf(tighter, cards) <= before ? [{ pitch, area: area * (pitch / looks.pitch) ** 2 }] : [];
  });
  const enough = safe.find((one) => one.area < WIDE_CM2);
  const closer = '遠い部品の番地を 1〜2 マス寄せ、電源と GND は使う所のそばに vcc と ground を置いて長い線を減らします';
  if (enough !== undefined) return [`${said}style: に pitch: ${enough.pitch} を書くと詰まります (番地はそのまま。崩れが増えないことは確かめました)`];
  const best = safe.at(-1);
  return [`${said}${best === undefined ? closer : `style: に pitch: ${best.pitch} を書き、${closer}`}`];
}

function supplyTips({ supplies }: CircuitLooks): string[] {
  return supplies.map(({ id, value, plus, minus }) => {
    const volts = /^\d+(\.\d+)?V?$/.test(value) ? ` ${value.replace(/V$/, '')}V` : '';
    return `電源 ${id} を部品で描き、線で引き回しています。電池や信号源そのものを見せる図でなければ、${id} を消して、`
      + `+ 側に vcc (VCC: vcc ${plus}${volts})、− 側に ground (G: ground ${minus}) を置きます。使う所ごとに何個置いてもつながります`;
  });
}

/** 図 1 枚への助言。無ければ空。 */
export function tipsOf(source: string, cards?: CardTable): string[] {
  const looks = looksOfCircuit(source, cards);
  if (looks === null) return [];
  return [
    ...supplyTips(looks),
    ...wideTip(source, looks, cards),
    ...(looks.grid ? ['作業用の升目が残っています。人に見せる図では、style: の grid を消します'] : []),
  ];
}

/** 文面に足す行。 */
export const tipLines = (tips: readonly string[]): string[] => (tips.length === 0 ? [] : [
  '  見やすくする助言 (誤りではありません。まとめて 1 回で直せば十分です):',
  ...tips.map((tip) => `    ・${tip}`),
]);
