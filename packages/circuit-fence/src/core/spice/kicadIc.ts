import { kicadUnitId } from 'fence-kit';
import { KICAD, kicadUnitOf } from '../kicadPart.ts';
import type { KicadUnit } from '../kicadPart.ts';
import type { MultiTerminalPart, PartSpec } from '../types.ts';
import { PLAIN_AMP, TIMER_PINS, ampFamilyOf, timerFamilyOf } from './ics.ts';
import type { AmpChip } from './ics.ts';
import type { PinNode, SettingOf } from './placeIc.ts';
import type { SpiceSetting } from './spec.ts';

/**
 * KiCad の記号で描いたオペアンプ・比較器・555 を、**記号のピンの名前で**モデルにつなぐ。
 *
 * 公式のライブラリでは、増幅の回路ごとのユニットは `+` `-` と名前の無い出力、電源は `V+` `V-` と決まっている。番号では結ばない
 * (同じ型番でもパッケージで違う)。この形でない記号は null で、呼ぶ側が断る。
 *
 * 型番は、記号に添えた値 → 記号の名前の順。値の型番のモデルが無ければ、記号の名前のモデルに**黙って替えず**に null を返す。
 */
export type KicadChip = {
  /** 記号に書かれた型番と、使うモデルの名前。 */
  readonly written: string;
  readonly model: string;
  /** モデルにつなぐピンの名前と、モデルに無いピンの名前。 */
  readonly stray: readonly string[];
  /** ピンの名前 → 節点。つながっていなければ null、図に無ければ undefined。別々のネットなら `clash` に入る。 */
  readonly nodeOf: (name: string) => string | null | undefined;
  readonly clash: readonly string[];
};
export type KicadAmp = KicadChip & { readonly chip: AmpChip; readonly isPlain: boolean };

/** 型番の決まっていない、汎用のオペアンプの記号。 */
const PLAIN_SYMBOL = /^(Simulation_SPICE\/OPAMP|Amplifier_Operational\/Opamp_(Dual|Quad))$/;

export const letterOf = (id: string): string => kicadUnitId(id)?.letters ?? '';

/** 同じ箱に入っている KiCad のユニット (`U2A` `U2B` `U2C`)。ユニットの無い部品は自分だけ。 */
export function unitsOf(part: MultiTerminalPart, parts: readonly PartSpec[], settingOf: SettingOf): readonly MultiTerminalPart[] {
  const unit = part.type === KICAD ? kicadUnitOf(part.id, part.value) : null;
  if (unit === null || unit.symbol.units === 1) return [part];
  const base = kicadUnitId(part.id)?.base;
  return parts.filter((other): other is MultiTerminalPart =>
    other.kind === 'multi-terminal' && other.type === KICAD && other.value === part.value
    && kicadUnitId(other.id)?.base === base && settingOf(other).state !== 'off');
}

/** 記号の型番 (値 → 記号の名前)。 */
const writtenOf = (units: readonly MultiTerminalPart[]): { readonly value: string | undefined; readonly name: string } => ({
  value: units.find(({ kicadValue }) => kicadValue !== undefined)?.kicadValue,
  name: units[0]?.value?.split('/')[1] ?? '',
});

/**
 * 同じ箱のユニットに書いた設定を 1 つにまとめる (`vp=` も `gbw=` も、どのユニットに書いてもよい)。
 * 値の型番や数がユニットで食い違えば、どちらも選ばずに理由を返す。
 */
export function sharedSetting(units: readonly MultiTerminalPart[], settingOf: SettingOf): SpiceSetting | string {
  const written = units.filter(({ kicadValue }) => kicadValue !== undefined);
  const other = written.find(({ kicadValue }) => kicadValue !== written[0]?.kicadValue);
  const differs = (a: string, b: string, what: string): string => `${a} と ${b} で${what}が違います (同じ IC のユニットなので、そろえるか 1 つにだけ書きます)`;
  if (other !== undefined) return differs(written[0]?.id ?? '', other.id, '値の型番');
  const from = new Map<string, readonly [id: string, value: number]>();
  for (const unit of units) {
    for (const [key, value] of Object.entries(settingOf(unit).numbers)) {
      if (value === undefined) continue;
      const known = from.get(key);
      if (known !== undefined && known[1] !== value) return differs(known[0], unit.id, ` ${key}= `);
      from.set(key, known ?? [unit.id, value]);
    }
  }
  return { line: null, numbers: Object.fromEntries([...from].map(([key, [, value]]) => [key, value])) };
}

type Named = { readonly name: string; readonly anchor: string; readonly id: string };

/** 節点の引き方。同じ名前のピンが別々のネットにつながっていれば、その名前を控える。 */
function nodesOf(pins: readonly Named[], pinNode: PinNode): Pick<KicadChip, 'nodeOf' | 'clash'> {
  const found = new Map<string, readonly string[]>();
  for (const { name, anchor, id } of pins) {
    const node = pinNode(id, anchor);
    const known = found.get(name) ?? [];
    found.set(name, node === null || known.includes(node) ? known : [...known, node]);
  }
  return {
    nodeOf: (name) => (found.has(name) ? found.get(name)?.[0] ?? null : undefined),
    clash: [...found].filter(([, nodes]) => nodes.length > 1).map(([name]) => name),
  };
}

/** つながなくてよいピン (`NC` と、放熱のパッド)。 */
const isIdle = ({ pin }: KicadUnit['pins'][number]): boolean => pin.electrical === 'no_connect' || /^(NC|EP|PAD)$/i.test(pin.name);
const isOutput = ({ pin }: KicadUnit['pins'][number]): boolean => pin.electrical === 'output' || pin.electrical === 'open_collector';

/** オペアンプか比較器として読む。形が違うか、型番のモデルが無ければ null。 */
export function kicadAmpOf(units: readonly MultiTerminalPart[], pinNode: PinNode): KicadAmp | null {
  const [first] = units;
  if (first === undefined || first.type !== KICAD) return null;
  const { value, name } = writtenOf(units);
  const isPlain = PLAIN_SYMBOL.test(first.value ?? '');
  const family = ampFamilyOf(value ?? (isPlain ? '' : name));
  if (family === null && !isPlain) return null;

  const channels: AmpChip['channels'][number][] = [];
  const named: Named[] = [];
  const stray: string[] = [];
  for (const { id, value: ref } of units) {
    const pins = kicadUnitOf(id, ref)?.pins.filter((placed) => !isIdle(placed)) ?? [];
    const [inp, inn, out] = [pins.filter(({ pin }) => pin.name === '+'), pins.filter(({ pin }) => pin.name === '-'), pins.filter(isOutput)];
    // 1 つのユニットに 2 回路分のピンがある記号は、組が決まらない。
    if (Math.max(inp.length, inn.length, out.length) > 1 || new Set([inp.length, inn.length, out.length]).size > 1) return null;
    const label = (what: string): string => (units.length === 1 ? what : `${id} の ${what}`);
    if (out.length === 1) channels.push({ inp: label('+'), inn: label('-'), out: label('出力') });
    for (const placed of pins) {
      const role = inp.includes(placed) ? label('+') : inn.includes(placed) ? label('-') : out.includes(placed) ? label('出力') : placed.pin.name;
      named.push({ name: role, anchor: placed.anchor, id });
      if (role === placed.pin.name && !['+', '-', 'V+', 'V-'].includes(role) && !stray.includes(role)) stray.push(role);
    }
  }
  if (channels.length === 0) return null;
  const { nodeOf, clash } = nodesOf(named, pinNode);
  return {
    written: value ?? name, model: family?.name ?? 'PLAIN', isPlain: family === null,
    chip: { amp: family?.amp ?? PLAIN_AMP, plus: 'V+', minus: 'V-', channels },
    stray: stray.filter((pin) => typeof nodeOf(pin) === 'string'), nodeOf, clash,
  };
}

/** 記号が、電源の電圧を書けるオペアンプか比較器か。`plain` は型番の決まっていない記号。型番は同じ箱のどのユニットに書いてもよい。 */
export function kicadAmpKind(part: MultiTerminalPart, parts: readonly PartSpec[]): 'plain' | 'known' | null {
  const { value, name } = writtenOf(unitsOf(part, parts, () => ({ line: null, numbers: {} })));
  if (PLAIN_SYMBOL.test(part.value ?? '')) return 'plain';
  return ampFamilyOf(value ?? name) === null ? null : 'known';
}

/** 555 のピンの、KiCad での呼び名。後ろの短い名前は、KiCad 5 までの `Timer:NE555` の物。 */
const TIMER_NAMES: Readonly<Record<(typeof TIMER_PINS)[number], readonly string[]>> = {
  GND: ['GND'], TRIG: ['TRIG', 'TR'], OUT: ['OUT', 'Q'], RESET: ['RESET', '~{RST}', '~{RESET}', 'RST', 'R', '~R'],
  CONT: ['CONT', 'CV'], THRES: ['THRES', 'THR'], DISCH: ['DISCH', 'DIS'],
};
const TIMER_POWER = ['VCC', 'VDD'];

/** 555 として読む。`nodeOf` は `TIMER_PINS` の名前と、モデルの電源のピンの名前 (`power`) で引ける。 */
export function kicadTimerOf(part: MultiTerminalPart, pinNode: PinNode): KicadChip | null {
  const unit = part.type === KICAD ? kicadUnitOf(part.id, part.value) : null;
  if (unit === null || unit.symbol.units !== 1) return null;
  const { value, name } = writtenOf([part]);
  const family = timerFamilyOf(value ?? name);
  if (family === null) return null;
  const roles: Readonly<Record<string, readonly string[]>> = { ...TIMER_NAMES, [family.power]: TIMER_POWER };
  const pins = unit.pins.filter((placed) => !isIdle(placed)).map(({ pin, anchor }) =>
    ({ name: Object.keys(roles).find((role) => roles[role]?.includes(pin.name)) ?? '', anchor, id: part.id }));
  // 知らない名前のピンがあるか、足りないピンがあれば、555 の形ではない。
  if (pins.some((pin) => pin.name === '') || Object.keys(roles).some((role) => !pins.some((pin) => pin.name === role))) return null;
  return { written: value ?? name, model: family.name, stray: [], ...nodesOf(pins, pinNode) };
}
