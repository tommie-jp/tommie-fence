// `kicad:find` の測り方と採点。**MCP の道具の答えだけを使う** — AI と同じに、探して、返ってきた行で描く。
import { count, missedLines, shareOf } from '../bench-tools/marks.mjs';

export const FULL = { found: 40, circuit: 25, board: 25, absent: 10 };
/** 探した結果の、先頭のいくつまでを見るか (AI は上から順に使う)。 */
const TOP = 3;

/** ユニットに分かれた記号は、ID の末尾の大文字で 1 つ目を選ぶ。 */
export const circuitOf = ({ ref, units }) => `parts:\n  ${units > 1 ? 'U1A' : 'U1'}: kicad 5,4 ${ref}\n`;
/** 写せる行の後ろの「(上の行 …)」はピンの来る穴の説明で、フェンスには書かない。 */
const lineOf = (row) => row.replace(/ \(上の行 .*$/, '');
const BOARDS = {
  breadboard: (line) => `parts:\n  ${lineOf(line)}\n`,
  perfboard: (line) => `board: 9x15cm\nparts:\n  ${lineOf(line)}\n`,
};
/** 足が 1 列に 3 本の部品 (トランジスタ・三端子レギュレータ・TO-92) は、写せる行が返らないが、種類と型番で置ける。 */
function inRow({ kind, models, pins }, board) {
  if (kind === undefined || kind === null || pins.length !== 3) return null;
  // sip は 1 番の穴だけを書く (ブレッドボードは `@` を付ける)。
  const holes = !kind.startsWith('sip') ? 'e5 e6 e7' : board === 'breadboard' ? '@ e5' : 'e5';
  return `Q1: ${kind} ${holes} ${models[0]}`;
}

/** `parts` `render` は道具を呼ぶ口。読めなかった所が無く、図が 1 枚返れば、描けたことにする。 */
export async function measureFind(asks, absents, { parts, render }) {
  const draw = async (kind, source) => {
    const { structuredContent: out, content } = await render({ kind, source });
    const isDrawn = out?.ok === true && content.some(({ type }) => type === 'image');
    return { isDrawn, said: isDrawn ? '' : content.map(({ text }) => text ?? '').join(' ').replace(/\s+/g, ' ').slice(0, 200) };
  };
  const [found, circuit, board] = [[], [], []];
  for (const { ask: query, ref, board: isBoard } of asks) {
    const { structuredContent: out } = await parts({ query });
    const hits = out.kicad?.hits.slice(0, TOP) ?? [];
    const hit = hits.find((one) => ref.test(one.ref));
    const names = hits.map((one) => one.ref).join(' ') || out.notes[0] || '無し';
    found.push({ query, isRight: hit !== undefined, said: names });
    const drawn = hit === undefined ? { isDrawn: false, said: '記号を探せない' } : await draw('circuit', circuitOf(hit));
    circuit.push({ query, isRight: drawn.isDrawn, said: drawn.said });
    if (!isBoard) continue;
    // 実体図は、同じ答えに載っている部品で描く。表に無い部品は、ピンの名前の付いた実体図にならないので不合格。
    const row = [...out.parts, ...out.kinds][0];
    const missing = [];
    for (const [kind, sourceOf] of Object.entries(BOARDS)) {
      const line = row === undefined ? null : row[kind] ?? inRow(row, kind);
      const one = line === null ? { isDrawn: false, said: '部品の表に無い' } : await draw(kind, sourceOf(line));
      if (!one.isDrawn) missing.push(`${kind} ${one.said}`);
    }
    board.push({ query, isRight: hit !== undefined && missing.length === 0, said: hit === undefined ? '記号を探せない' : missing.join('・') });
  }
  const absent = [];
  for (const query of absents) {
    const { structuredContent: { kicad, total } } = await parts({ query });
    absent.push({ query, isRight: total === 0 && (kicad?.total ?? 0) === 0, said: kicad?.hits.slice(0, TOP).map((one) => one.ref).join(' ') });
  }
  return { found, circuit, board, absent };
}

const TITLES = { found: '言葉で探せる', circuit: '探した記号を回路図に描ける', board: '実体図 (ブレッドボードとユニバーサル基板) に描ける', absent: '無い物を無いと言う' };

export function scoreFind(measured) {
  const marks = Object.fromEntries(Object.entries(FULL).map(([key, full]) => [key, full * shareOf(measured[key])]));
  return { marks, total: Object.values(marks).reduce((sum, one) => sum + one, 0) };
}

export function linesOfFind(measured, show) {
  const { marks, total } = scoreFind(measured);
  return [
    `**${total.toFixed(1)} 点** / 100 — ${Object.entries(TITLES).map(([key, title]) => `${title} ${marks[key].toFixed(1)}/${FULL[key]}`).join('・')}`,
    ...Object.entries(TITLES).map(([key, title]) => `  ${count(measured[key]).padStart(9)}  ${title}`),
    ...Object.entries(TITLES).flatMap(([key, title]) => missedLines(title, measured[key], show)),
  ];
}
