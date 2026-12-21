import { pickLang } from '../lang.ts';
import type { Lang } from '../lang.ts';
import { element } from '../markup.ts';
import { num } from '../svg.ts';
import { drawBlinkHalo, drawHalo, visibleLedNumbers } from './boardLit.ts';
import type { LedStates } from './boardLit.ts';
import { drawLed, drawRgbLed, LED_SHAPE, RGB_SHAPE } from './boardOnboard.ts';
import { rgbInk, rgbLabel } from './boardRgb.ts';
import type { RgbState } from './boardRgb.ts';

/*
 * LED の点灯・点滅・消灯の凡例。`led=` `blink=` `rgb=` のどれかを書いた図にだけ、図の下 (部品表の上) に 1 行で出す。
 * RGB LED (`rgb=`) は見本の後ろに**色の名前と 16 進を字で**書く — 何色かを色だけで伝えない。
 *
 * **部品表の行にはしない。** あちらは揃える物の表で、こちらは絵の読み方。`parts-list: none` でも残す。
 * 並べるのは**その図で使った状態だけ** (perfboard の色の凡例と同じ)。見本に番号は刷らない —
 * `1 消灯` と出すと、1 番だけが消えているように読めた。
 */

/** 並べる順。 */
const ORDER = ['lit', 'blink', 'off'] as const;
type NumberedState = (typeof ORDER)[number];
/** 凡例の項目 1 つ。番号の付いた LED の状態か、RGB LED の状態 (色ごとに 1 つ)。 */
export type LedLegendState = NumberedState | { readonly rgb: RgbState };

const WORDS: Readonly<Record<Lang, Readonly<Record<NumberedState | 'heading', string>>>> = {
  ja: { heading: 'LED の表示', lit: '点灯', blink: '点滅', off: '消灯' },
  en: { heading: 'LED state', lit: 'on', blink: 'blinking', off: 'off' },
};

/** 見本は図の LED の何倍か。これより小さいと点滅の点の筋がつぶれる。 */
const ZOOM = 1.4;
/** 帯の高さと、見本の下に敷く暗い地の大きさ (ピッチ)。筋は明るい地では見えないので、ボードと同じ色を敷く。 */
const BAND = 2;
const TILE = { width: 1.2, height: 1.75, radius: 0.2 } as const;
/** 見本と言葉の間、項目と項目の間 (ピッチ)。 */
const INNER = 0.35;
const BETWEEN = 1.4;
/** 字の真ん中からベースラインまで (字の大きさに対する比)。 */
const HALF_CAP = 0.36;

/** 図の中の部品。`onboard` と `leds` は部品の行に書いた物 (書いていなければ null か undefined)。 */
export type LedLegendPart = {
  readonly type: string;
  readonly onboard?: readonly string[] | null | undefined;
  readonly leds?: LedStates | null | undefined;
};

/** 項目の字。 */
const wordOf = (state: LedLegendState, lang: Lang): string => (typeof state === 'string' ? pickLang(lang, WORDS)[state] : rgbLabel(state.rgb, lang));

/** 図が使っている LED の状態。`led=` も `blink=` も `rgb=` も無い図では空。RGB LED は番号の付いた LED の後ろに、書いた綴りごとに 1 つ。 */
export function ledLegendStates(parts: readonly LedLegendPart[]): readonly LedLegendState[] {
  const used = new Set<NumberedState>(parts.flatMap(({ type, onboard, leds }) => {
    if (leds === undefined || leds === null || leds.unstated) return [];
    return visibleLedNumbers(type, onboard ?? null)
      .map((number) => (leds.lit.includes(number) ? 'lit' : leds.blink.includes(number) ? 'blink' : 'off'));
  }));
  const colours = parts.flatMap(({ leds }) => (leds?.rgb === undefined ? [] : [leds.rgb]));
  const distinct = colours.filter((rgb, index) => colours.findIndex((other) => other.written === rgb.written) === index);
  return [...ORDER.filter((state) => used.has(state)), ...distinct.map((rgb) => ({ rgb }))];
}

/** 凡例の見た目。字の書き方と幅の見積もりは、フェンスごとに違うので呼ぶ側が渡す。 */
export type LedLegendLook = {
  readonly pitch: number;
  readonly lang: Lang;
  /** 見本の下に敷く色 (ボードの地の色)。 */
  readonly tile: string;
  /** 字の大きさ (px)。 */
  readonly size: number;
  /** 字の幅 (px)。 */
  readonly measure: (text: string) => number;
  /** 左端とベースラインを決めて字を 1 つ書く。 */
  readonly write: (x: number, baseline: number, text: string) => string;
};

/** 見本の左端 (凡例の左端から) と、全体の幅。 */
function arrange(states: readonly LedLegendState[], { pitch, lang, measure }: LedLegendLook): { readonly starts: readonly number[]; readonly width: number } {
  return states.reduce<{ readonly starts: readonly number[]; readonly width: number }>(({ starts, width }, state) => {
    const start = width + BETWEEN * pitch;
    return { starts: [...starts, start], width: start + (TILE.width + INNER) * pitch + measure(wordOf(state, lang)) };
  }, { starts: [], width: measure(pickLang(lang, WORDS).heading) });
}

/** 凡例の帯の大きさ。並べる状態が無ければ 0。 */
export function ledLegendSize(states: readonly LedLegendState[], look: LedLegendLook): { readonly width: number; readonly height: number } {
  return states.length === 0 ? { width: 0, height: 0 } : { width: Math.ceil(arrange(states, look).width), height: BAND * look.pitch };
}

/** 見本 1 つ (暗い地と、番号の無い LED)。図の LED と同じ絵を大きく描く。 */
function drawSample(state: LedLegendState, left: number, middle: number, pitch: number, tile: string): string {
  const centre = { x: left + (TILE.width * pitch) / 2, y: middle };
  const ground = element('rect', {
    x: num(left), y: num(middle - (TILE.height * pitch) / 2), width: num(TILE.width * pitch), height: num(TILE.height * pitch),
    rx: num(TILE.radius * pitch), fill: tile,
  });
  if (typeof state !== 'string') {
    // RGB LED は図と同じ大きさで描く (形が広いので、大きくすると地からはみ出す)。
    const [width, height] = [RGB_SHAPE[0] * pitch, RGB_SHAPE[1] * pitch];
    const { colour } = state.rgb;
    const halo = colour === null ? '' : drawHalo({ centre, width, height, run: { x: 1, y: 0 }, pitch }, rgbInk(colour).ray);
    return ground + halo + drawRgbLed(centre, width, height, pitch, state.rgb);
  }
  const scaled = pitch * ZOOM;
  const [width, height] = [LED_SHAPE[0] * scaled, LED_SHAPE[1] * scaled];
  const cell = { centre, width, height, run: { x: 1, y: 0 }, pitch: scaled };
  const halo = state === 'lit' ? drawHalo(cell) : state === 'blink' ? drawBlinkHalo(cell) : '';
  return ground + halo + drawLed(centre, width, height, state);
}

/** 凡例を描く。`at` は帯の左上。 */
export function drawLedLegend(states: readonly LedLegendState[], at: { readonly x: number; readonly y: number }, look: LedLegendLook): string {
  if (states.length === 0) return '';
  const { pitch, lang, tile, size, write } = look;
  const middle = at.y + (BAND * pitch) / 2;
  const baseline = middle + size * HALF_CAP;
  const { starts } = arrange(states, look);
  const items = states.map((state, index) => {
    const left = at.x + (starts[index] ?? 0);
    return drawSample(state, left, middle, pitch, tile) + write(left + (TILE.width + INNER) * pitch, baseline, wordOf(state, lang));
  });
  return element('g', { class: 'led-legend' }, write(at.x, baseline, pickLang(lang, WORDS).heading) + items.join(''));
}
