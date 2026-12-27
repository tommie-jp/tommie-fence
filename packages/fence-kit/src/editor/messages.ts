import type { GridStep, PartFields } from './fenceEditor.ts';
import type { MapViewHtml } from './panelHtml.ts';

/** webview とホストの間の知らせの形。段取りは `session.ts`。 */

/**
 * マップの頭と中身。**殻が受け取る形そのもの** (`panelHtml.ts` の `MapViewHtml`)。
 * 3 か所で同じ形を書くと、片方にだけ足した欄が黙って落ちる。
 */
export type MapView = MapViewHtml;

/** webview へ送るもの。 */
export type Outgoing =
  | ({ readonly kind: 'map' } & MapView)
  | { readonly kind: 'history'; readonly canUndo: boolean; readonly canRedo: boolean }
  | { readonly kind: 'status'; readonly text: string }
  /**
   * 宿主からのお知らせ。**帯に足す** (読めなかった行と同じ場所)。
   * 殻は使わない — 頁のように、殻の外で起きたこと (ファイルを開けなかった等)
   * を言う先が要る宿主のためのもの (52 の docs/46)。
   */
  | { readonly kind: 'notice'; readonly text: string; readonly bad?: boolean }
  /** `findSymbols` への答え。**殻は使わない** — KiCad の索引を持つホストが、殻の手前で答える。 */
  | { readonly kind: 'symbols'; readonly query: string; readonly said: string; readonly hits: readonly { readonly ref: string; readonly about: string }[] }
  /** `takeSymbol` で頼まれた記号の形が手元に来た。webview はそこで初めて持つ。 */
  | { readonly kind: 'symbolTaken'; readonly ref: string }
  | {
    readonly kind: 'aim'; readonly what?: 'part' | 'node' | 'wire'; readonly id?: string;
    /** まとめて選ばせるとき (複製の写し)。1 つなら書かない。 */
    readonly also?: readonly string[];
  }
  /** 選んだ部品の欄の中身。null は「欄を閉じる」 (部品を選んでいない)。 */
  | { readonly kind: 'fields'; readonly part: PartFields | null }
  /**
   * ゴースト — 置く・動かす前に、どの穴を使うか。`key` は webview が送った
   * 問い合わせの札で、**古い答えを捨てる**ため (カーソルが先へ行っている)。
   */
  | {
    readonly kind: 'ghost';
    readonly key: string;
    readonly cells: readonly string[];
    readonly ok: boolean;
    readonly why: string;
    /**
     * ゴーストの絵が「いま」占めている穴。**殻はこれを行き先へずらす**。
     * 動かすときは元の穴、置くときは下の `chip` を描いたときの穴。
     */
    readonly from?: readonly string[];
    /**
     * 置く部品の絵 (`cf-chip` の markup)。**動かすときは付かない** —
     * 図にある絵を webview が写せばよい。置く前の部品は図に無いので、
     * 試し当てで作った写しの図から切り出して渡す。
     */
    readonly chip?: string;
    /**
     * 絵をずらす量 (`from[0]` → `cells[0]`)。**端数の升は DOM に無い**ので、殻は要素を
     * 引けず、差を数で受け取る (52 の docs/23)。`from` があるときだけ。
     */
    readonly shift?: GridStep;
  };

/** webview から来るもの。中身は信用せず、使う前に形を確かめる。 */
export type Incoming = {
  readonly kind: string;
  readonly part?: unknown;
  /** まとめて選んだものの名札 (領域選択)。1 つだけのときは `part` と同じ。 */
  readonly parts?: unknown;
  /** まとめて消すときの名札。 */
  readonly ids?: unknown;
  readonly from?: unknown;
  readonly to?: unknown;
  readonly what?: unknown;
  readonly id?: unknown;
  /** まとめて消す配線 (行番号の並び)。部品は `ids` のほう。 */
  readonly wires?: unknown;
  /** 引く配線の色 (色見本で選んだもの)。 */
  readonly color?: unknown;
  readonly line?: unknown;
  /** 配線のどちらの端か (`from` / `to`)。 */
  readonly end?: unknown;
  readonly quarters?: unknown;
  readonly operator?: unknown;
  readonly type?: unknown;
  readonly at?: unknown;
  readonly field?: unknown;
  readonly text?: unknown;
  readonly turn?: unknown;
  readonly flip?: unknown;
  readonly key?: unknown;
  readonly rows?: unknown;
  readonly cols?: unknown;
  /**
   * 升の中の端数 (1/`fine` 升。circuit は 1/10。52 の docs/23)。`to` に対して `{ rows, cols }`、
   * `addPart` の `at` と `addWire` の `[from, to]` には並行した並び。**入口で綴りにする** (`resolveFine`)。
   */
  readonly fine?: unknown;
  /** 置く試し当てで間隔を選んでいる最中の、1 本目 (`from`) の端数。 */
  readonly fromFine?: unknown;
};
