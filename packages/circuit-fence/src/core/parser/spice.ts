import { isMap, isScalar } from 'yaml';
import type { Node, Pair } from 'yaml';
import { fenceError, safeToken } from '../errors.ts';
import { isReferenceable } from '../limits.ts';
import { NUMBER_KEYS, SETTING_KEYS, isLevelKey, levelUnitOf, readAnalysis, readInitial, readPwl, readSetting, readTemperature } from '../spice/spec.ts';
import type { InitialValue, LevelKey, LevelUnit, NumberKey, PwlPoint, SpiceAnalysis, SpiceSetting, SpiceSpec } from '../spice/spec.ts';
import type { FenceError } from '../types.ts';

type LineOf = (node: Node | Pair | null | undefined) => number | null;
type Say = (message: string, token?: string) => void;

const textOf = (node: unknown): string | null => (isScalar(node) && typeof node.value === 'string' ? node.value : null);

const isNumberKey = (key: string): key is NumberKey => Object.hasOwn(NUMBER_KEYS, key);

/** `nodes=` の組の数と、1 組の足の数。 */
const MAX_GROUPS = 16;
const MAX_NODES = 64;

/** 部品 1 つの `鍵=値` の並び。 */
function readPart(text: string, line: number | null, say: Say): SpiceSetting {
  const numbers: Partial<Record<NumberKey, number>> = {};
  let model: string | undefined;
  let state: string | undefined;
  let nodes: readonly (readonly string[])[] | undefined;
  let ic: InitialValue | undefined;
  let pwl: readonly PwlPoint[] | undefined;
  const units: Partial<Record<LevelKey, LevelUnit>> = {};
  const seen = new Set<string>();
  for (const word of text.trim().split(/\s+/)) {
    const [, key = '', value = ''] = /^([^=]*)=(.*)$/.exec(word) ?? [];
    if (key === '' || value === '') {
      say(`${safeToken(word)} は「鍵=値」の形で書きます (freq=1k のように。= の前後に空白を入れません)`, word);
    } else if (seen.has(key)) {
      say(`${safeToken(key)}= が 2 度あります`, word);
    } else if (isNumberKey(key)) {
      const read = readSetting(key, value);
      const unit = isLevelKey(key) ? levelUnitOf(value) : null;
      if (read.ok) numbers[key] = read.value;
      if (isLevelKey(key) && unit !== null) units[key] = unit;
      if (!read.ok) say(`${key}= の値 ${read.message}`, word);
    } else if (key === 'ic') {
      const read = readInitial(value);
      if (read.ok) ic = read.value;
      else say(`ic= の値 ${read.message}`, word);
    } else if (key === 'pwl') {
      const read = readPwl(value);
      if (read.ok) pwl = read.value.points;
      if (read.ok && read.value.unit !== null) units.pwl = read.value.unit;
      if (!read.ok) say(`pwl= の値 ${read.message}`, word);
    } else if (key === 'model') {
      if (/^[\w.+-]{1,32}$/.test(value)) model = value;
      else say(`model= は型番で書きます (${safeToken(value)})`, word);
    } else if (key === 'state') {
      // 部品に合うか (on・off か、切り替えスイッチのピン) は、図と突き合わせるときに見る。
      if (/^[\w.+-]{1,16}$/.test(value)) state = value;
      else say(`state= は on か off (切り替えスイッチはピンの名前) です (${safeToken(value)})`, word);
    } else if (key === 'nodes') {
      const groups = value.split(';').map((group) => group.split(','));
      if (groups.length <= MAX_GROUPS && groups.every((group) => group.length <= MAX_NODES && group.every((name) => /^[^\s,;]{1,32}$/.test(name)))) nodes = groups;
      else say('nodes= は、図のピンの名前をコンマで並べます (nodes=E,B1,B2 のように。空白を入れません。何回路もある IC は、組を ; で並べます)', word);
    } else {
      say(`知らない鍵です: ${safeToken(key)} (${SETTING_KEYS.join(' / ')} が使えます)`, word);
    }
    seen.add(key);
  }
  return { line, numbers, ...(model === undefined ? {} : { model }), ...(state === undefined ? {} : { state }), ...(nodes === undefined ? {} : { nodes }), ...(ic === undefined ? {} : { ic }), ...(pwl === undefined ? {} : { pwl }),
    ...(Object.keys(units).length === 0 ? {} : { units }) };
}

/** `spice:` の欄を読む。読めなかった行は断り、読めた所は返す。 */
export function readSpice(node: unknown, line: number | null, errors: FenceError[], lineOf: LineOf): SpiceSpec | null {
  if (!isMap(node)) {
    errors.push(fenceError('spice は「analysis: ac dec 50 10 1M」や「V1: freq=1k」のマップで書きます', line));
    return null;
  }
  let analysis: SpiceAnalysis | null = null;
  let input: string | null = null;
  let output: string | null = null;
  let temp: number | null = null;
  const parts = new Map<string, SpiceSetting>();

  const seen = new Set<string>();
  for (const pair of node.items) {
    const key = textOf(pair.key) ?? '';
    const at = lineOf(pair.key as Node) ?? line;
    // 温度は素の数で書くのがふつうなので、YAML が数にしても受ける。
    const text = key === 'temp' && isScalar(pair.value) && typeof pair.value.value === 'number' ? String(pair.value.value) : textOf(pair.value);
    const say: Say = (message, token) => void errors.push(fenceError(`spice の ${safeToken(key)}: ${message}`, at, null, token));
    if (seen.has(key)) {
      say('2 度書かれています', key);
      continue;
    }
    seen.add(key);
    if (text === null || text.trim() === '') {
      say('値は 1 行の字で書きます', key);
    } else if (key === 'analysis') {
      const read = readAnalysis(text);
      if (read.ok) analysis = read.value;
      else say(read.message);
    } else if (key === 'temp') {
      const read = readTemperature(text);
      if (read.ok) temp = read.value;
      else say(read.message, text);
    } else if (key === 'in' || key === 'out') {
      if (!isReferenceable(text)) say(key === 'in' ? '電源の部品 ID を書きます' : 'ネットの名前 (port か points: の名前) を書きます', text);
      else if (key === 'in') input = text;
      else output = text;
    } else if (!isReferenceable(key)) {
      say('部品 ID ではありません (書けるのは analysis / in / out / temp / 部品 ID)', key);
    } else {
      parts.set(key, readPart(text, at, say));
    }
  }
  return { line, analysis, input, output, temp, parts };
}
