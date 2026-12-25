import type { FindingRow } from 'fence-check';

/**
 * 崩れの検査の 1 件を、**項目の名前と px を知らない相手にも読める文**にする。何が起きているか (`sayFinding`) と、
 * 直し方 (`fixLines`)。CLI の 1 行 (`formatRow`) の形は変えず、MCP の文面にだけ足す。
 *
 * 直し方は項目ごとに決まった一文。**空いている番地までは言わない** — 動かした先でまた重ならないかを、ここでは確かめていない。
 */

type Kind = FindingRow['kind'];

/** 件の相手の名前を読める形にする (`wire(3,2-7,2)` → 「線 3,2-7,2」、`value:R1` → 「R1 の値」)。 */
function nameOf(name: string): string {
  const wire = /^wire\((.+)\)(.*)$/s.exec(name);
  if (wire !== null) return `線 ${wire[1]}${wire[2]}`;
  const label = /^(caption|value):(.+)$/s.exec(name);
  if (label !== null) return `${label[2]} の${label[1] === 'value' ? '値' : '名前'}の字`;
  const body = /^(.+)\(body\)$/s.exec(name);
  return body === null ? name : `${body[1]} の胴`;
}

const SAY: Readonly<Record<Kind, (a: string, b: string, row: FindingRow) => string>> = {
  overlap: (a, b) => `${a} と ${b} の胴が重なっています`,
  'wire-part': (a, b) => `${a} が ${b} の上を通っています`,
  crossing: (a, b) => `${a} と ${b} が十字に交わっています`,
  junction4: (a, b) => `${a} と ${b} が 1 点に集まり、4 方向の交点になっています`,
  caption: (a, b) => `${a}に ${b} が重なっています`,
  'caption-gap': (a, b) => `${a}と ${b}が近く、つながって読めます`,
  'wire-pin': (a, b, { fence }) => (fence === 'circuit'
    ? `${a} が ${b} のピンの先を通っています。つながって見えますが、つながっていません`
    : `${a} が、つながっていない ${b} の穴の上を通っています`),
  'device-side': (a, b) => `${b} から出た ${a} が、板の真ん中の溝をまたいでいます`,
  'wire-overlap': (a, b) => `${a} と ${b} が同じ道に重なっています`,
  'power-branch': (a, _b, { amount }) => `電源か GND の ${a} が ${amount} 回曲がっています`,
  detour: (a) => `${a} が遠回りしています`,
  diagonal: (a) => `${a} が斜めに走っています`,
};

const FIX: Readonly<Record<Kind, string>> = {
  overlap: '部品の番地を離します',
  'wire-part': '線を部品の無い行か列へ回すか、部品をずらします',
  crossing: '線の道か部品の置き場を変えます。避けられない交差なら、そのままで構いません',
  junction4: '片方の線を少しずらして、T 字の分岐 2 つに分けます',
  caption: '線を字の無い所へ回すか、部品の間を空けます',
  'caption-gap': '部品の番地を離します',
  'wire-pin': '線の道か挿す穴を変えて、ほかのピンを避けます (回路図では、線を曲げる列か行をピンの先から離します)',
  'device-side': '機器の箱を、線を挿す側へ移します',
  'wire-overlap': '片方の線を別の行か列へ回します',
  'power-branch': 'レールから縦 1 本で届く穴に挿します',
  detour: '部品を近づけるか、挿す穴を変えて線を短くします',
  diagonal: '縦と横だけで引きます',
};

/** 1 件の、何が起きているか。 */
export const sayFinding = (row: FindingRow): string => SAY[row.kind](nameOf(row.a), nameOf(row.b), row);

/** 出た項目の直し方 (項目ごとに 1 行) と、直した後にすること。件が無ければ空。 */
export function fixLines(rows: readonly FindingRow[]): string[] {
  if (rows.length === 0) return [];
  const kinds = [...new Set(rows.map(({ kind }) => kind))];
  return [
    ...kinds.map((kind) => `  直し方 (${kind}): ${FIX[kind]}`),
    '  直したら、もう一度 layout: true で確かめます (1 か所を動かすと、別の所が重なることがあります)。わざと残す所は、そのままで構いません',
  ];
}
