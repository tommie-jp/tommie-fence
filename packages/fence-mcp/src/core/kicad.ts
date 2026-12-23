import type { CardTable } from 'fence-kit';
import type { SearchHit } from 'part-index';

/**
 * KiCad の公式の記号を言葉から探した結果を、`fence_parts` の答えに添える (52 の docs/197 の段 C4)。
 * ライブラリを持つのは手元版だけで、公開版は渡さない。
 */
export type KicadFound = { readonly total: number; readonly hits: readonly SearchHit[] };

export type KicadLibrary = {
  /** 探す。索引が無ければ null、探せない理由があれば字。 */
  readonly search: (query: string) => KicadFound | string | null;
  /** 本文にあって、内蔵にも手元の写しにも無い記号を、ライブラリから足した表。 */
  readonly fill: (text: string, cards: CardTable | undefined) => { readonly cards: CardTable | undefined; readonly notes: readonly string[] };
};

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
