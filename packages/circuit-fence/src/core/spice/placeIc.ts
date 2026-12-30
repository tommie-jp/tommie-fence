import { lookupPinout } from 'fence-kit';
import { safeToken } from '../errors.ts';
import { lookupIcPinout } from '../icLayouts.ts';
import { KICAD, kicadUnitOf } from '../kicadPart.ts';
import { DIP_SWITCHES, IC, lookupPartType } from '../parts.ts';
import type { FenceError, MultiTerminalPart, PartSpec } from '../types.ts';
import { AMPS, PLAIN_AMP, TIMERS, TIMER_PINS, ampFamilyOf, comparator, isComparator, opAmp, regulator, regulatorOf, timer555 } from './ics.ts';
import type { AmpChip, AmpModel, ComparatorModel, Subcircuit } from './ics.ts';
import { kicadAmpKind, kicadAmpOf, kicadTimerOf, letterOf, sharedSetting, unitsOf } from './kicadIc.ts';
import type { KicadAmp } from './kicadIc.ts';
import { KIND_OF } from './models.ts';
import type { SpiceSetting } from './spec.ts';
import { UJT_PINS, kicadUjtOf, ujt } from './ujt.ts';
import type { KicadUjt } from './ujt.ts';

/**
 * 回路図の IC を、内蔵のモデル (`ics.ts`) につなぐ。
 *
 * **足は番号ではなく、部品カードの名前で結ぶ** — 結び違えるとエラーにならずに違う数が出る。
 * モデルに無い足に線がつながっていたら断る (黙って無視すると、別の回路の答えになる)。
 */

/** 書き出しの入れ物のうち、ここで使う分 (`deck.ts` の `Deck`)。 */
export type IcDeck = {
  readonly quiet: string;
  readonly conducts: (readonly [string, string])[];
  readonly refused: FenceError[];
  refuse(part: PartSpec, message: string): void;
  assume(message: string, line?: number | null): void;
  node(base: string): string;
  add(letter: string, part: string, rest: string, listed?: boolean): string;
  /** IC のモデルを書いて、名前を返す。`part` はそれを使う部品。 */
  icModel(part: string, sub: Subcircuit): string;
  option(text: string): void;
};

/** 足のアンカーから節点を引く口。配線から指されていなければ null。 */
export type PinNode = (part: string, anchor: string) => string | null;
export type SettingOf = (part: PartSpec) => SpiceSetting;

/** 開閉する物とトランス。`state=off` が「外す」に読めないので受けない。 */
const SWITCHING: readonly string[] = ['transformer', 'transformer-ct', 'transformer-ct2', 'spdt', 'slide-switch', 'relay', ...DIP_SWITCHES];

/** `state=off` と書けば、外して計算できる種類 (IC・ロジック・マイコンボード・機器など)。 */
export const canLeaveOut = (type: string): boolean =>
  lookupPartType(type)?.kind === 'multi-terminal' && KIND_OF[type] === undefined && !SWITCHING.includes(type);

const leaveOutHint = (id: string): string => `外して計算するなら spice: に ${id}: state=off と書きます`;

/** 箱で描いた IC。名前と番号の対応は部品カードから。 */
type Chip = {
  readonly model: string;
  readonly names: readonly string[];
  /** 足の名前 → 節点。`null` はつながっていない足。図に描かれていないユニットの足は `undefined`。 */
  readonly nodeOf: (name: string) => string | null | undefined;
};

/** 部品カードにある IC なら、足の引き方を作る。カードの無い型番は null。 */
function chipOf(part: MultiTerminalPart, pinNode: PinNode): Chip | null {
  const count = Number(/^dip(\d+)$/.exec(part.type)?.[1] ?? 0);
  const pinout = part.type === IC ? lookupIcPinout(part.value) : lookupPinout(part.value, count);
  if (pinout === null) return null;
  return { model: pinout.model, names: pinout.names, nodeOf: (name) => pinNode(part.id, `pin ${pinout.names.indexOf(name) + 1}`) };
}

/** `pins:` に書いた名前のうち、部品カードでは別の番号のピンの名前。**どちらが正しいか決められない**ので、黙って片方で回さない。 */
const movedPin = (part: MultiTerminalPart, { names }: Chip): string | undefined => {
  const known = names.map((name) => name.toLowerCase());
  return part.pinNames?.find((name, index) => {
    const lower = name.toLowerCase();
    return lower !== 'nc' && known[index] !== lower && known.includes(lower);
  });
};

/** 三端子レギュレーターの足 (`regulator` の記号は IN・GND・OUT。LM317 では GND の足が ADJ)。 */
const REGULATOR_ANCHORS: readonly string[] = ['pin 1', 'pin 2', 'pin 3'];

/**
 * KiCad の三端子レギュレーター。型番は部品カードから、カードが無ければ記号の名前から (`LM7805_TO220` → `LM7805`)。
 * **ピンは KiCad の名前で結ぶ** — 同じ 78xx でもパッケージで番号の並びが違う。3 本でないか、名前が揃わなければ null。
 */
function kicadRegulatorOf(part: MultiTerminalPart): { readonly model: string; readonly anchors: readonly string[] } | null {
  const unit = part.type === KICAD && part.value?.startsWith('Regulator_Linear/') ? kicadUnitOf(part.id, part.value) : null;
  if (unit === null) return null;
  const anchors = [['IN', 'VI'], ['GND', 'ADJ'], ['OUT', 'VO']].flatMap((names) => unit.pins.filter(({ pin }) => names.includes(pin.name)).slice(0, 1).map(({ anchor }) => anchor));
  return anchors.length === 3 ? { model: part.kicadValue ?? unit.card ?? (unit.ref.split('/')[1] ?? '').replace(/_.*$/, ''), anchors } : null;
}

/** モデルに無い足に線がつながっていれば、その名前。`NC` は数えない。 */
const strayPins = (chip: Chip, known: readonly string[]): readonly string[] =>
  chip.names.filter((name) => name !== 'NC' && !known.includes(name) && typeof chip.nodeOf(name) === 'string');

/** 型番の書かれ方。`LM358P` を LM358 のモデルで回すときは、両方を言う。 */
const spelled = (part: MultiTerminalPart, model: string): string => {
  const written = part.kicadValue ?? (part.value ?? '').split('/').at(-1) ?? '';
  return written.toUpperCase() === model ? model : `${safeToken(written)} → ${model}`;
};
const OWN = 'を、自分で書いた代表値のモデルで回します (メーカーのモデルではない。';

function placeTimer(deck: IcDeck, part: MultiTerminalPart, chip: Pick<Chip, 'model' | 'nodeOf'>): void {
  const { timer, power } = TIMERS[chip.model] as (typeof TIMERS)[string];
  const pins = TIMER_PINS.map((name) => chip.nodeOf(name) ?? null);
  const supply = chip.nodeOf(power) ?? null;
  const loose = [...TIMER_PINS.filter((name, index) => pins[index] === null && !['OUT', 'CONT', 'DISCH'].includes(name)), ...(supply === null ? [power] : [])];
  if (loose.length > 0 || supply === null) {
    deck.refuse(part, `つながっていない足があります: ${loose.join(' / ')}${loose.includes('RESET') ? ` (RESET は使わないなら ${power} につなぎます)` : ''}`);
    return;
  }
  const nodes = pins.map((node) => node ?? deck.node('open'));
  const [gnd = '0', , out = '', , cont = '', , disch = ''] = nodes;
  deck.add('X', part.id, `${[...nodes, supply].join(' ')} ${deck.icModel(part.id, timer555(chip.model, timer, deck.quiet))}`);
  deck.conducts.push([supply, cont], [cont, gnd], [out, gnd], [disch, gnd]);
  // 切り替わりの時刻のずれを詰める (ngspice の既定は 7。LTspice の既定が 1)。
  deck.option('trtol=1');
  deck.assume(`${part.id} (${spelled(part, chip.model)}) ${OWN}しきい値は電源の 1/3 と 2/3、出力の H は電源より ${timer.drop} V 低い所から)。`
    + '動作点と dc では前の状態を覚えず、TRIG が低いときだけ H とします (発振する回路の動作点は意味を持ちません)', part.line);
}

/** オペアンプか比較器の IC。`name` は `.subckt` の名前。 */
type Amps = Pick<Chip, 'nodeOf'> & { readonly chip: AmpChip; readonly name: string; readonly words: string };

function placeAmps(deck: IcDeck, part: MultiTerminalPart, { nodeOf, chip, name, words }: Amps, setting: SpiceSetting): void {
  const { amp, plus, minus, channels } = chip;
  // 電源のユニットを描いていない KiCad の図だけ、電圧を spice: から受ける。
  const drawn = nodeOf(plus) !== undefined;
  const supply = drawn ? null : supplyOf(deck, part, setting);
  const [vp, vn] = [nodeOf(plus) ?? supply?.vp ?? null, nodeOf(minus) ?? supply?.vn ?? null];
  if (!drawn && supply === null) {
    deck.refuse(part, `電源のユニットが図にありません (描くか、spice: に ${part.id}: vp=5 vn=0 と電源の電圧を書きます)`);
    return;
  }
  if (vp === null || vn === null) {
    if (drawn) deck.refuse(part, `電源の足がつながっていません: ${[vp === null ? plus : '', vn === null ? minus : ''].filter((pin) => pin !== '').join(' / ')}`);
    return;
  }
  if (drawn && (setting.numbers.vp !== undefined || setting.numbers.vn !== undefined)) deck.assume(`${part.id} は電源の足がつながっているので、vp= と vn= は使いません`, part.line);
  const idle: string[] = [];
  let used = 0;
  for (const { inp, inn, out } of channels) {
    const [a, b, c] = [nodeOf(inp), nodeOf(inn), nodeOf(out)];
    if (typeof c !== 'string') {
      if (c === null) idle.push(out);
      continue;
    }
    if (typeof a !== 'string' || typeof b !== 'string') {
      deck.refuse(part, `つながっていない足があります: ${[typeof a === 'string' ? '' : inp, typeof b === 'string' ? '' : inn].filter((pin) => pin !== '').join(' / ')}`);
      continue;
    }
    used += 1;
    placeAmp(deck, part, { inp: a, inn: b, vp, vn, out: c }, name, amp);
  }
  if (used === 0 && deck.refused.length === 0) deck.refuse(part, `出力の足がどれもつながっていません (${leaveOutHint(part.id)})`);
  deck.assume(`${part.id}${words}${ampWords(amp)})${idle.length === 0 ? '' : `。出力 ${idle.join('・')} がつながっていない回路は数えていません`}`, part.line);
}

/** `gbw=` を書いたオペアンプの数と、名前に付ける印。 */
const withGbw = (amp: AmpModel, gbw: number | undefined): { readonly amp: AmpModel; readonly mark: string } =>
  (gbw === undefined ? { amp, mark: '' } : { amp: { ...amp, gbw }, mark: `_${String(gbw).replace(/[^A-Za-z0-9]/g, '_')}` });
export const GBW_PROBLEM = 'gbw は 0 より大きい値にします';
const STANDARD_AMP = 'は、型番のモデルが無いので標準のオペアンプで回します (';

/** KiCad の記号のオペアンプ・比較器。型番の決まっていない記号 (`Simulation_SPICE/OPAMP`) は、標準のオペアンプで回す。 */
function placeKicadAmps(deck: IcDeck, part: MultiTerminalPart, read: KicadAmp, setting: SpiceSetting): void {
  const { chip, model, written, isPlain, nodeOf } = read;
  if (isComparator(chip.amp)) return placeAmps(deck, part, { nodeOf, chip, name: `CMP_${model}`, words: ` (${spelled(part, model)}) ${OWN}` }, setting);
  if ((setting.numbers.gbw ?? 1) <= 0) return deck.refuse(part, GBW_PROBLEM);
  const { amp, mark } = withGbw(chip.amp, setting.numbers.gbw);
  const words = isPlain ? `${part.kicadValue === undefined ? '' : ` (${safeToken(written)})`} ${STANDARD_AMP}` : ` (${spelled(part, model)}) ${OWN}`;
  placeAmps(deck, part, { nodeOf, chip: { ...chip, amp }, name: `OPA_${model}${mark}`, words }, setting);
}

const ampWords = (model: AmpModel | ComparatorModel): string => {
  if (isComparator(model)) return `応答 ${Number((model.delay * 1e6).toPrecision(3))} µs・出力はオープンコレクタで、引き上げの抵抗が要る`;
  const { gbw, slew, high, low } = model;
  return `GBW ${gbw / 1e6} MHz${slew >= 1e9 ? '' : `・スルーレート ${slew / 1e6} V/µs`}・出力は ${high === 0 ? 'vp' : `+ 側の電源 − ${high} V`} から ${low === 0 ? 'vn' : `− 側の電源 + ${low * 1e3} mV`} まで`;
};

type AmpNodes = { readonly inp: string; readonly inn: string; readonly vp: string; readonly vn: string; readonly out: string };

function placeAmp(deck: IcDeck, part: PartSpec, { inp, inn, vp, vn, out }: AmpNodes, name: string, amp: AmpModel | ComparatorModel): void {
  const sub = isComparator(amp) ? comparator(name, amp, deck.quiet) : opAmp(name, amp, deck.quiet);
  deck.add('X', part.id, `${inp} ${inn} ${vp} ${vn} ${out} ${deck.icModel(part.id, sub)}`);
  deck.conducts.push([out, vn], [vp, vn]);
}

/** `vp=` と `vn=` の電圧の電源を足す。書いていなければ null (片方だけなら断って null)。 */
function supplyOf(deck: IcDeck, part: PartSpec, { numbers: { vp, vn } }: SpiceSetting): { readonly vp: string; readonly vn: string } | null {
  if (vp === undefined || vn === undefined) return null;
  const rail = (name: string, volts: number): string => {
    if (volts === 0) return '0';
    const node = deck.node('supply');
    deck.add('V', `rail_${part.id}_${name}`, `${node} 0 DC ${volts}`, false);
    deck.conducts.push([node, '0']);
    return node;
  };
  return { vp: rail('vp', vp), vn: rail('vn', vn) };
}

/** `vp=` と `vn=` の書き方の誤り。書いていなければ言わない。 */
export function supplyProblem(id: string, { numbers: { vp, vn } }: SpiceSetting): string | null {
  if (vp === undefined && vn === undefined) return null;
  if (vp === undefined || vn === undefined) return `vp= と vn= は両方書きます (片電源なら ${id}: vp=5 vn=0)`;
  return vp > vn ? null : `vp= は vn= より高い電圧にします (${id}: vp=5 vn=-5)`;
}

/** 値の型番が、モデルのある比較器か。 */
export function isComparatorName(value: string | null): boolean {
  const known = value === null ? null : ampFamilyOf(value);
  return known !== null && isComparator(known.amp);
}

/** `opamp` の記号。電源の電圧を `spice:` に書いたときだけ、振り切れるモデルになる。書いていなければ false (理想のモデルは呼ぶ側)。 */
export function placeOpampSymbol(deck: IcDeck, part: MultiTerminalPart, [inp, inn, out]: readonly [string, string, string], setting: SpiceSetting): boolean {
  if (setting.numbers.vp === undefined && setting.numbers.vn === undefined) return false;
  const supply = supplyProblem(part.id, setting) === null ? supplyOf(deck, part, setting) : null;
  if (supply === null) return true;
  const known = part.value === null ? null : ampFamilyOf(part.value);
  const nodes: AmpNodes = { inp, inn, vp: supply.vp, vn: supply.vn, out };
  if (known !== null && isComparator(known.amp)) { // 比較器は、電源を貰えばオープンコレクタの出力で回せる
    if (setting.numbers.gbw !== undefined) deck.refuse(part, `${known.name} は比較器なので、gbw= は効きません`);
    placeAmp(deck, part, nodes, `CMP_${known.name}`, known.amp);
    deck.assume(`${part.id} (${spelled(part, known.name)}) ${OWN}${ampWords(known.amp)})`, part.line);
    return true;
  }
  const { amp, mark } = withGbw(known === null ? PLAIN_AMP : known.amp as AmpModel, setting.numbers.gbw);
  placeAmp(deck, part, nodes, `OPA_${known?.name ?? 'PLAIN'}${mark}`, amp);
  const label = part.value === null ? '' : ` (${known === null ? safeToken(part.value) : spelled(part, known.name)})`;
  deck.assume(`${part.id}${label} ${known === null ? STANDARD_AMP : OWN}${ampWords(amp)})`, part.line);
  return true;
}

function placeRegulator(deck: IcDeck, part: MultiTerminalPart, model: string, pins: readonly (string | null | undefined)[]): boolean {
  const found = regulatorOf(model);
  if (found === null) return false;
  const [input, ref, out] = pins;
  const { name, regulator: numbers } = found;
  if (typeof input !== 'string' || typeof ref !== 'string' || typeof out !== 'string') {
    const names = ['IN', numbers.adjustable ? 'ADJ (記号の GND の足)' : 'GND', 'OUT'];
    deck.refuse(part, `つながっていない足があります: ${names.filter((_, index) => typeof pins[index] !== 'string').join(' / ')}`);
    return true;
  }
  deck.add('X', part.id, `${input} ${ref} ${out} ${deck.icModel(part.id, regulator(`REG_${name}`, numbers, deck.quiet))}`);
  deck.conducts.push([input, ref], [input, out], [out, ref]);
  deck.assume(`${part.id} (${spelled(part, name)}) ${OWN}${numbers.adjustable ? 'OUT と ADJ の間' : '出力'}は ${numbers.volts} V、入力は出力より ${numbers.dropout} V 高く要る、電流は ${numbers.limit} A まで。`
    + `発熱・過渡の速さ${numbers.adjustable ? '・最小の負荷電流' : ''}は無い)`, part.line);
  return true;
}

/** KiCad の記号の UJT。3 本ともつながっていなければ断る。 */
function placeUjt(deck: IcDeck, part: MultiTerminalPart, { written, model, numbers, isPlain, isP, anchors }: KicadUjt, pinNode: PinNode): void {
  const nodes = anchors.map((anchor) => pinNode(part.id, anchor));
  const loose = UJT_PINS.filter((_, index) => nodes[index] === null);
  const [e, b1, b2] = nodes;
  if (typeof e !== 'string' || typeof b1 !== 'string' || typeof b2 !== 'string') return deck.refuse(part, `つながっていない足があります: ${loose.join(' / ')}`);
  deck.add('X', part.id, `${e} ${b1} ${b2} ${deck.icModel(part.id, ujt(`UJT_${model}${isP ? '_P' : ''}`, numbers, isP, deck.quiet))}`);
  deck.conducts.push([e, b1], [b2, b1]);
  // オンに変わる所は速い。既定の解き方 (台形則・trtol=7) だと、電圧が行き過ぎて負に振れ、周波数もずれる。
  deck.option('trtol=1');
  deck.option('method=gear');
  const label = written === null ? '' : ` (${isPlain ? safeToken(written) : spelled(part, model)})`;
  const how = isPlain ? `は、型番のモデルが無いので標準の UJT (${model} の数) で回します (自分で書いた簡単なモデル。` : OWN;
  deck.assume(`${part.id}${label} ${how}スタンドオフ比 ${numbers.standoff}・ベース間 ${numbers.interbase / 1e3} kΩ。`
    + `${isP ? 'P 型は、同じ数の向きを逆にした物。' : ''}実物のスタンドオフ比は 1 本ずつ違い、周波数も変わります)`, part.line);
}

/**
 * IC 1 つを書き出す。内蔵のモデルが無ければ、理由と外し方を言って断る。
 * KiCad のユニットに分かれた IC は、先頭のユニットのときに箱ごと書き出し、残りのユニットでは何もしない。
 */
export function placeIc(deck: IcDeck, part: MultiTerminalPart, parts: readonly PartSpec[], pinNode: PinNode, settingOf: SettingOf): void {
  const units = unitsOf(part, parts, settingOf);
  if (units[0]?.id !== part.id) return;
  if (part.type === 'regulator' && part.value === null) return deck.refuse(part, `型番が要ります (7805 や LM317)。${leaveOutHint(part.id)}`);
  const linear = part.type === 'regulator' ? { model: part.value ?? '', anchors: REGULATOR_ANCHORS } : kicadRegulatorOf(part);
  if (linear !== null && placeRegulator(deck, part, linear.model, linear.anchors.map((anchor) => pinNode(part.id, anchor)))) return;
  const single = kicadUjtOf(part);
  if (single !== null) return placeUjt(deck, part, single, pinNode);
  const setting = sharedSetting(units, settingOf);
  if (typeof setting === 'string') return deck.refuse(part, setting);
  const strayed = (names: readonly string[]): boolean => {
    if (names.length > 0) deck.refuse(part, `モデルに無い足に線がつながっています: ${names.join(' / ')} (外すか、${leaveOutHint(part.id)})`);
    return names.length > 0;
  };
  const ampChip = kicadAmpOf(units, pinNode);
  const drawn = ampChip ?? kicadTimerOf(part, pinNode);
  if (drawn !== null) {
    if (strayed(drawn.stray)) return;
    if (drawn.clash.length > 0) return deck.refuse(part, `${drawn.clash.join(' / ')} のピンが、別々のネットにつながっています`);
    return ampChip === null ? placeTimer(deck, part, drawn) : placeKicadAmps(deck, part, ampChip, setting);
  }
  const chip = /^dip\d+$/.test(part.type) || part.type === IC ? chipOf(part, pinNode) : null;
  const moved = chip === null ? undefined : movedPin(part, chip);
  if (moved !== undefined) return deck.refuse(part, `pins: のピンの並びが、${safeToken(part.value ?? '')} の部品カードと違います (${safeToken(moved)} の番号)。どちらかを直すか、${leaveOutHint(part.id)}`);
  const amps = chip !== null && Object.hasOwn(AMPS, chip.model) ? AMPS[chip.model] as AmpChip : null;
  const isTimer = chip !== null && Object.hasOwn(TIMERS, chip.model);
  if (chip === null || (amps === null && !isTimer)) {
    const more = part.type === KICAD && units.length > 1 ? ` (${units.map(({ id }) => letterOf(id)).join('・')} の全部に)` : '';
    // 番地と値だけでは、どの記号の話か分からない (自作ライブラリの `R` など)。
    const value = part.type !== KICAD ? '' : `記号 ${safeToken(part.value ?? '')}${part.kicadValue === undefined ? '' : `、値 ${safeToken(part.kicadValue)}`} の `;
    deck.refuse(part, `この種類は書き出せません (${value}SPICE のモデルがありません${canLeaveOut(part.type) ? `。${leaveOutHint(part.id)}${more}。モデルの .subckt があれば、fence_simulate の models で渡せます` : ''})`);
    return;
  }
  if (amps === null) {
    if (!strayed(strayPins(chip, [...TIMER_PINS, TIMERS[chip.model]?.power ?? '']))) placeTimer(deck, part, chip);
    return;
  }
  if (strayed(strayPins(chip, [amps.plus, amps.minus, ...amps.channels.flatMap(({ inp, inn, out }) => [inp, inn, out])]))) return;
  const name = `${isComparator(amps.amp) ? 'CMP' : 'OPA'}_${chip.model}`;
  placeAmps(deck, part, { nodeOf: chip.nodeOf, chip: amps, name, words: ` (${spelled(part, chip.model)}) ${OWN}` }, setting);
}

/** IC に書ける鍵。`vp=` `vn=` は、電源のユニットを別に描く KiCad のオペアンプだけ、`gbw=` は型番の決まっていない記号だけ。 */
export function icKeys(part: PartSpec, parts: readonly PartSpec[]): readonly string[] {
  if (!canLeaveOut(part.type)) return [];
  if (part.type === 'opamp') return ['state', 'gbw', 'vp', 'vn'];
  const amp = part.type === KICAD && part.kind === 'multi-terminal' ? kicadAmpKind(part, parts) : null;
  return ['state', ...(amp === 'plain' ? ['gbw'] : []), ...(amp === null ? [] : ['vp', 'vn'])];
}

/** `state=on` を、開閉する物でない部品に書いたときの直し方。 */
export const stateProblem = (type: string, { state }: SpiceSetting): string | null =>
  (state !== undefined && state !== 'on' && state !== 'off' ? `state= は on か off です (${safeToken(state)})` : state === 'on' && canLeaveOut(type) ? 'この部品に書けるのは state=off (外して計算する) だけです' : null);
