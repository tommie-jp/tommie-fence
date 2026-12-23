// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from '../fences.ts';

/** 図が使う記号を頁の置き場から取って来るところ。記号は手で書いた S 式 (KiCad 由来の字を MIT のソースに写さない)。 */

const BODY = /<body>([\s\S]*)<\/body>/.exec(readFileSync(path.resolve(__dirname, '../index.html'), 'utf8'))?.[1] ?? '';

const PIN = (number: string, name: string, y: number): string =>
  `(pin input line (at -7.62 ${y} 0) (length 2.54) (name "${name}") (number "${number}"))`;
const lib = (symbol: string): string => `(kicad_symbol_lib (version 20251024) ${symbol})`;
const PARENT = lib(`(symbol "MY1" (property "Reference" "U") (symbol "MY1_1_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08)) ${PIN('1', 'IN', 2.54)} ${PIN('2', 'GND', -2.54)}))`);
const CHILD = lib('(symbol "MY2" (extends "MY1") (property "Reference" "U"))');

const SOURCE = 'parts:\n  U1: kicad 5,4 My/MY2\n';

const answers = (packs: Readonly<Record<string, unknown>>) => vi.fn(async (url: string) => {
  const pack = packs[url];
  return pack === undefined ? new Response(null, { status: 404 }) : new Response(new Uint8Array(gzipSync(JSON.stringify(pack))));
});

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  document.body.innerHTML = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
});

describe('bringSymbols', () => {
  test('本文が使う記号を親ごと取って来て、図が描けるようになる', async () => {
    const fetched = answers({ 'kicad/My.json.gz': { MY1: PARENT, MY2: CHILD, OTHER: PARENT } });
    vi.stubGlobal('fetch', fetched);
    const { bringSymbols, kicadCards } = await import('./kicadSymbols.ts');
    expect(render('circuit', SOURCE, undefined, kicadCards()).messages.join('\n')).toContain('My/MY2');

    const came = await bringSymbols(SOURCE);

    expect(came).toBe(true);
    expect(Object.keys(kicadCards()?.kicad ?? {}).sort()).toEqual(['My/MY1', 'My/MY2']);
    const drawn = render('circuit', SOURCE, undefined, kicadCards());
    expect(drawn.broken).toBe(false);
    expect(drawn.svg).toContain('MY2');
  });

  test('同じライブラリは 1 度しか取らず、来た物が無ければ描き直さない', async () => {
    const fetched = answers({ 'kicad/My.json.gz': { MY1: PARENT, MY2: CHILD } });
    vi.stubGlobal('fetch', fetched);
    const { bringSymbols } = await import('./kicadSymbols.ts');
    await bringSymbols(SOURCE);

    expect(await bringSymbols(SOURCE)).toBe(false);
    expect(await bringSymbols('parts:\n  U1: kicad 5,4 My/NOTHING\n')).toBe(false);

    expect(fetched).toHaveBeenCalledTimes(1);
  });

  test('無いライブラリはログに 1 度だけ残し、打つたびに取りに行かない', async () => {
    const fetched = answers({});
    vi.stubGlobal('fetch', fetched);
    const { bringSymbols, kicadCards } = await import('./kicadSymbols.ts');

    expect(await bringSymbols(SOURCE)).toBe(false);
    expect(await bringSymbols(SOURCE)).toBe(false);

    expect(kicadCards()).toBeUndefined();
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(document.querySelector('#log-rows')?.textContent).toContain('ライブラリ My を取れませんでした');
  });

  test('内蔵の記号と kicad の無い本文では、何も取りに行かない', async () => {
    const fetched = answers({});
    vi.stubGlobal('fetch', fetched);
    const { bringSymbols } = await import('./kicadSymbols.ts');

    await bringSymbols('parts:\n  R1: resistor 1,1 3,1 1k\n');

    expect(fetched).not.toHaveBeenCalled();
  });
});
