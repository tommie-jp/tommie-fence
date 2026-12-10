import { isMap } from 'yaml';
import type { Node, Pair } from 'yaml';
import { fenceError, safeToken } from '../errors.ts';
import { COLOR_NAMES, LIMITS } from '../limits.ts';
import type { ColorName, ColorSpec, FenceError } from '../types.ts';
import { parseLineKey } from './lines.ts';

/**
 * `colors:` — 線の色を名前で決める。**キーは `lines:` と同じ「名前 単位」**で、`data:` の列
 * (見出しの名前と単位) も同じ形で指せる。書かない線は書いた順の色のまま。
 */

const SHAPE_HINT = 'colors: は「名前 単位: 色」の並びで書きます (colors: の下に WDF V: red)';

const isColorName = (text: string): text is ColorName => (COLOR_NAMES as readonly string[]).includes(text);

type Read = {
  readonly lineOf: (node: Node | Pair | null | undefined) => number | null;
  readonly textOf: (node: unknown) => string | null;
};

export function readColors(pair: Pair, read: Read, errors: FenceError[]): readonly ColorSpec[] {
  const { value } = pair;
  if (!isMap(value)) {
    errors.push(fenceError(SHAPE_HINT, read.lineOf((value ?? pair.key) as Node)));
    return [];
  }
  const colors: ColorSpec[] = [];
  for (const item of value.items) {
    const line = read.lineOf(item.key as Node);
    if (colors.length >= LIMITS.colors) {
      errors.push(fenceError(`colors: は ${LIMITS.colors} 行までです`, line));
      break;
    }
    const key = parseLineKey(read.textOf(item.key) ?? '');
    if (!key.ok) {
      errors.push({ ...key.error, line });
      continue;
    }
    const { name, unit } = key.value;
    if (colors.some((one) => one.name === name && one.unit === unit)) {
      errors.push(fenceError(`colors: に ${name} ${unit} が 2 つあります (1 つにします)`, line, name));
      continue;
    }
    const text = (read.textOf(item.value) ?? '').trim();
    if (!isColorName(text)) {
      errors.push(fenceError(`知らない色です: ${safeToken(text)} (書けるのは ${COLOR_NAMES.join(' / ')})`, line, text || undefined));
      continue;
    }
    colors.push({ name, unit, color: text, line });
  }
  return colors;
}
