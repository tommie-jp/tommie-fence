import type { CardTable } from 'fence-kit';
import type { SearchHit } from 'part-index';
import { LIMITS } from './limits.ts';

/**
 * KiCad の公式の記号を言葉から探した結果を、`fence_parts` の答えに添える (52 の docs/197 の段 C4)。
 * ライブラリを持つのは、索引を作った手元版と、ライブラリを置いた公開版 (`FENCE_MCP_KICAD`)。
 */
export type KicadFound = { readonly total: number; readonly hits: readonly SearchHit[] };

export type KicadLibrary = {
  /** 探す。探せない理由 (索引が無い・訳語が無い) があれば字。 */
  readonly search: (query: string) => KicadFound | string;
  /** 本文にあって、内蔵にも手元の写しにも無い記号を、ライブラリから足した表。 */
  readonly fill: (text: string, cards: CardTable | undefined) => { readonly cards: CardTable | undefined; readonly notes: readonly string[] };
};

/**
 * **探していないことを言う字。** 黙っていると、KiCad にも無い部品だと読まれる。
 * 使わない人には関係が無いので、部品の表にも当たらなかったときと、内蔵に無い記号を書いたときだけ出す。
 */
export const KICAD_UNSEARCHED = {
  /** ライブラリを置いていない公開版。描ける所を言う。 */
  server: 'KiCad の公式の記号 (約 23,000 個) は、このサーバーでは探していません。ここで描けるのは内蔵の記号だけです。'
    + '内蔵に無い記号は、playground (https://tommie-jp.github.io/tommie-fence/) か、索引を作った手元版の MCP サーバーで探して描けます',
  /** 手元版で、索引がまだ無い。後ろに作り方を続ける。 */
  index: 'KiCad の公式の記号 (約 23,000 個) は、まだ探していません。',
  /** ライブラリを置いた公開版で、それを読めない。**わけ (サーバーの中の話) は言わない。** */
  broken: 'KiCad の公式の記号 (約 23,000 個) は、いまこのサーバーでは探せません (サーバーの側の不具合です)。内蔵の記号は描けます',
} as const;

/** 本文が内蔵に無い記号を使っていて、探す先が無いときの知らせ。 */
export const undrawnNote = (refs: readonly string[], why: string): string =>
  `お知らせ: ${refs.slice(0, LIMITS.kicadHits).join('・')}${refs.length > LIMITS.kicadHits ? ` ほか ${refs.length - LIMITS.kicadHits} 個` : ''} は内蔵の記号ではありません。${why}`;

/** 答えに足す行。当たらなければ空。 */
export function kicadLines(found: KicadFound, hasRow = false): readonly string[] {
  if (found.total === 0) return [];
  return [
    ...(hasRow ? ['', '上の 1 行で足ります。次は、KiCad の形で描いてほしいと頼まれたときだけ使います (ピンが細かく並び、線を引くのが難しくなります)。'] : []),
    `KiCad の公式の記号では ${found.total} 個${found.total > found.hits.length ? ` (先頭の ${found.hits.length} 個。英語の言葉か型番を足すと絞れます)` : ''}。`
    + '回路図 (circuit) に「U1: kicad 5,4 ライブラリ/記号」と書くと、この形で描けます:',
    ...found.hits.map((hit) => `  ${hit.ref}${hit.bundled ? ' [内蔵]' : ''} — ${hit.description} (ピン ${hit.pins} 本${hit.units > 1 ? `、${hit.units} ユニット。ID の末尾に A・B … を付けて選ぶ` : ''})`),
    '  [内蔵] でない記号のピンの名前は KiCad のままで、データシートでは確かめていません。',
    '',
  ];
}
