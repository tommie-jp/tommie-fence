/**
 * 枠の中に置いた字どうしの重なり。
 *
 * `text` は書いた番地に、`level` `peak` `band` は決まった所に置くので、近い番地に書くと字が字に重なって読めない。
 * 描き手は動かさない (番地を書いた人の意図が分からない) ので、重なったことだけを言う。
 * mark の字は、描き手が重なる分を省いている。
 */

/** 枠の中に描いた字 1 つ。`left` は左端、`baseline` は字の下の線 (px)。 */
export type PlacedText = {
  readonly text: string;
  readonly left: number;
  readonly width: number;
  readonly baseline: number;
  readonly size: number;
  /** 書いた行。分からなければ null。 */
  readonly line: number | null;
  /**
   * 書き手が 1 つずつ動かせない字 (点の名札と `peak` の値)。この字どうしの重なりは言わない — 点の名札は置いた所が
   * 別に言い、`peak` の値は読み値の表に線ごとに出る。
   */
  readonly isPinned: boolean;
};

export type TextPair = { readonly one: PlacedText; readonly other: PlacedText };

/** 字の高さのうち、線の上に出る分と下に出る分 (字の大きさに対する割合)。 */
const ASCENT = 0.75;
const DESCENT = 0.15;
/** これより浅い重なりは、縁取りと字の丸みに隠れて読める (px)。 */
const SHALLOW = 1.5;

const shared = (from: number, to: number, otherFrom: number, otherTo: number): number => Math.min(to, otherTo) - Math.max(from, otherFrom);

function isOverlapping(a: PlacedText, b: PlacedText): boolean {
  const across = shared(a.left, a.left + a.width, b.left, b.left + b.width);
  const down = shared(a.baseline - a.size * ASCENT, a.baseline + a.size * DESCENT, b.baseline - b.size * ASCENT, b.baseline + b.size * DESCENT);
  return across > SHALLOW && down > SHALLOW;
}

/** 重なった組 (描いた順)。 */
export const overlappingTexts = (texts: readonly PlacedText[]): readonly TextPair[] => texts.flatMap((one, index) =>
  texts.slice(index + 1)
    .filter((other) => !(one.isPinned && other.isPinned) && isOverlapping(one, other))
    .map((other) => ({ one, other })));
