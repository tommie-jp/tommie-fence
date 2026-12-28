import { twoLeadEnd, twoLeadEndNames } from 'fence-kit';
import { DEFAULT_STANDARD, partAnchorPoint } from '../draw/drawCircuit.ts';
import { DEFAULT_WIRE_WIDTH } from '../draw/layout.ts';
import { PT_PER_CM } from '../draw/metrics.ts';
import { fenceError, safeToken } from '../errors.ts';
import { LIMITS } from '../limits.ts';
import { DEFAULT_PITCH } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import { lookupPartType, lookupPin, partTypeOf, resolvePartTypeName } from '../parts.ts';
import type { FenceError, PartSpec, StyleSpec } from '../types.ts';
import { readPinReference } from './pinReference.ts';
import type { Points } from './readAddress.ts';

/**
 * 部品の番地に書いた**ピン** (`R2: resistor Q1.C 5,1 1k`) を、番地に直す (52 の docs/223 の A3)。
 *
 * ピンの位置は記号の形で決まり、番地の目盛りに乗らない。書き手に数えさせずに、ここで
 * **描き手と同じ数え方** (`partAnchorPoint`) で出す。直した番地は `points:` の名前と同じ表に足すので、
 * 1 行の読み手は名前と区別しない。つながりは `model/circuit.ts` が見る (番地が同じだけでは、ピンとつながらない)。
 *
 * 書く順は問わない (指した部品が下にあってもよい)。互いを指し合ったら、どちらも決まらないので断る。
 */

export type PinPlaces = {
  /** `points:` の名前に、部品の行に書かれたピンを足した表。 */
  readonly points: Points;
  /** 直せなかったピン → 理由。 */
  readonly problems: ReadonlyMap<string, string>;
};

/** 部品の 1 行の字 (`resistor Q1.C 5,1 1k`)。マップ形式の機器は null (番地にピンは書けないが、指される側にはなる)。 */
export type RawParts = ReadonlyMap<string, string | null>;

/** 番地を書く欄に書かれたピン。**2 端子と 1 端子の部品だけ** — 多端子の番地は記号の中心で、ピンに重ねる意味が無い。 */
function refsOn(text: string | null): readonly string[] {
  const [kind = '', ...rest] = (text ?? '').trim().split(/\s+/);
  const name = resolvePartTypeName(kind);
  const shape = name === null ? null : lookupPartType(name)?.kind;
  if (shape !== 'two-terminal' && shape !== 'one-terminal') return [];
  return rest.slice(0, shape === 'two-terminal' ? 2 : 1).filter((token) => !token.includes(',') && readPinReference(token) !== null);
}

const rounded = (value: number): number => Number(value.toFixed(LIMITS.addressDecimals));

/** 読めた部品の、そのピンの番地。無いピンなら理由。 */
function placeOf(part: PartSpec, pin: string, style: StyleSpec): Address | string {
  if (part.kind === 'two-terminal') {
    const end = twoLeadEnd(part.type, pin);
    if (end !== null) return end === 0 ? part.from : part.to;
  }
  const type = partTypeOf(part);
  const anchor = type === null ? null : lookupPin(type, pin);
  if (anchor === null) {
    const names = part.kind === 'two-terminal' ? ` (${twoLeadEndNames(part.type)})` : '';
    return `${safeToken(part.id)} にピン ${safeToken(pin)} はありません${names}`;
  }
  const pitch = style.pitch ?? DEFAULT_PITCH;
  const point = partAnchorPoint(part, anchor, pitch, style.standard ?? DEFAULT_STANDARD, style.wireWidth ?? DEFAULT_WIRE_WIDTH);
  if (point === null) return `${safeToken(part.id)} のピン ${safeToken(pin)} の位置が決まりません`;
  // 描き手の座標は 1,1 が原点で y が上向き。番地の中身は 0 始まり。
  const at = { row: rounded(-point.y / (pitch * PT_PER_CM)), col: rounded(point.x / (pitch * PT_PER_CM)) };
  return at.row < 0 || at.col < 0
    ? `${safeToken(part.id)} のピン ${safeToken(pin)} は番地の外 (1,1 より上か左) にあります。${safeToken(part.id)} を右か下へずらします`
    : at;
}

export function readPinPlaces(
  raw: RawParts,
  points: Points,
  style: StyleSpec,
  parse: (id: string, points: Points) => PartSpec | null,
): PinPlaces {
  const known = new Map(points);
  const problems = new Map<string, string>();
  const active = new Set<string>();

  const resolve = (token: string): void => {
    if (known.has(token) || problems.has(token)) return;
    const ref = readPinReference(token);
    if (ref === null) return;
    const text = raw.get(ref.part);
    if (text === undefined) {
      problems.set(token, `部品 ${safeToken(ref.part)} がありません`);
      return;
    }
    if (active.has(ref.part)) {
      problems.set(token, `${safeToken(token)} の場所が決まりません (部品どうしが互いのピンを番地に書いています。どちらかは番地で書きます)`);
      return;
    }
    active.add(ref.part);
    refsOn(text).forEach(resolve);
    active.delete(ref.part);
    if (problems.has(token)) return;

    const part = parse(ref.part, known);
    const place = part === null ? `部品 ${safeToken(ref.part)} が読めないので、${safeToken(token)} の場所が決まりません` : placeOf(part, ref.pin, style);
    if (typeof place === 'string') problems.set(token, place);
    else known.set(token, place);
  };

  for (const [id, text] of raw) {
    active.add(id);
    refsOn(text).forEach(resolve);
    active.delete(id);
  }
  return { points: known, problems };
}

/**
 * 配線の端で、1 端子の記号 (`port` `ground` `vcc` …) を名前だけで指せるようにした表 (`- R1.2 -- G1`)。
 * **同じ名前の記号が 2 つ以上あれば足さない** — つながりは同じでも、どちらへ線を引くかが決まらない。
 */
export function withSymbolNames(points: Points, parts: readonly PartSpec[]): Points {
  const named = parts.filter((part) => parts.filter((other) => other.id === part.id).length === 1);
  return new Map([...named.flatMap((part) => (part.kind === 'one-terminal' ? [[part.id, part.at] as const] : [])), ...points]);
}

/** 番地として読めなかった、という返事を、ピンの場所が決まらなかった理由に言い直す。 */
export const explainPinPlaces = (errors: readonly FenceError[], problems: PinPlaces['problems']): FenceError[] =>
  errors.map((error) => {
    const reason = error.token === undefined ? undefined : problems.get(error.token);
    return reason === undefined ? error : fenceError(reason, error.line, error.related ?? null, error.token);
  });
