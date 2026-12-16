import { pickLang } from '../lang.ts';
import type { Lang } from '../lang.ts';
import { element } from '../markup.ts';
import { num } from '../svg.ts';
import { drawBlinkHalo, drawHalo, visibleLedNumbers } from './boardLit.ts';
import type { LedStates } from './boardLit.ts';
import { drawLed, LED_SHAPE } from './boardOnboard.ts';

/*
 * LED の点灯・点滅・消灯の凡例。`led=` か `blink=` を書いた図にだけ、図の下 (部品表の上) に 1 行で出す。
 *
 * **部品表の行にはしない。** あちらは揃える物の表で、こちらは絵の読み方。`parts-list: none` でも残す。
 * 並べるのは**その図で使った状態だけ** (perfboard の色の凡例と同じ)。見本に番号は刷らない —
 * `1 消灯` と出すと、1 番だけが消えているように読めた。
 */

/** 並べる順。 */
const ORDER = ['lit', 'blink', 'off'] as const;
export type LedLegendState = (typeof ORDER)[number];

const WORDS: Readonly<Record<Lang, Readonly<Record<LedLegendState | 'heading', string>>>> = {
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

/** 図が使っている LED の状態。`led=` も `blink=` も無い図では空。 */
export function ledLegendStates(parts: readonly LedLegendPart[]): readonly LedLegendState[] {
  const used = new Set<LedLegendState>(parts.flatMap(({ type, onboard, leds }) => {
    if (leds === undefined || leds === null) return [];
    return visibleLedNumbers(type, onboard ?? null)
      .map((number) => (leds.lit.includes(number) ? 'lit' : leds.blink.includes(number) ? 'blink' : 'off'));
  }));
  return ORDER.filter((state) => used.has(state));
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
  const words = pickLang(lang, WORDS);
  return states.reduce<{ readonly starts: readonly number[]; readonly width: number }>(({ starts, width }, state) => {
    const start = width + BETWEEN * pitch;
    return { starts: [...starts, start], width: start + (TILE.width + INNER) * pitch + measure(words[state]) };
  }, { starts: [], width: measure(words.heading) });
}

/** 凡例の帯の大きさ。並べる状態が無ければ 0。 */
export function ledLegendSize(states: readonly LedLegendState[], look: LedLegendLook): { readonly width: number; readonly height: number } {
  return states.length === 0 ? { width: 0, height: 0 } : { width: Math.ceil(arrange(states, look).width), height: BAND * look.pitch };
}

/** 見本 1 つ (暗い地と、番号の無い LED)。図の LED と同じ絵を大きく描く。 */
function drawSample(state: LedLegendState, left: number, middle: number, pitch: number, tile: string): string {
  const centre = { x: left + (TILE.width * pitch) / 2, y: middle };
  const scaled = pitch * ZOOM;
  const [width, height] = [LED_SHAPE[0] * scaled, LED_SHAPE[1] * scaled];
  const cell = { centre, width, height, run: { x: 1, y: 0 }, pitch: scaled };
  const halo = state === 'lit' ? drawHalo(cell) : state === 'blink' ? drawBlinkHalo(cell) : '';
  const ground = element('rect', {
    x: num(left), y: num(middle - (TILE.height * pitch) / 2), width: num(TILE.width * pitch), height: num(TILE.height * pitch),
    rx: num(TILE.radius * pitch), fill: tile,
  });
  return ground + halo + drawLed(centre, width, height, state);
}

/** 凡例を描く。`at` は帯の左上。 */
export function drawLedLegend(states: readonly LedLegendState[], at: { readonly x: number; readonly y: number }, look: LedLegendLook): string {
  if (states.length === 0) return '';
  const { pitch, lang, tile, size, write } = look;
  const words = pickLang(lang, WORDS);
  const middle = at.y + (BAND * pitch) / 2;
  const baseline = middle + size * HALF_CAP;
  const { starts } = arrange(states, look);
  const items = states.map((state, index) => {
    const left = at.x + (starts[index] ?? 0);
    return drawSample(state, left, middle, pitch, tile) + write(left + (TILE.width + INNER) * pitch, baseline, words[state]);
  });
  return element('g', { class: 'led-legend' }, write(at.x, baseline, words.heading) + items.join(''));
}
