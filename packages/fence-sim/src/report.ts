import type { SimResult } from './simulate.ts';
import type { Measured } from './core/types.ts';

const line = ({ label, text }: Measured): string => `  ${label}: ${text}`;

/** 結果を人が読む字にする。 */
export function reportOf(label: string, result: SimResult, showDeck: boolean): string {
  const { engine, operating, measured, rows, best } = result;
  return [
    `${label}: ${result.ok ? (engine === null ? '書き出しました' : `回しました (${engine.name}、ngspice ${engine.version})`) : '回せませんでした'}`,
    ...result.problems.map((text) => `  ${text}`),
    ...result.notes.map((text) => `  お知らせ: ${text}`),
    ...(operating.length === 0 ? [] : ['動作点', ...operating.map(line)]),
    ...(measured.length === 0 ? [] : ['測った値', ...measured.map(line)]),
    ...rows.map(({ values, measured: list }, index) =>
      `  ${Object.entries(values).map(([id, value]) => `${id}=${value}`).join(' ')}: ${list.map(({ label: name, text }) => `${name} ${text}`).join('、')}${index === best ? ' ← 利得の山がいちばん高い' : ''}`),
    ...(showDeck && result.deck !== null ? ['', '```text', result.deck.trimEnd(), '```'] : []),
    ...(result.source === null ? [] : ['', '```circuit', result.source.trimEnd(), '```']),
    ...(result.figure === null ? [] : ['', '```graph', result.figure, '```']),
  ].join('\n');
}
