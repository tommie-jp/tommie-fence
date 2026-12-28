/**
 * AI が読む言葉 (道具の題・説明・引数の説明・サーバーの案内)。**日本語と英語の 2 通り**を同じ形で持つ。
 *
 * 言葉を替えても、道具の名前・引数の名前・返す結果は変わらない。確かめた結果の文面と手引きは日本語のまま
 * (CLI と同じ文面を返す、という決めごと)。
 */

export type ServerLang = 'ja' | 'en';

export type Words = {
  /** サーバーの案内 (つないだ AI が最初に読む)。 */
  /** サーバーの案内。`simulates` は、回路図を回す道具があるか (無ければ、その道具に触れない)。 */
  readonly instructions: (simulates: boolean) => string;
  readonly guide: {
    readonly title: string;
    readonly description: string;
    readonly kind: string;
    readonly doc: string;
    readonly section: string;
  };
  readonly examples: {
    readonly title: string;
    readonly description: string;
    readonly kind: string;
    readonly name: string;
    readonly query: string;
    readonly file: string;
  };
  /** `fence_check` `fence_render` `fence_compare` が共通で受ける引数。 */
  readonly doc: {
    readonly markdown: string;
    readonly kind: string;
    readonly source: string;
    readonly name: string;
    readonly files: string;
    readonly cards: string;
    readonly lang: string;
    readonly path: string;
  };
  readonly check: { readonly title: string; readonly description: string; readonly layout: string };
  readonly compare: {
    readonly title: string;
    readonly description: string;
    readonly figures: string;
    readonly base: string;
    readonly same: string;
  };
  readonly parts: { readonly title: string; readonly description: string; readonly query: string };
  readonly render: {
    readonly title: string;
    readonly description: string;
    readonly figure: string;
    readonly format: string;
    readonly scale: string;
    readonly standalone: string;
  };
  readonly simulate: {
    readonly title: string;
    readonly description: string;
    readonly figure: string;
    readonly analysis: string;
    readonly values: string;
    readonly sweep: string;
    /** `subcircuits` は、`.subckt` も受けるか (手元版だけ)。 */
    readonly models: (subcircuits: boolean) => string;
  };
  /** 手引きをリソースとして載せるときの説明。 */
  readonly guideResource: (reading: string, kind: string) => string;
  /** 会話の中に図を出す画面 (リソース) の題と説明。 */
  readonly view: { readonly title: string; readonly description: string };
};
