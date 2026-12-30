import { repeatedPinName, resolveDeviceModel, writtenPinsProblem } from 'fence-kit';
import { isMap, isScalar, isSeq } from 'yaml';
import type { Node, Pair } from 'yaml';
import { fail, ok, safeToken } from '../errors.ts';
import { LIMITS } from '../limits.ts';
import { IC3, NO_TURN, isChipType, isMapType, lookupPartType, partTypeNames } from '../parts.ts';
import type { Turn } from '../parts.ts';
import type { PartSpec, Result } from '../types.ts';
import { readAddress, readTurnWords } from './compact.ts';
import type { Points } from './compact.ts';

/**
 * 機器 (`device`) のマップ形式。**実体配線図の 2 つと同じ書き方**にしてある
 * (52 の docs/66 の段 1) — 同じ回路を 3 つのフェンスで書くとき、機器だけ
 * 書き方を覚え直さなくてよいように。
 *
 * ```yaml
 * M1:
 *   type: device
 *   at: d5
 *   label: HC-SR04
 *   pins: [VCC, TRIG, ECHO, GND]
 *   turn: mirror
 * ```
 *
 * 1 行形式は種類と番地と値を空白で並べるが、ピンの名前の並びは 1 行に畳めない。
 *
 * **3 ピンの IC (`type: ic3`) も同じ形で書く** — ピンの名前が品ごとに違うので、
 * 書き手が並べる (`pins: [+Vs, Vout, GND]`)。本数は 3 本ちょうど。
 *
 * **`dipN` `sipN` も書ける** — 型番の表に無い IC のピンに名前を付ける (52 の docs/231。決まりは
 * 基板のフェンスと同じ `fence-kit` の `writtenPins.ts`)。
 */

type LineOf = (node: Node | Pair | null | undefined) => number | null;

/** マップ形式で書ける鍵。 */
const KEYS = ['type', 'at', 'label', 'model', 'pins', 'turn'] as const;

/**
 * ピンの名前に使える字。**配線の端 (`M1.TRIG`) に書ける綴り**に絞る — `.` は部品と
 * ピンの区切り、空白は端点の区切りなので入れられない。`+` `-` は `V+` `1-` のために通す。
 */
const PIN_NAME = /^[\w+-]+$/;

/** `dipN` `sipN` のピンの名前。データシートの綴り (`/OE` `RST#` `P1.0` `VIN(5V)`) を通す。引用符・`\`・`,` は除く。 */
const CHIP_PIN_NAME = /^(?!.*["'`\\,])[!-~]+$/;

/** その長さ。基板のフェンスと同じ (`pinNameLength`)。 */
const CHIP_NAME_LENGTH = 24;

/** 数字だけの名前は番号 (`M1.2`) と取り違えるので断る。 */
const DIGITS = /^\d+$/;

const MIN_PINS = 2;

/** 3 ピンの IC のピンの本数。 */
const IC3_PINS = 3;

/**
 * 3 ピンの IC のピンの名前の長さ。**箱はレギュレータと同じ大きさ**で、左右の名前と
 * 下の縦の名前が真ん中で出会う。4 文字 (`Vout` `GNDA`) までは離れて読め、
 * 5 文字から触れる (図で確かめた)。よく使う名前 (`+Vs` `VCC` `OUT` `ADJ`) は収まる。
 */
const IC3_NAME_LENGTH = 4;

const textOf = (node: unknown): string | null => {
  if (!isScalar(node)) return null;
  const { value } = node;
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
};

export function parseDevicePart(
  id: string,
  node: unknown,
  line: number,
  lineOf: LineOf,
  points: Points,
): Result<PartSpec> {
  if (!isMap(node)) return fail(`部品 ${safeToken(id)} の中身が読めません`, line);

  const fields = new Map<string, Field>();
  for (const pair of node.items) {
    const key = textOf(pair.key);
    const at = lineOf(pair.key as Node) ?? line;
    if (key === null || !(KEYS as readonly string[]).includes(key)) {
      return fail(`部品 ${safeToken(id)} に ${safeToken(key ?? '?')} は書けません (${KEYS.join(' / ')})`, at, key ?? undefined);
    }
    fields.set(key, { value: pair.value, line: at });
  }

  const type = textOf(fields.get('type')?.value);
  if (type === null || !isMapType(type)) {
    return fail(
      `マップ形式で書けるのは type: device / ic3 / dipN / sipN だけです。ほかの部品は「${safeToken(id)}: 種類 番地 …」の 1 行で書きます`,
      // 指すのは部品の ID の行 (1 行形式で書き直す行)。
      line,
    );
  }

  if (isChipType(type)) {
    const problem = chipProblem(id, type, fields);
    if (problem !== null) return fail(problem, fields.get('model')?.line ?? line);
  }

  const atField = fields.get('at');
  const atToken = textOf(atField?.value);
  if (atField === undefined || atToken === null) return fail(`部品 ${safeToken(id)} の置き場 (at: 番地) を書きます`, line);
  const at = readAddress(atToken, atField.line, points);
  if (!at.ok) return at;

  const pinsField = fields.get('pins');
  const modelField = fields.get('model');
  const pins = modelField === undefined
    ? isChipType(type) ? readChipPins(id, type, pinsField, line) : readPins(id, pinsField, line)
    : readModelPins(id, modelField, pinsField, line);
  if (!pins.ok) return pins;
  if (type === IC3) {
    const checked = checkIc3Pins(pins.value, pinsField?.line ?? line);
    if (!checked.ok) return checked;
  }

  const written = readLabel(id, fields.get('label'));
  if (!written.ok) return written;
  // 型番を書いて label を書かなければ、箱の名前は型番。
  const label = written.value === null && modelField !== undefined
    ? textOf(modelField.value)?.trim() ?? null
    : written.value;
  const turn = readTurn(id, type, fields.get('turn'));
  if (!turn.ok) return turn;

  const modelName = modelField === undefined ? null : textOf(modelField.value)?.trim() ?? null;
  return ok({
    kind: 'multi-terminal', id, type, at: at.value, value: label,
    orientation: null, turn: turn.value, line, pinNames: pins.value,
    spelling: [atToken], written: type,
    ...(modelName === null ? {} : { model: { name: modelName, pins: pinsField !== undefined, label: written.value !== null } }),
  });
}

/** `dipN` `sipN` をマップ形式で書けない理由。無ければ null。 */
function chipProblem(id: string, type: string, fields: ReadonlyMap<string, Field>): string | null {
  if (lookupPartType(type) === null) {
    const family = partTypeNames().filter((name) => isChipType(name) && name.startsWith(type.slice(0, 3)));
    return `${safeToken(type)} はありません (${family.join(' / ')})`;
  }
  if (fields.has('model')) return `${type} の型番は label: に書きます (model: は機器 (device) と ic3 だけ)`;
  return fields.has('pins') ? null
    : `部品 ${safeToken(id)} のピンの名前 (pins: [名前, …]) を書きます。名前が要らなければ「${safeToken(id)}: ${type} 番地 [型番]」の 1 行で書きます`;
}

/** `dipN` `sipN` のピンの名前。**ピンの数だけ、1 番から順に**並べる。 */
function readChipPins(id: string, type: string, field: Field | undefined, line: number): Result<readonly string[]> {
  const read = readNames(field, line, CHIP_PIN_NAME, '半角の英数字と記号', CHIP_NAME_LENGTH);
  if (!read.ok) return read;
  const names = read.value;
  const at = field?.line ?? line;
  // 配線の端は大文字小文字を区別せずに引くので、`Q` と `q` も同じ名前。
  const repeated = repeatedPinName(names, type) ?? repeatedIgnoringCase([...new Set(names)]);
  if (repeated !== undefined) return fail(twice(repeated), at, repeated);
  const problem = writtenPinsProblem(names, Object.keys(lookupPartType(type)?.pins ?? {}).length, safeToken);
  return problem === null ? ok(names) : fail(`部品 ${safeToken(id)}: ${problem}`, at);
}

const repeatedIgnoringCase = (names: readonly string[]): string | undefined => {
  const lower = names.map((name) => name.toLowerCase());
  return names.find((_, index) => lower.indexOf(lower[index] ?? '') !== index);
};

const twice = (name: string): string => `ピンの名前 ${safeToken(name)} が 2 回あります (大文字小文字は区別しません)`;

/** ピンの名前の字。YAML が数と読む名前 (`1.10`) は、書いたとおりの綴りを取る。 */
const nameOf = (node: unknown): string | null =>
  (isScalar(node) && typeof node.value === 'number' ? node.source ?? String(node.value) : textOf(node));

/** `pins:` の並びを字にする。1 つずつの綴りだけを見る。 */
function readNames(field: Field | undefined, line: number, pattern: RegExp, letters: string, longest: number = LIMITS.idLength): Result<readonly string[]> {
  if (!isSeq(field?.value)) return fail('pins は [VCC, GND] のように名前を並べて書きます', field?.line ?? line);
  const names = field.value.items.map(nameOf);
  const bad = names.findIndex((name) => name === null || !pattern.test(name) || name.length > longest);
  if (bad >= 0) {
    return fail(`ピンの名前 ${safeToken(names[bad] ?? '?')} は使えません (${letters} だけの ${longest} 文字まで)`, field.line, names[bad] ?? undefined);
  }
  return ok(names.filter((name) => name !== null));
}

type Field = { readonly value: unknown; readonly line: number };

/**
 * 型番 (`model:`) からピンを決める。`pins:` が無ければ表の全部、あれば書いた名前だけ
 * (表に無い名前は断る。fence-kit の `resolveDeviceModel`。実体配線図の 2 つと同じ決まり)。
 */
function readModelPins(id: string, modelField: Field, pinsField: Field | undefined, line: number): Result<readonly string[]> {
  const model = textOf(modelField.value);
  if (model === null || model.trim() === '') return fail(`部品 ${safeToken(id)} の model は型番の字で書きます`, modelField.line);
  const written = pinsField === undefined ? null : readPins(id, pinsField, line);
  if (written !== null && !written.ok) return written;
  const resolved = resolveDeviceModel(model, written === null ? null : written.value);
  if (!resolved.ok) return fail(resolved.message, resolved.token === model ? modelField.line : pinsField?.line ?? line, resolved.token);
  return ok(resolved.names);
}

/** 3 ピンの IC のピン: **ちょうど 3 本**で、どれも箱に収まる長さ。 */
function checkIc3Pins(names: readonly string[], line: number): Result<readonly string[]> {
  if (names.length !== IC3_PINS) {
    return fail(`${IC3} のピンは ${IC3_PINS} 本です (1 = 左、2 = 下、3 = 右の順に名前を並べます)`, line);
  }
  const tooLong = names.find((name) => [...name].length > IC3_NAME_LENGTH);
  if (tooLong !== undefined) {
    return fail(`${IC3} のピンの名前は ${IC3_NAME_LENGTH} 文字までです (${safeToken(tooLong)} は箱に収まりません)`, line, tooLong);
  }
  return ok(names);
}

/** 箱の中に書く名前 (任意)。 */
function readLabel(id: string, field: Field | undefined): Result<string | null> {
  if (field === undefined) return ok(null);
  const label = textOf(field.value);
  if (label === null) return fail(`部品 ${safeToken(id)} の label は字で書きます`, field.line);
  if ([...label].length > LIMITS.valueLength) return fail(`label が長すぎます (${LIMITS.valueLength} 文字まで)`, field.line);
  return ok(label);
}

/** 向き (任意)。1 行形式と同じ語。 */
function readTurn(id: string, type: string, field: Field | undefined): Result<Turn> {
  if (field === undefined) return ok(NO_TURN);
  const words = textOf(field.value);
  if (words === null) return fail(`部品 ${safeToken(id)} の turn は向きの語で書きます`, field.line);
  return readTurnWords(type, words.trim().split(/\s+/), field.line);
}

function readPins(
  id: string,
  field: Field | undefined,
  line: number,
): Result<readonly string[]> {
  if (field === undefined) return fail(`部品 ${safeToken(id)} のピンの名前 (pins: [名前, …]) を書きます`, line);
  const read = readNames(field, line, PIN_NAME, '英数字と _ + -');
  if (!read.ok) return read;
  const names = read.value;

  const digits = names.find((name) => DIGITS.test(name));
  if (digits !== undefined) {
    return fail(`ピンの名前 ${safeToken(digits)} は数字だけなので使えません (番号は ${safeToken(id)}.${digits} で指せます)`, field.line, digits);
  }
  const repeated = repeatedIgnoringCase(names);
  if (repeated !== undefined) return fail(twice(repeated), field.line, repeated);

  if (names.length < MIN_PINS) return fail(`ピンは ${MIN_PINS} 本から書けます`, field.line);
  if (names.length > LIMITS.devicePins) return fail(`ピンは ${LIMITS.devicePins} 本までです`, field.line);
  return ok(names);
}
