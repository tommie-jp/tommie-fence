import { safeToken } from '../errors.ts';
import type { MultiTerminalPart } from '../types.ts';
import type { Deck } from './deckLines.ts';
import { readSetting } from './spec.ts';
import type { SpiceSetting } from './spec.ts';

/**
 * 別の所の電圧で動く、計算用の 4 端子の部品 (KiCad の `Simulation_SPICE/` の `ESOURCE` など)。
 * 端は `out` `ref` (出る側) と `plus` `minus` (見る側)。値は数だけを受け、式は受けない。
 */
export const CONTROLLED: Readonly<Record<string, readonly string[]>> = {
  vcvs: ['gain'],
  vccs: ['gain'],
  vswitch: ['thr', 'hys', 'ron', 'roff'],
  'delay-line': ['z0', 'td'],
  'voltage-probe': [],
};

/** スイッチの、書かないときの抵抗 (KiCad と ngspice の既定)。 */
const CLOSED_OHMS = 1;
const OPEN_OHMS = 1e12;
const LINE_OHMS = 50;

export function addControlled(deck: Deck, part: MultiTerminalPart, nodes: ReadonlyMap<string, string | null>, setting: SpiceSetting): void {
  const [out, ref, plus, minus] = ['out', 'ref', 'plus', 'minus'].map((end) => nodes.get(end) ?? '0') as [string, string, string, string];
  const { id, type } = part;
  if (type === 'voltage-probe') {
    deck.add('E', id, `${out} 0 ${plus} ${minus} 1`);
    deck.conducts.push([out, '0']);
    deck.stiff.push([out, '0']);
  } else if (type === 'vcvs' || type === 'vccs') placeGain(deck, part, `${out} ${ref} ${plus} ${minus}`, [out, ref], setting);
  else if (type === 'vswitch') placeSwitch(deck, part, `${out} ${ref} ${plus} ${minus}`, [out, ref], setting);
  else placeLine(deck, part, [out, ref, plus, minus], setting);
}

/** 図の値 (記号の後ろの数) か `gain=`。 */
function placeGain(deck: Deck, part: MultiTerminalPart, ends: string, across: readonly [string, string], setting: SpiceSetting): void {
  const written = part.value === null ? null : readSetting('gain', part.value);
  const gain = setting.numbers.gain ?? (written?.ok === true ? written.value : null);
  if (gain === null) {
    return deck.refuse(part, `${part.value === null ? '利得がありません' : `利得 ${safeToken(part.value)} を数として読めません`} (記号の後ろに数を書くか、spice: に ${part.id}: gain=10 と書きます。式は書けません)`);
  }
  deck.add(part.type === 'vcvs' ? 'E' : 'G', part.id, `${ends} ${gain}`);
  if (part.type === 'vccs') return;
  deck.conducts.push(across);
  deck.stiff.push(across);
}

function placeSwitch(deck: Deck, part: MultiTerminalPart, ends: string, across: readonly [string, string], setting: SpiceSetting): void {
  const { thr, hys = 0, ron = CLOSED_OHMS, roff = OPEN_OHMS } = setting.numbers;
  if (thr === undefined) return deck.refuse(part, `閉じる電圧が分かりません (spice: に ${part.id}: thr=2.5 と書きます。C+ と C- の間がこれを越えると閉じます)`);
  if (hys < 0) return deck.refuse(part, 'hys は 0 以上にします');
  if (ron <= 0 || roff <= ron) return deck.refuse(part, 'ron は 0 より大きく、roff は ron より大きくします');
  // 数が同じスイッチは、同じモデルを使う。名前に使えない符号と小数点は、区切りと混ざらないように字に開く。
  const name = `SW ${[thr, hys, ron, roff].join(' ')}`.replaceAll('-', 'n').replaceAll('.', 'p').replaceAll('+', '');
  deck.add('S', part.id, `${ends} ${deck.model(name, { kind: 'SW', params: `VT=${thr} VH=${hys} RON=${ron} ROFF=${roff}` })}`);
  deck.conducts.push(across);
  deck.assume(`${part.id} は、閉じて ${ron} Ω、開いて ${roff} Ω のスイッチとして回します (ron= と roff= で替えられます)`, part.line);
}

function placeLine(deck: Deck, part: MultiTerminalPart, [first, firstRef, second, secondRef]: readonly [string, string, string, string], setting: SpiceSetting): void {
  const { z0 = LINE_OHMS, td } = setting.numbers;
  if (td === undefined || td <= 0) return deck.refuse(part, `線を通る時間が要ります (spice: に ${part.id}: td=10n z0=50 と書きます)`);
  if (z0 <= 0) return deck.refuse(part, 'z0 は 0 より大きい値にします');
  deck.add('T', part.id, `${first} ${firstRef} ${second} ${secondRef} Z0=${z0} TD=${td}`);
  // 両端の組どうしは、直流でもつながらない (差だけが伝わる)。
  deck.conducts.push([first, firstRef], [second, secondRef]);
  // 直流では、片側の電圧がそのまま向こう側に出る。電源から線を通ってコイルに届く輪も、コイルに直にかけた輪と同じ。
  deck.stiff.push([first, second], [firstRef, secondRef]);
  if (setting.numbers.z0 === undefined) deck.assume(`${part.id} の特性インピーダンスは ${LINE_OHMS} Ω として回します (z0= で替えられます)`, part.line);
}
