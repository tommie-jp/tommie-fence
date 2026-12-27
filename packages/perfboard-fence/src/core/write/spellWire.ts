import type { WireSpec } from '../types.ts';

/**
 * 仕様から**配線の 1 行を組み直す** (52 の docs/54 の段 1)。
 *
 * 読む側 (`parser/wires.ts`) と**同じ形**で書く: `穴 -- 穴 [-- 穴 …] [色]`。
 * つないで書いた行は 1 本ずつに開いて読むので、**同じ行の仕様をつないで 1 続きに戻す**。
 *
 * 端は読んだときのまま (`from` / `to` が書かれた綴りで、名前とピンの解決は
 * `wiring/` が別に持つ) なので、控えも足さずに済んでいる。
 */
export function spellWires(wires: readonly WireSpec[]): string {
  const [first, ...rest] = wires;
  if (first === undefined) return '';
  const color = first.color === null ? [] : [first.color];
  return [first.from, '--', first.to, ...rest.flatMap((wire) => ['--', wire.to]), ...color].join(' ');
}
