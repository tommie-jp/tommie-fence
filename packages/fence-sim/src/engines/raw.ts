import type { Vector } from '../core/types.ts';

/**
 * ngspice の `.raw` (バイナリ) を読む。見出しは字、`Binary:` の後ろは 8 バイトの実数が点ごとに並ぶ
 * (複素数は 2 つずつ)。形が合わなければ null (途中で止まった計算の書きかけなど)。
 *
 * 1 つのファイルに表が何枚も続くことがある (`.disto` や `.noise`)。`plot` は 0 始まりの番号。
 */
export function readRaw(file: Buffer, plot = 0): readonly Vector[] | null {
  let rest: Buffer | null = file;
  for (let skipped = 0; skipped < plot && rest !== null; skipped += 1) rest = readPlot(rest)?.rest ?? null;
  return rest === null ? null : readPlot(rest)?.vectors ?? null;
}

function readPlot(data: Buffer): { readonly vectors: readonly Vector[]; readonly rest: Buffer } | null {
  const mark = Buffer.from('Binary:\n');
  const start = data.indexOf(mark);
  if (start === -1) return null;
  const head = data.toString('latin1', 0, start);
  const variables = Number(/^No\. Variables:\s*(\d+)/m.exec(head)?.[1]);
  const points = Number(/^No\. Points:\s*(\d+)/m.exec(head)?.[1]);
  const names = [...head.matchAll(/^\t\d+\t(\S+)\t/gm)].map((found) => (found[1] ?? '').toLowerCase());
  if (!(variables > 0) || !(points > 0) || names.length !== variables) return null;
  const parts = /^Flags:.*\bcomplex\b/m.test(head) ? 2 : 1;
  const body = data.subarray(start + mark.length);
  if (body.length < points * variables * parts * 8) return null;
  const columns = names.map((name) => ({ name, real: new Float64Array(points), imag: parts === 2 ? new Float64Array(points) : null }));
  let at = 0;
  for (let point = 0; point < points; point += 1) {
    for (const column of columns) {
      column.real[point] = body.readDoubleLE(at);
      if (column.imag !== null) column.imag[point] = body.readDoubleLE(at + 8);
      at += parts * 8;
    }
  }
  return { vectors: columns, rest: body.subarray(at) };
}
