import { LineCounter, isMap, isScalar, parseDocument } from 'yaml';
import { MAX_CARD_BYTES } from './text.ts';

/**
 * KiCad の記号のピンの名前の上書き (`<記号>.pins.yaml`。52 の docs/197 の段 B3) を読む。
 *
 * ```yaml
 * source: TI SLFS022、端子図 (P)   # 確かめた資料 (必須。部品カードと同じ決まり)
 * pins:                            # 直すピンだけ。番号: 名前
 *   3: OUT
 * ```
 */
export type KicadPinsRead = {
  readonly pins: Readonly<Record<string, string>> | null;
  readonly problems: readonly { readonly line: number; readonly message: string }[];
};

const NAME = /^[A-Za-z0-9_+\-/.'*]+$/;
const FIELDS = ['source', 'pins'];

export function readKicadPins(text: string): KicadPinsRead {
  const fail = (line: number, message: string): KicadPinsRead => ({ pins: null, problems: [{ line, message }] });
  if (text.length > MAX_CARD_BYTES) return fail(1, `大きすぎます (${MAX_CARD_BYTES / 1024} KB まで)`);
  const counter = new LineCounter();
  // 番号を字のまま読む (`1` と `01`、BGA の `1E2` を数にしない)。
  const doc = parseDocument(text, { lineCounter: counter, prettyErrors: false, uniqueKeys: true, schema: 'failsafe' });
  const broken = doc.errors[0];
  if (broken !== undefined) return fail(broken.linePos?.[0].line ?? 1, `YAML として読めません: ${broken.message.split('\n')[0] ?? ''}`);
  if (!isMap(doc.contents)) return fail(1, 'source: と pins: を書きます');

  const lineOf = (node: unknown): number => {
    const range = (node as { readonly range?: readonly number[] | null } | null)?.range;
    return range === undefined || range === null ? 1 : counter.linePos(range[0] ?? 0).line;
  };
  const word = (node: unknown): string | null => (isScalar(node) ? String(node.value ?? '').trim() : null);
  const problems: { line: number; message: string }[] = [];
  for (const { key } of doc.contents.items) {
    if (!FIELDS.includes(word(key) ?? '')) problems.push({ line: lineOf(key), message: `${word(key) ?? '?'}: という欄はありません (書ける欄: ${FIELDS.join(' ')})` });
  }
  if ((word(doc.get('source', true)) ?? '') === '') problems.push({ line: 1, message: 'source: がありません。並びを確かめた資料 (データシートの名前・版・図の番号) を書きます' });
  const table = doc.get('pins', true);
  if (!isMap(table)) return { pins: null, problems: [...problems, { line: table === undefined ? 1 : lineOf(table), message: 'pins: に「番号: 名前」を並べて書きます (直すピンだけ)' }] };

  const pins: Record<string, string> = {};
  for (const { key, value } of table.items) {
    const [number, name] = [word(key) ?? '', word(value) ?? ''];
    if (number === '') problems.push({ line: lineOf(key), message: 'ピンの番号を書きます (3: OUT)' });
    else if (!NAME.test(name) || /^\d+$/.test(name)) problems.push({ line: lineOf(value ?? key), message: `${number} 番の名前 ${name === '' ? '(空)' : name} は書けません (英数字と _ + - / . ' * 。数字だけは番号と取り違えます)` });
    else pins[number] = name;
  }
  // 1 つでも誤りがあれば使わない (一部だけ当てて、残りが確かめ済みに見えるのを避ける)。
  return { pins: problems.length > 0 ? null : pins, problems };
}
