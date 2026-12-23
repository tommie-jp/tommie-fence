import { kicadPlainName, readKicadSymbol } from 'fence-kit';
import type { KicadSource } from 'fence-kit';

/** 索引の 1 行。 */
export type IndexRow = {
  readonly ref: string;
  readonly library: string;
  readonly name: string;
  readonly description: string;
  readonly keywords: string;
  /** ピンの名前を空白で並べた字 (上線などの飾りは外す。同じ名前は 1 度)。 */
  readonly pinNames: string;
  readonly footprint: string;
  readonly datasheet: string;
  readonly pins: number;
  readonly units: number;
  /** 部品 ID の頭文字 (`U` `R` `Q`)。ふつうの字でなければ `U`。 */
  readonly prefix: string;
};

/** 1 つの欄の字数の上限 (手元のライブラリの長い説明で索引を膨らませない)。 */
const MAX_TEXT = 1000;
const MAX_PIN_NAMES = 1000;

const plain = (text: string | undefined, max = MAX_TEXT): string => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * 記号 1 つを索引の行にする。**描ける記号だけを載せる** — 読めない物は理由を返す
 * (探して見つかったのに描けない、を起こさない)。`source` は同じライブラリの記号の字を引く口 (親もここから)。
 */
export function rowOfSymbol(library: string, name: string, source: KicadSource): IndexRow | string {
  const read = readKicadSymbol(name, source);
  if (!read.ok) return read.error;
  const { properties, pins, units } = read.value;
  const names = new Set(pins.map((pin) => kicadPlainName(pin.name)).filter((one) => one !== ''));
  return {
    ref: `${library}/${name}`, library, name,
    description: plain(properties['Description']),
    keywords: plain(properties['ki_keywords']),
    pinNames: plain([...names].join(' '), MAX_PIN_NAMES),
    footprint: plain(properties['Footprint']),
    datasheet: plain(properties['Datasheet']),
    pins: new Set(pins.map((pin) => pin.number)).size,
    units,
    prefix: /^[A-Z]{1,3}$/.test(properties['Reference'] ?? '') ? properties['Reference'] ?? 'U' : 'U',
  };
}
