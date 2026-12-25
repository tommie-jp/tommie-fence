import type { PartTypeName } from './parts.ts';

export type NoteLang = 'ja' | 'en';

/** 取り違えやすい種類の選び方。**どちらの言葉も要る** (片方だけだと型の検査で落ちる)。 */
export type PartNote = Readonly<Record<NoteLang, string>>;

/**
 * 似た種類のどちらを選ぶかの一言。**図には出さない** — 出すのは、部品を選ぶ所
 * (マップのパレット・`fence_parts`) と文法リファレンスの表。
 *
 * - 書くのは**選び方と、間違えるとどうなるか**だけ。迷わない種類には付けない (読んでほしい一言が埋もれる)
 * - 日本語は 80 字まで。数は、資料で確かめた物だけを書く
 * - 直したら docs/01-syntax.md の「似た部品の選び方」の表も直す (試験が突き合わせる)
 */
const PART_NOTES: Readonly<Partial<Record<PartTypeName, PartNote>>> = {
  speaker: {
    ja: 'コイルで鳴らすダイナミック型。値は公称のインピーダンス (8 → 8 Ω)。圧電なら speaker-piezo',
    en: 'Moving-coil speaker. The value is its nominal impedance (8 → 8 Ω). For a piezo one, use speaker-piezo.',
  },
  'speaker-piezo': {
    ja: '圧電型。ほぼコンデンサーなので、値は静電容量 (20n) か型番。直流では鳴り続けず、信号で鳴らす',
    en: 'Piezo speaker. It is nearly a capacitor, so the value is a capacitance (20n) or a model number. Drive it with a signal; DC alone makes no steady sound.',
  },
  buzzer: {
    ja: '発振回路入りなら、直流をつなぐだけで鳴る。信号で鳴らす圧電の素子は speaker-piezo',
    en: 'With a built-in oscillator it sounds on DC alone. For a bare piezo element driven by a signal, use speaker-piezo.',
  },
  earphone: {
    ja: 'コイル型で低インピーダンス。値は 32 のように書く (32 Ω)。ゲルマラジオには earphone-crystal を使う',
    en: 'Moving-coil, low impedance. Write the value as 32 (32 Ω). Use earphone-crystal for a crystal radio.',
  },
  'earphone-crystal': {
    ja: '圧電型で高インピーダンス。ゲルマラジオ向き。直流を通さないので、検波の後ろでは並列に抵抗を入れる',
    en: 'Piezo, high impedance; suits a crystal radio. It blocks DC, so put a resistor in parallel with it after the detector.',
  },
};

/** その種類の選び方。付けていない種類は null。 */
export const partNoteOf = (type: string, lang: NoteLang = 'ja'): string | null =>
  (Object.hasOwn(PART_NOTES, type) ? PART_NOTES[type as PartTypeName]?.[lang] ?? null : null);

export const notedPartTypes = (): readonly string[] => Object.keys(PART_NOTES);
