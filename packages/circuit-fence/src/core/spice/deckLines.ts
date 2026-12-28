import { fenceError, safeToken } from '../errors.ts';
import type { FenceError, PartSpec } from '../types.ts';
import type { SpiceElement } from './deck.ts';
import type { GivenModel } from './givenModel.ts';
import type { GivenSubckt } from './givenSubckt.ts';
import type { Subcircuit } from './ics.ts';
import type { SpiceModel } from './models.ts';

/** 電源はつながっているが、電圧が時刻で変わるので 1 つに決まらない (`Tie` の `drop`)。足しても比べても、決まらないまま。 */
export const MOVING = Number.NaN;

/** 節点 `a` と `b` の電圧の差 (a − b)。null は開いたスイッチ、`MOVING` は変わる電圧。 */
export type Tie = { readonly a: string; readonly b: string; readonly drop: number | null };

/** 書き出しの途中の入れ物。`toSpice` の外へは出さない。 */
export class Deck {
  readonly lines: string[] = [];
  readonly tail: string[] = [];
  readonly elements: Omit<SpiceElement, 'type'>[] = [];
  readonly refused: FenceError[] = [];
  readonly assumed: FenceError[] = [];
  /** 直流で導通する枝 (浮いた節点を見つけるため)。 */
  readonly conducts: (readonly [string, string])[] = [];
  /** 電圧の差が決まっている枝 (直流の電源・電流計・スイッチ)。 */
  readonly ties: Tie[] = [];
  /** 電圧源になる枝と、コイル (コイルと電圧源だけの輪を見つけるため)。 */
  readonly stiff: (readonly [string, string])[] = [];
  readonly coils: { readonly name: string; readonly part: string; readonly from: string; readonly to: string }[] = [];
  /** 雑音を数えるとき、こちらが足した抵抗を黙らせる字。 */
  quiet = '';
  /** `ic=` があるので、動作点を求めずに始めるか。 */
  starts = false;
  ports: { readonly first: string; readonly second: string; readonly ohms: number } | null = null;
  /** 内蔵のモデル (`ics.ts`) で書いた部品。 */
  readonly ics = new Set<string>();
  readonly #names = new Set<string>();
  readonly #nodes = new Set<string>();
  readonly #models = new Map<string, string>();
  /** 渡されたモデル (`givenModel.ts`)。使った物と、ピン 3 本の形で書く物 (`VDMOS`) の名前。 */
  readonly #given: readonly GivenModel[];
  readonly usedGiven = new Set<GivenModel>();
  readonly power = new Set<string>();

  /** 渡された `.subckt` (`givenSubckt.ts`) と、当てた部品 (1 つの部品に何度も当てることがある)。 */
  readonly #subckts: readonly GivenSubckt[];
  readonly placed: { readonly part: string; readonly subckt: GivenSubckt }[] = [];

  constructor(given: readonly GivenModel[] = [], subckts: readonly GivenSubckt[] = []) {
    this.#given = given;
    this.#subckts = subckts;
  }

  refuse(part: PartSpec, message: string): void {
    this.refused.push(fenceError(`${safeToken(part.id)} (${part.type}): ${message}`, part.line, null, part.id));
  }

  assume(message: string, line: number | null = null): void {
    this.assumed.push(fenceError(message, line));
  }

  /** 回路図の節点の名前。`node` が同じ名前を作らないように、先に覚える。 */
  reserve(names: Iterable<string>): void {
    for (const name of names) this.#nodes.add(name.toLowerCase());
  }

  /** こちらで足す節点の名前 (`port1` など)。 */
  node(base: string): string {
    let count = 1;
    while (this.#nodes.has(`${base}${count}`)) count += 1;
    this.#nodes.add(`${base}${count}`);
    return `${base}${count}`;
  }

  /** 素子の名前。**頭の字が素子の種類になる**ので、合わなければ付ける (`VR1` の抵抗 → `R_VR1`)。 */
  name(letter: string, id: string): string {
    const plain = id.replace(/[^A-Za-z0-9_]/g, '_');
    const base = plain.toUpperCase().startsWith(letter) ? plain : `${letter}_${plain}`;
    let name = base;
    for (let count = 2; this.#names.has(name.toUpperCase()); count += 1) name = `${base}_${count}`;
    this.#names.add(name.toUpperCase());
    return name;
  }

  add(letter: string, part: string, rest: string, listed = true): string {
    const name = this.name(letter, part);
    this.lines.push(`${name} ${rest}`);
    if (listed) this.elements.push({ part, element: name });
    return name;
  }

  model(name: string, model: { readonly kind: SpiceModel['kind'] | 'SW'; readonly params: string }): string {
    const spelled = `M_${name.replace(/[^A-Za-z0-9]/g, '_')}`;
    if (!this.#models.has(spelled)) {
      this.#models.set(spelled, model.params);
      this.tail.push(`.model ${spelled} ${model.kind} (${model.params})`);
    }
    return spelled;
  }

  given(name: string): GivenModel | null {
    return this.#given.find((one) => one.name.toUpperCase() === name.toUpperCase()) ?? null;
  }

  /** 渡されたモデルの行。名前の頭の `G_` は、返すネットリストで中身を伏せる目印にもなる。 */
  givenName(model: GivenModel): string {
    const spelled = `G_${this.#given.indexOf(model) + 1}_${model.name.replace(/[^A-Za-z0-9]/g, '_').slice(0, 40)}`;
    if (!this.usedGiven.has(model)) this.tail.push(`.model ${spelled} ${model.kind} (${model.params})`);
    this.usedGiven.add(model);
    if (model.kind === 'VDMOS') this.power.add(spelled);
    return spelled;
  }

  subckt(name: string | null): GivenSubckt | null {
    return name === null ? null : this.#subckts.find((one) => one.name.toUpperCase() === name.toUpperCase()) ?? null;
  }

  /** 渡された `.subckt` の行。名前の頭の `G_` と `GX_` は、返すネットリストで中身を伏せる目印。 */
  subcktName(subckt: GivenSubckt): string {
    const at = this.#subckts.indexOf(subckt) + 1;
    const spelled = `G_S${at}_${subckt.name.replace(/[^A-Za-z0-9]/g, '_').slice(0, 40)}`;
    if (!this.#models.has(spelled)) {
      this.#models.set(spelled, spelled);
      const lines = [`.subckt ${spelled} ${subckt.pins.map((_, index) => `p${index + 1}`).join(' ')}`, ...subckt.body, '.ends', ...subckt.extra];
      this.tail.push(...lines.map((line) => line.replaceAll('%', String(at))));
    }
    return spelled;
  }

  /** 内蔵の IC。同じ物は 1 度だけ書く。 */
  icModel(part: string, { name, pins, body }: Subcircuit): string {
    this.ics.add(part);
    if (!this.#models.has(name)) {
      this.#models.set(name, name);
      this.tail.push(`.subckt ${name} ${pins.join(' ')}`, ...body, '.ends');
    }
    return name;
  }

  option(text: string): void {
    if (!this.tail.includes(`.options ${text}`)) this.tail.push(`.options ${text}`);
  }

  opamp(gbw: number): string {
    const name = `OPAMP_${String(gbw).replace(/[^A-Za-z0-9]/g, '_')}`;
    if (!this.#models.has(name)) {
      this.#models.set(name, name);
      // 利得 100 dB の 1 次のポール。電源の端子は無いので、出力は振り切れない。
      this.tail.push(
        `.subckt ${name} inp inn out`,
        'G1 0 p inp inn 1e-3', `R1 p 0 1e8${this.quiet}`, `C1 p 0 ${(1e-3 / (2 * Math.PI * gbw)).toPrecision(6)}`, 'E1 out 0 p 0 1',
        '.ends',
      );
    }
    return name;
  }
}
