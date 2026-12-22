import { pickLang } from '../lang.ts';
import type { Lang } from '../lang.ts';

/*
 * ボードに載った RGB LED の色 (部品の行の `rgb=red` `rgb=#ff8000` `rgb=off`。52 の docs/190)。
 *
 * **描くのは色あいで、明るさは描かない。** 題は近くで見る LED の値を小さく抑える (255 のうち 31 など)。その値のまま
 * 塗るとほぼ黒で、消灯と見分けられない。16 進で書いた色は、いちばん大きい成分が 255 になるように引き伸ばす。
 * **色だけに頼らない** — 点灯は `led=` と同じ実線の筋で、何色かは凡例の字 (`rgbLabel`) で出す。
 */

/** 名前で書ける色と、その 16 進。原色 3 つ・混ぜた 3 つ・白と、黄から赤の間の橙。ほかは 16 進で書く。 */
const NAMED = {
  red: '#ff0000', green: '#00ff00', blue: '#0000ff', yellow: '#ffff00',
  cyan: '#00ffff', magenta: '#ff00ff', white: '#ffffff', orange: '#ff8000',
} as const;
export type RgbName = keyof typeof NAMED;
export const RGB_NAMES = Object.keys(NAMED) as readonly RgbName[];

/**
 * RGB LED の状態。`colour` は塗る色 (`#rrggbb`。引き伸ばした後)、消灯なら null。
 * `name` は名前で書いたときの名前、`written` は書いた綴り (小文字)。
 */
export type RgbState = { readonly colour: string | null; readonly name: RgbName | null; readonly written: string };

export type RgbChoice =
  | { readonly ok: true; readonly rgb: RgbState }
  | { readonly ok: false; readonly message: string; readonly token: string };

const OFF_WORD = 'off';
const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/;
const CHANNEL_MAX = 255;

const hexOf = (channels: readonly number[]): string =>
  `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;

const channelsOf = (colour: string): readonly number[] =>
  (HEX.exec(colour)?.slice(1) ?? []).map((pair) => Number.parseInt(pair, 16));

const isRgbName = (word: string): word is RgbName => Object.hasOwn(NAMED, word);

/** `rgb=` の後ろを読む。色の名前・`#rrggbb`・`off` のどれか (大文字小文字は問わない)。 */
export function readRgbColour(spelled: string): RgbChoice {
  const written = spelled.toLowerCase();
  if (written === OFF_WORD) return { ok: true, rgb: { colour: null, name: null, written } };
  if (isRgbName(written)) return { ok: true, rgb: { colour: NAMED[written], name: written, written } };
  const channels = channelsOf(written);
  if (channels.length === 0) {
    return {
      ok: false, token: spelled,
      message: `rgb= の ${spelled === '' ? '色が空です' : `${spelled} は読めません`}。色の名前 (${RGB_NAMES.join(' ')})、6 桁の 16 進 (#ff8000)、消灯の off のどれかを書きます (例: rgb=red)`,
    };
  }
  const peak = Math.max(...channels);
  // 引き伸ばすのは色あいを見せるため。全部 0 なら光っていない。
  const colour = peak === 0 ? null : hexOf(channels.map((channel) => (channel * CHANNEL_MAX) / peak));
  return { ok: true, rgb: { colour, name: null, written } };
}

/** 白へ寄せる割合。筋とにじみは暗い基板の上で沈まないように少し、縁は形の輪郭が読めるように大きく寄せる。 */
const TOWARD_WHITE = { ray: 0.35, rim: 0.75 } as const;

const lighten = (colour: string, share: number): string =>
  hexOf(channelsOf(colour).map((channel) => channel + (CHANNEL_MAX - channel) * share));

/** 点いた RGB LED の色 (形の塗り・光の筋とにじみ・形の縁)。 */
export const rgbInk = (colour: string): { readonly lamp: string; readonly ray: string; readonly rim: string } =>
  ({ lamp: colour, ray: lighten(colour, TOWARD_WHITE.ray), rim: lighten(colour, TOWARD_WHITE.rim) });

const WORDS: Readonly<Record<Lang, Readonly<Record<RgbName | typeof OFF_WORD, string>>>> = {
  ja: { red: '赤', green: '緑', blue: '青', yellow: '黄', cyan: '水色', magenta: '赤紫', white: '白', orange: '橙', off: '消灯' },
  en: { red: 'red', green: 'green', blue: 'blue', yellow: 'yellow', cyan: 'cyan', magenta: 'magenta', white: 'white', orange: 'orange', off: 'off' },
};

/** 凡例の字。名前で書いた色は名前と 16 進、16 進で書いた色は書いた 16 進 (送る値)、消灯は「消灯」。 */
export function rgbLabel({ colour, name, written }: RgbState, lang: Lang): string {
  const words = pickLang(lang, WORDS);
  if (colour === null) return `RGB LED ${words.off}`;
  return name === null ? `RGB LED ${written}` : `RGB LED ${words[name]} (${colour})`;
}
