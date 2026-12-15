import { ONBOARD_KINDS } from '../boards.ts';
import type { BoardOnboard, OnboardKind } from '../boards.ts';
import type { Reader } from './read.ts';

/*
 * ボードのカードの `onboard:` (スイッチ・LED・裏の TF の口) を読む (52 の docs/170)。`read.ts` から割った。
 *
 * ```yaml
 * onboard:
 *   - { name: S1, kind: button, along: 17.4, across: -1, pins: [IO88] }
 *   - { name: LED, kind: led, count: 6, step: 0.6, along: 14.8, across: -1, pins: [IO15, IO16, IO17, IO18, IO19, IO20] }
 *   - { name: TF, kind: slot, side: back, along: 17.5, size: [5, 5.5], pins: [IO85, IO80] }
 * ```
 */

/** 部品の数の上限 (Tang Nano 20K は 6)。 */
const MAX_ONBOARD = 16;
/** 並びの数の上限 (LED × 6 の倍)。 */
const MAX_COUNT = 12;
/** 並びの番号の上限。LED の形の中には 1 字しか入らない。 */
const MAX_NUMBER = 9;
/** `first: none` — 番号を出さない。 */
const NO_NUMBER = 'none';
/** つながるピンの数の上限 (SD の 6 本と LED の並びの 12)。 */
const MAX_ONBOARD_PINS = 12;
/** 位置と大きさの範囲 (ピッチ数)。48 ピンのボードの端から端より少し広く。 */
const MAX_REACH = 40;
const ONBOARD_FIELDS = ['name', 'kind', 'along', 'across', 'side', 'count', 'step', 'first', 'run', 'size', 'pins', 'note'];
/** 注の長さの上限 (お知らせの 1 文に添えるので短く)。 */
const MAX_NOTE = 120;
const SIDES = ['front', 'back'] as const;
const RUNS = ['along', 'across'] as const;
const NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
/** 部品の行の `onboard=none` (何も描かない) と取り違えるので、名前にはできない。 */
const RESERVED = 'NONE';

type Path = readonly (string | number)[];

/**
 * 名前はヘッダのピンとパッドと重ねない。線の端の `B1.S1` と書かれたとき、どれを指すかを 1 つに決めるため
 * (オンボードの部品は線の相手にならないので、描く側はそう言って断る)。
 */
export function readOnboard(
  reader: Reader, value: unknown, pins: readonly string[], pads: readonly string[],
): readonly BoardOnboard[] | undefined {
  if (!Array.isArray(value)) {
    reader.error(['onboard'], 'onboard: は部品を並べて書きます (- { name: S1, kind: button, along: 2 })');
    return undefined;
  }
  if (value.length < 1 || value.length > MAX_ONBOARD) reader.error(['onboard'], `onboard: は 1〜${MAX_ONBOARD} 個です`);
  const taken = new Set([...pins, ...pads].map((name) => name.toUpperCase()));
  const seen = new Set<string>();
  const parts = value.map((item: unknown, index) => {
    const part = readOne(reader, item, ['onboard', index], taken, seen);
    if (part !== undefined) seen.add(part.name.toUpperCase());
    return part;
  });
  return parts.every((part): part is BoardOnboard => part !== undefined) ? parts : undefined;
}

function readOne(
  reader: Reader, item: unknown, path: Path, taken: ReadonlySet<string>, seen: ReadonlySet<string>,
): BoardOnboard | undefined {
  const fields = reader.map(item, path, ONBOARD_FIELDS);
  if (fields === undefined) return undefined;
  const at = (key: string): Path => [...path, key];

  const name = readName(reader, fields['name'], at('name'), taken, seen);
  const kindText = typeof fields['kind'] === 'string' ? fields['kind'] : undefined;
  const kind = ONBOARD_KINDS.find((one): one is OnboardKind => one === kindText);
  if (kind === undefined) {
    reader.error(at('kind'), `${at('kind').join('.')}: ${String(fields['kind'] ?? '')} は書けません (${ONBOARD_KINDS.join(' ')})`);
  }
  const along = reader.number(fields, 'along', at('along'));
  if (fields['along'] === undefined) reader.error(at('along'), `${at('along').join('.')}: がありません (n/2 番のピンから 1 番の側へ戻る量。ピッチ数)`);
  const across = reader.number(fields, 'across', at('across')) ?? 0;
  checkRange(reader, along, at('along'));
  checkRange(reader, across, at('across'));

  const side = pick(reader, fields['side'], at('side'), SIDES) ?? 'front';
  const run = pick(reader, fields['run'], at('run'), RUNS) ?? 'along';
  const count = reader.number(fields, 'count', at('count')) ?? 1;
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) reader.error(at('count'), `${at('count').join('.')}: は 1〜${MAX_COUNT} の整数です`);
  const step = reader.number(fields, 'step', at('step')) ?? 1;
  if (step === 0 || Math.abs(step) > MAX_REACH) reader.error(at('step'), `${at('step').join('.')}: は 0 でないピッチ数です (負なら並びを逆の端から数える)`);
  const first = readFirst(reader, fields, at('first'), kind, count);
  const size = readSize(reader, fields['size'], at('size'), kind);
  const pinNames = readPins(reader, fields['pins'], at('pins'));
  const note = readNote(reader, fields['note'], at('note'), pinNames);

  if (name === undefined || kind === undefined || along === undefined || pinNames === undefined) return undefined;
  if (kind === 'slot' && size === undefined) return undefined;
  return {
    name, kind, along, across, side, count, step, run, ...(first === undefined ? {} : { first }), ...(size === undefined ? {} : { size }), pins: pinNames,
    ...(note === undefined ? {} : { note }),
  };
}

function readName(
  reader: Reader, value: unknown, path: Path, taken: ReadonlySet<string>, seen: ReadonlySet<string>,
): string | undefined {
  if (typeof value !== 'string' || !NAME.test(value.trim())) {
    reader.error(path, `${path.join('.')}: は英数字と _ で書きます (S1、LED、TF)`);
    return undefined;
  }
  const name = value.trim();
  const upper = name.toUpperCase();
  if (upper === RESERVED) reader.error(path, `${name} は部品の行の onboard=none と取り違えるので、名前にできません`);
  else if (taken.has(upper)) reader.error(path, `${name} がヘッダのピンかパッドの名前と同じです。線の端の名前がどれを指すか分からないので変えます`);
  else if (seen.has(upper)) reader.error(path, `${name} が 2 回あります`);
  else return name;
  return undefined;
}

function pick<T extends string>(reader: Reader, value: unknown, path: Path, choices: readonly T[]): T | undefined {
  if (value === undefined) return undefined;
  const found = choices.find((one) => one === value);
  if (found === undefined) reader.error(path, `${path.join('.')}: ${String(value)} は書けません (${choices.join(' ')})`);
  return found;
}

function checkRange(reader: Reader, value: number | undefined, path: Path): void {
  if (value !== undefined && Math.abs(value) > MAX_REACH) reader.error(path, `${path.join('.')}: は −${MAX_REACH}〜${MAX_REACH} ピッチです`);
}

/**
 * 並びの最初の番号。形の中に刷るので、`led` にだけ、最後の番号が 1 桁に収まるように書く。
 * **書かなければ、2 個以上の LED の並びは 0 から** (Verilog の `led[0]` と合う)。並びの向きを確かめていないボードは
 * `first: none` で番号を出さない (違う番号を図に載せないため)。
 */
function readFirst(
  reader: Reader, fields: Readonly<Record<string, unknown>>, path: Path, kind: OnboardKind | undefined, count: number,
): number | undefined {
  if (fields['first'] === undefined) return kind === 'led' && count > 1 && count - 1 <= MAX_NUMBER ? 0 : undefined;
  if (kind === 'led' && fields['first'] === NO_NUMBER) return undefined;
  const first = reader.number(fields, 'first', path);
  if (first === undefined) return undefined;
  if (kind !== 'led') {
    reader.error(path, `${path.join('.')}: は led にだけ書きます (並びの最初の番号)`);
    return undefined;
  }
  if (!Number.isInteger(first) || first < 0 || first + count - 1 > MAX_NUMBER) {
    reader.error(path, `${path.join('.')}: は 0 以上の整数で、並びの最後の番号が ${MAX_NUMBER} までに収まるように書きます (番号を出さないなら ${NO_NUMBER})`);
    return undefined;
  }
  return first;
}

/** `slot` の大きさ (`[5, 5.5]`)。`slot` には要り、ほかの種類には書かない (形が種類で決まるので)。 */
function readSize(reader: Reader, value: unknown, path: Path, kind: OnboardKind | undefined): readonly [number, number] | undefined {
  if (value === undefined) {
    if (kind === 'slot') reader.error(path, `${path.join('.')}: がありません (slot の大きさ。列に沿う向き, またぐ向きのピッチ数: [5, 5.5])`);
    return undefined;
  }
  if (kind !== 'slot') {
    reader.error(path, `${path.join('.')}: は slot にだけ書きます (ほかの種類は形が決まっています)`);
    return undefined;
  }
  const [a, b] = Array.isArray(value) ? value : [];
  const good = (one: unknown): one is number => typeof one === 'number' && one > 0 && one <= MAX_REACH;
  if (!Array.isArray(value) || value.length !== 2 || !good(a) || !good(b)) {
    reader.error(path, `${path.join('.')}: は 2 つの正のピッチ数で書きます ([5, 5.5])`);
    return undefined;
  }
  return [a, b];
}

/** お知らせに添える注。つながるピンが無い部品には書かない (出る場所が無いので)。 */
function readNote(reader: Reader, value: unknown, path: Path, pins: readonly string[] | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim() === '' || value.includes('\n') || value.length > MAX_NOTE) {
    reader.error(path, `${path.join('.')}: は ${MAX_NOTE} 字までの 1 行の文で書きます`);
    return undefined;
  }
  if (pins !== undefined && pins.length === 0) {
    reader.error(path, `${path.join('.')}: は pins: のある部品にだけ書きます (そのピンを使ったときのお知らせに添えるので)`);
    return undefined;
  }
  return value.trim();
}

function readPins(reader: Reader, value: unknown, path: Path): readonly string[] | undefined {
  if (value === undefined) return [];
  const list = reader.list(value, path, `${path.join('.')}:`);
  if (list === undefined) return undefined;
  if (list.length > MAX_ONBOARD_PINS) reader.error(path, `${path.join('.')}: は ${MAX_ONBOARD_PINS} 本までです`);
  let good = true;
  list.forEach((pin, index) => {
    if (NAME.test(pin)) return;
    reader.error([...path, index], `ピンの名前 ${pin} は英数字と _ で書きます (IO88)`);
    good = false;
  });
  return good ? list : undefined;
}
