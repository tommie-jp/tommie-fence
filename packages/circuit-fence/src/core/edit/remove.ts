import { emptiedUnder } from 'fence-kit';
import { normalizeNewlines } from '../newlines.ts';
import { isRepeatedName, nameOfHandle, partOfHandle } from './handles.ts';
import { formatAddress } from '../model/address.ts';
import { parseFence } from '../parser/parseFence.ts';
import type { FenceError, NoteSpec, WireSpec } from '../types.ts';
import { addressesOf, applyRewrite, diffOf, fail, locatePart } from './shared.ts';
import type { Edit, LineEdit, Rewrite } from './shared.ts';
import type { UnusedSpec } from '../parser/unused.ts';
import { deviceBodyLines, isDevicePart } from './device.ts';

/**
 * 部品と配線を消す。**フェンス本文 → 書き換えの並び**を返す純関数で、
 * vscode を知らない (設計上の約束 1)。
 *
 * **消すのは行ごと。** 1 部品 = 1 行、1 配線 = 1 本の経路という文法の読みと
 * 揃える (光る単位・帯が指す単位とも同じ)。行の中を削って詰めると、
 * 手書きのコメントや整形の残骸が行に残る。
 *
 * **フロー形式 (`parts: {…}` / `wires: [...]`) は断る。** その書き方では
 * 行が部品 1 つに対応しないので、行ごと消すと鍵まで消える。番地の差し替え
 * (`move.ts`) は今までどおり効くので、消したい人は手で消す。
 */

/** 消した結果。**一緒に消えた配線の数**を持つ (黙って消すと気づけない)。 */
export type Removal = Rewrite & { readonly wires: number };

export type RemovalResult =
  | { readonly ok: true; readonly value: Removal }
  | { readonly ok: false; readonly error: FenceError };

/** `parts:` / `wires:` の鍵の行 (1 始まり)。無ければ 0。 */
const keyLineOf = (lines: readonly string[], key: string): number =>
  lines.findIndex((text) => new RegExp(`^\\s*${key}\\s*:`).test(text)) + 1;

/** その行が鍵の行そのものか (`parts: {R1: …}` のような 1 行書き)。 */
const isKeyLine = (lineText: string | undefined, key: string): boolean =>
  lineText !== undefined && new RegExp(`^\\s*${key}\\s*:`).test(lineText);

const FLOW = 'フロー形式 (1 行に書いた形) は行ごと消せません。手で消します';

/** その配線が部品を名前で指しているか (`Q1.C` `G1`)。番地の端は部品と関わりが無い。 */
const touches = (wire: WireSpec, partId: string): boolean =>
  wire.spelling.includes(partId) || [wire.from, wire.to].some((end) => end.kind === 'pin' && end.part === partId);

/** 消す行から書き換えを組み立て、前後のネットリストを比べる。 */
function removal(source: string, drop: ReadonlySet<number>, wires: number, edits: readonly Edit[] = []): RemovalResult {
  const lines: readonly LineEdit[] = [...drop]
    .sort((a, b) => a - b)
    .map((line) => ({ kind: 'delete', line }));
  const rewrite = { edits: edits.filter(({ line }) => !drop.has(line)), lines, diff: { lost: [], gained: [] } };
  return { ok: true, value: { ...rewrite, diff: diffOf(source, applyRewrite(source, rewrite)), wires } };
}

/**
 * その部品のピンを `unused:` から外す。残すと「部品がありません」のエラーになる。
 * 1 行書き (`[U1.5, U1.7]`) は並びを書き直し、全部消えるなら鍵ごと消す。
 */
function unusedWithout(unused: readonly UnusedSpec[], lines: readonly string[], partId: string): { readonly drop: readonly number[]; readonly edits: readonly Edit[] } {
  const mine = unused.filter(({ part }) => part === partId);
  if (mine.length === 0) return { drop: [], edits: [] };
  const keyLine = keyLineOf(lines, 'unused');
  const isBlock = mine.every(({ line }) => /^\s*-\s/.test(lines[line - 1] ?? ''));
  const text = lines[keyLine - 1] ?? '';
  const [open, close] = [text.indexOf('['), text.indexOf(']')];
  // 何行にもわたる `[ ]` は書き直さない。残った項目は、読み手が行番号つきで言う。
  if (!isBlock && (open < 0 || close < open)) return { drop: [], edits: [] };
  if (mine.length === unused.length) return { drop: [...new Set([keyLine, ...mine.map(({ line }) => line)])], edits: [] };
  if (isBlock) return { drop: mine.map(({ line }) => line), edits: [] };
  const rest = unused.filter(({ part }) => part !== partId).map(({ part, pin }) => `${part}.${pin}`).join(', ');
  return { drop: [], edits: [{ line: keyLine, column: open + 1, length: close - open - 1, text: rest }] };
}

/**
 * その注釈がこの部品を指しているか。**指し先を綴りで持つ注釈だけ**が当たる
 * (番地で書いた枠は、部品が消えても指し先の升が残る)。
 */
const notePoints = (note: NoteSpec, partId: string): boolean => {
  if (note.kind === 'circle') return note.target === partId;
  if (note.kind === 'arrow' || note.kind === 'line') {
    return note.from === partId || note.to === partId;
  }
  // 枠と字と書き出しは番地で置くので、部品が消えても指し先の升は残る。
  return false;
};

export function deletePart(source: string, handle: string): RemovalResult {
  const normalized = normalizeNewlines(source);
  const { doc } = parseFence(normalized);

  const part = partOfHandle(doc.parts, handle);
  const partId = nameOfHandle(handle);
  if (!part) return fail(`部品が見つかりません: ${partId}`, null);

  const lines = normalized.split('\n');
  const shares = doc.parts.some((other) => other.line === part.line && other !== part);
  if (shares || isKeyLine(lines[part.line - 1], 'parts')) return fail(`${partId}: ${FLOW}`, part.line);

  // **同じ名前がまだ残るなら、指しているものは消さない。** `VCC` を 2 つ描いた
  // 図で片方を消しても、配線や注釈が指す `VCC` はもう 1 つのほうで生き続ける。
  const lastOfName = !isRepeatedName(doc.parts, part.id);

  // ピンを指す配線も一緒に消す。**残すと読めない行になるだけ** (部品はもう無い)。
  const wireLines = new Set(
    (lastOfName ? doc.wires.filter((wire) => touches(wire, part.id)) : []).map((wire) => wire.line),
  );
  for (const line of wireLines) {
    if (isKeyLine(lines[line - 1], 'wires')) return fail(`${partId} のピンを指す配線: ${FLOW}`, line);
  }

  // **その部品を指す注釈も一緒に消す。** 残しても指し先が無いので何も描かれず、
  // エラーもお知らせも出ない (配線を一緒に消すのと同じ理由)。
  const noteLines = new Set(
    (lastOfName ? doc.notes.filter((note) => notePoints(note, part.id)) : []).map((note) => note.line),
  );
  for (const line of noteLines) {
    if (isKeyLine(lines[line - 1], 'notes')) return fail(`${partId} を指す注釈: ${FLOW}`, line);
  }

  // **機器はブロックごと消す** — 鍵の行だけ消すと中身が宙に浮いて読めなくなる。
  const body = isDevicePart(part) ? deviceBodyLines(normalized, part) : [];
  const drop = new Set<number>([part.line, ...body, ...wireLines, ...noteLines]);
  // **最後の 1 つを消したら鍵ごと。** 空の `parts:` / `wires:` は読めない。
  // ただし**読めない行が鍵の下に残るなら鍵は残す** (`emptiedUnder`)。
  const items = new Set(drop);
  if (doc.parts.length === 1 && emptiedUnder(lines, 'parts', items)) drop.add(keyLineOf(lines, 'parts'));
  if (doc.wires.length > 0 && doc.wires.every((wire) => wireLines.has(wire.line)) && emptiedUnder(lines, 'wires', items)) {
    drop.add(keyLineOf(lines, 'wires'));
  }
  if (doc.notes.length > 0 && doc.notes.every((note) => noteLines.has(note.line)) && emptiedUnder(lines, 'notes', items)) {
    drop.add(keyLineOf(lines, 'notes'));
  }
  const unused = lastOfName ? unusedWithout(doc.unused, lines, part.id) : { drop: [], edits: [] };
  for (const line of unused.drop) drop.add(line);
  drop.delete(0);

  // **ほかの部品が番地に書いていたピン (`resistor Q1.C 5,1`) は、今の番地に直して残す。** 部品ごと消すと、
  // 消すつもりの無い部品まで無くなる。続けて `down2` と書いた端は、そのままで同じ場所になる。
  const repinned = lastOfName ? doc.parts.flatMap((other): Edit[] => {
    if (other === part || drop.has(other.line)) return [];
    const located = locatePart(doc, lines, other.id);
    return (located?.tokens ?? []).flatMap((token, index) => {
      const address = addressesOf(other)[index];
      return address === undefined || !(other.spelling[index] ?? '').startsWith(`${part.id}.`)
        ? []
        : [{ line: other.line, column: token.column, length: token.length, text: formatAddress(address) }];
    });
  }) : [];

  return removal(normalized, drop, wireLines.size, [...unused.edits, ...repinned]);
}

export function deleteWire(source: string, line: number): RemovalResult {
  const normalized = normalizeNewlines(source);
  const { doc } = parseFence(normalized);

  const on = doc.wires.filter((wire) => wire.line === line);
  if (on.length === 0) return fail(`${line} 行目に配線がありません`, line);

  const lines = normalized.split('\n');
  if (isKeyLine(lines[line - 1], 'wires')) return fail(`配線: ${FLOW}`, line);

  const drop = new Set<number>([line]);
  if (doc.wires.every((wire) => wire.line === line) && emptiedUnder(lines, 'wires', drop)) {
    drop.add(keyLineOf(lines, 'wires'));
  }
  drop.delete(0);

  return removal(normalized, drop, on.length);
}
