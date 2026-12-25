import type { SheetSymbol } from './sheet.ts';
import { isWritable, sizeOf, valueOf } from './readValue.ts';

/** KiCad の計算の欄 (`Sim.*`) を、部品の値と `spice:` の行に直す純関数 (52 の docs/215)。 */

type Params = Readonly<Record<string, string>>;

/** `r=1k ac="1"` → 鍵と値。 */
export const paramsOf = (text = ''): Params =>
  Object.fromEntries([...text.matchAll(/(\w+)=("[^"]*"|\S+)/g)].map(([, key = '', value = '']) => [key, value.replaceAll('"', '')]));

/** 記号の後ろに書く値。「値」の欄が計算の欄と違えば、計算の欄を先に使う。`target` はフェンスでの参照 (`Device/R`)。 */
export function writtenValue(target: string, { libId, value, fields }: SheetSymbol, params: Params): string | null {
  if (/^Device\/[RCL]/.test(target)) {
    const [shown, used] = [valueOf(value, target[7]), valueOf(params.r ?? params.c ?? value, target[7])];
    // 同じ大きさなら、図面に見えている書き方 (`27p`) を残す。
    return shown !== null && used !== null && sizeOf(shown) !== null && sizeOf(shown) === sizeOf(used) ? shown : used;
  }
  if (target === 'Simulation_SPICE/VDC' || target === 'Simulation_SPICE/IDC') return value === libId.split(':').at(-1) ? null : valueOf(value);
  if (target === 'Simulation_SPICE/VSIN') return valueOf(params.ampl ?? '');
  // 値の欄が計算の欄を写しただけ (`r=1k`) なら、中身だけを書く。
  const only = /^[rlc]="?([^\s"=]+)"?$/i.exec(value.trim());
  if (only !== null) return valueOf(only[1] ?? '');
  const model = target.startsWith('Simulation_SPICE/') ? fields['Sim.Name']?.split('/')[0] ?? '' : '';
  if (model !== '') return model;
  return value === libId.split(':').at(-1) || /^\s*~?\s*$/.test(value) ? null : value.trim().replace(/\s+/g, ' ');
}

/** 書いた値 (計算の欄の物) が、図面に見えている値と違う大きさか。 */
export function isOverruled(target: string, { value }: SheetSymbol, written: string): boolean {
  if (!/^Device\/[RCL]/.test(target)) return false;
  const [shown, used] = [valueOf(value, target[7]), valueOf(written, target[7])].map((one) => (one === null ? null : sizeOf(one)));
  return shown !== null && shown !== undefined && used !== shown;
}

/** 欄の値を `spice:` の語にする。書けない字 (空白や `#`) は書かない。 */
function word(key: string, text: string | undefined): string {
  const value = text === undefined ? null : valueOf(text);
  return value !== null && !value.includes(' ') && isWritable(value) ? `${key}=${value}` : '';
}

/** `spice:` に書く物 (値だけでは決まらない分)。無ければ null。 */
export function spiceWords(target: string, { excludeFromSim }: SheetSymbol, params: Params): string | null {
  if (excludeFromSim) return 'state=off';
  if (/^Device\/R_Pot/.test(target)) return params.pos && Number.isFinite(Number(params.pos)) ? `pos=${Number(params.pos) * 100}%` : null;
  if (target !== 'Simulation_SPICE/VSIN') return null;
  return [word('freq', params.f), Number(params.dc) ? word('offset', params.dc) : '', word('ac', params.ac)].filter(Boolean).join(' ') || null;
}
