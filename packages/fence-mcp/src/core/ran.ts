import type { CardTable, Lang } from 'fence-kit';
import type { CircuitDrawing } from './circuit.ts';

/**
 * 1 枚を確かめた結果の形。`cores.ts` と `circuit.ts` の両方が使うので、ここに分けてある。
 */

export type NetRow = { readonly name: string; readonly refs: readonly string[] };

/** `data:` のファイルを名前で引く口。無ければ null。 */
export type DataSource = (name: string) => string | null;

export type RunOptions = {
  /** 見出し (`<名前> (<行> 行目)`)。 */
  readonly label: string;
  /** フェンスが始まる行。言うことの行番号を Markdown の行に直す。丸ごと 1 枚の図は 0。 */
  readonly offset: number;
  readonly lang?: Lang;
  readonly data?: DataSource;
  /** 手元の部品カードの表 (circuit・breadboard・perfboard)。 */
  readonly cards?: CardTable;
  /** 描いた物に層の印を付ける (circuit・breadboard・perfboard・copper)。 */
  readonly layers?: boolean;
};

export type Ran = {
  /** 標準出力に当たる行。1 行目は見出し。 */
  readonly stdout: readonly string[];
  /** 標準エラーに当たる行 (1 件が数行に渡ることがある)。 */
  readonly stderr: readonly string[];
  /** 読めなかった所の数。0 でなければ CLI は 1 で終わる。 */
  readonly failed: number;
  /** それ自体で完結した SVG。組めなかったときと circuit は空。 */
  readonly svg: string;
  readonly netlist: readonly NetRow[];
  /** 計器の画面の読み値 (マーカー・カーソルなど)。ほかは空。 */
  readonly readings: readonly string[];
  readonly errors: readonly string[];
  readonly notices: readonly string[];
  /** ERC (つなぎ忘れの検査)。breadboard と計器の画面には無い。 */
  readonly erc: readonly string[];
  /** circuit だけ。TeX まで組んだもの (図にするのは `tex.ts`)。組めなければ null。 */
  readonly circuit: CircuitDrawing | null;
};

/** ネットリストを CLI と同じ形の行にする (fence-kit の `reportNetlist` と同じ並び)。 */
export function netlistLines(netlist: readonly NetRow[]): string[] {
  if (netlist.length === 0) return [];
  const width = Math.max(...netlist.map((net) => net.name.length));
  return ['  ネットリスト:', ...netlist.map((net) => `    ${net.name.padEnd(width)} : ${net.refs.join(', ')}`)];
}
