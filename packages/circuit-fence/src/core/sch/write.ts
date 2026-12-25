import { withCards } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { fenceError, safeToken } from '../errors.ts';
import { buildCircuit } from '../model/circuit.ts';
import { normalizeNewlines } from '../newlines.ts';
import { parseFence } from '../parser/parseFence.ts';
import type { FenceError } from '../types.ts';
import { pairedDifferences } from './confirm.ts';
import { fromCircuit } from './fromCircuit.ts';
import type { CheckedEnd, FromCircuit, KicadRefs } from './fromCircuit.ts';
import { NATIVE_SYMBOLS } from './nativeSymbols.ts';
import { readSheet } from './readSheet.ts';
import { spotKey } from './sheet.ts';
import { sheetNets } from './sheetNets.ts';
import { writeSheet } from './writeSheet.ts';

export type KicadWriteOptions = {
  readonly cards?: CardTable;
  /** KiCad のプロジェクトの名前 (書くファイルの、拡張子の無い名前)。 */
  readonly project?: string;
};

export type KicadWriteResult = {
  /** `.kicad_sch` の字。書けなければ null。 */
  readonly text: string | null;
  /** 書けない理由。行はフェンスの行。 */
  readonly errors: readonly FenceError[];
  /** 写さなかった物。 */
  readonly notices: readonly FenceError[];
  /** フェンスの ID → KiCad の名前とユニット。 */
  readonly refs: KicadRefs;
};

/** 並べて言う食い違いの数。 */
const MAX_SHOWN = 4;
/** お知らせに並べる、隠れた電源のピンの数。 */
const MAX_LOOSE = 60;

/**
 * **書いた字を読み戻し、KiCad の決まりで数えたつながりが図と同じかを確かめる。**
 * 図では「記号を置いて触れているだけではつながらない」が、KiCad では同じ場所に来た端はつながる。
 * 違う回路を黙って渡さないよう、違えば書かない。
 */
function differences(text: string, ends: readonly CheckedEnd[]): readonly string[] {
  const read = readSheet(text);
  if (!read.ok) return [`書いた図面を読み戻せません: ${read.error.message}`];
  const { rootOf, pinSpots } = sheetNets(read.value);
  const missing = ends.filter((end) => end.isPin && !pinSpots.has(spotKey(end.at))).map(({ name }) => `${safeToken(name)} のピンの場所が、書いた図面と合いません`);
  const said = [...missing, ...pairedDifferences(ends.map(({ name, at, root }) => ({ name, one: root, other: rootOf(at) })), {
    joined: (a, b) => `${a} と ${b} は、図では別のネットですが、KiCad ではつながります (端が同じ場所に来ているか、同じ名前です)。つなぐなら線を引き、つながないなら離します`,
    split: (a, b) => `${a} と ${b} は、図ではつながっていますが、KiCad では切れます`,
  })];
  return said.length <= MAX_SHOWN ? said : [...said.slice(0, MAX_SHOWN), `ほか ${said.length - MAX_SHOWN} 件のつながりが違います`];
}

/**
 * 回路図のフェンス (中身の字) を、KiCad 9 以降の `.kicad_sch` にする。**ファイルも通信も使わない純関数**。
 * 読めない行のある図は、一部だけを書くと別の回路になるので、書かない。
 */
export function writeKicadSchematic(fence: string, options: KicadWriteOptions = {}): KicadWriteResult {
  return withCards(options.cards, () => {
    const { doc, errors: readErrors } = parseFence(normalizeNewlines(fence));
    const { circuit, errors: modelErrors } = buildCircuit(doc);
    const failed = (errors: readonly FenceError[]): KicadWriteResult => ({ text: null, errors, notices: [], refs: new Map() });
    if (readErrors.length + modelErrors.length > 0) return failed([...readErrors, ...modelErrors]);
    if (circuit.parts.length === 0) return failed([fenceError('部品がありません', null)]);

    const attempt = (hasNative: boolean): { readonly value: FromCircuit; readonly text: string } | { readonly errors: readonly FenceError[] } => {
      const made = fromCircuit(circuit, doc.title, doc.style, hasNative);
      if (!made.ok) return made;
      const text = writeSheet(made.value.sheet, options.project ?? 'circuit');
      const wrong = differences(text, made.value.ends);
      return wrong.length > 0 ? { errors: wrong.map((message) => fenceError(message, null)) } : { value: made.value, text };
    };
    // 標準の記号はピンの場所が図と違うので、ほかの端と重なることがある。そのときは、図と同じ場所にピンのある箱で書く。
    const first = attempt(true);
    const made = 'errors' in first && circuit.parts.some(({ type }) => NATIVE_SYMBOLS.has(type)) ? attempt(false) : first;
    // 両方だめなら、書いた人の図に近い 1 回目の理由を言う。
    if ('errors' in made) return failed('errors' in first ? first.errors : made.errors);
    const { text, value: { refs, loose } } = made;
    return {
      text, refs, errors: [],
      notices: [
        ...(loose.length > 0 ? [fenceError(`隠れた電源のピン ${loose.slice(0, MAX_LOOSE).map(({ name, net }) => `${safeToken(name)} (${safeToken(net)})`).join(' ')}${loose.length > MAX_LOOSE ? ` ほか ${loose.length - MAX_LOOSE} 本` : ''} は、KiCad では名前のネットにつながります`, null)] : []),
        ...(circuit.notes.length > 0 ? [fenceError(`注釈は書き出しません (${circuit.notes.length} 個)`, circuit.notes[0]?.line ?? null)] : []),
        ...(doc.spice === null ? [] : [fenceError('計算の値 (spice:) は書き出しません', doc.spice.line)]),
        ...(circuit.points.size > 0 ? [fenceError(`番地の名前 (points:) は書き出しません (${circuit.points.size} 個)`, null)] : []),
      ],
    };
  });
}
