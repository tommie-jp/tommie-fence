import { installedKicadDirs } from 'part-card/node';
import type { SearchOptions } from 'part-index';
import { NO_INDEX, fetchKicad, indexDirectory, openIndex } from 'part-index/node';
import type { Built } from 'part-index/node';

/**
 * `part-card kicad-fetch` `kicad-index` `search`: KiCad の公式ライブラリを取り、索引を作り、言葉から記号を探す
 * (52 の docs/197 の期 C)。見つけた記号は `vendor-kicad` で写す。
 */
export const LIBRARY_USAGE = `  part-card kicad-fetch
  part-card kicad-index [<symbols のディレクトリ>]
  part-card search <言葉...> [--library <ライブラリ>] [--pins <本数>] [--limit <個数>]

  KiCad の公式の記号 (約 23,000 個) を言葉から探します。先に索引を 1 度作ります。
  kicad-fetch は公式ライブラリ (約 12 MB、版は固定) を gitlab.com から取り、kicad-index は
  入れてある KiCad から作ります (省くと探します)。控えの置き場は TOMMIE_FENCE_CACHE で変えられます。
  言葉は型番の一部・英語の説明・ピンの名前・おもな日本語で、全部に当たる物を出します
  (search 555、search 温度センサ I2C、search low dropout 3.3V、search SDA SCL --pins 8)。`;

type Say = (line: string) => void;

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function report(built: Built, out: Say): number {
  out(`索引ができました: 記号 ${built.symbols} 個${built.skipped.length === 0 ? '' : ` (描けないので載せなかった物 ${built.skipped.length} 個)`}`);
  out('part-card search <言葉> で探せます');
  return 0;
}

/** 終了コードを返す。 */
export async function fetchMain(argv: readonly string[], out: Say = console.log, warn: Say = console.error): Promise<number> {
  if (argv.length > 0) {
    warn(`kicad-fetch は何も受けません: ${argv.join(' ')}\n\n使い方:\n${LIBRARY_USAGE}`);
    return 2;
  }
  try {
    return report(await fetchKicad({ said: out }), out);
  } catch (error) {
    warn(`誤り: ${reason(error)}`);
    return 1;
  }
}

export function indexMain(argv: readonly string[], out: Say = console.log, warn: Say = console.error): number {
  if (argv.length > 1 || argv.some((one) => one.startsWith('-'))) {
    warn(`kicad-index は symbols のディレクトリを 1 つだけ受けます\n\n使い方:\n${LIBRARY_USAGE}`);
    return 2;
  }
  const root = argv[0] ?? installedKicadDirs()[0];
  if (root === undefined) {
    warn('誤り: 入れてある KiCad が見つかりません。symbols のディレクトリを書くか、part-card kicad-fetch で公式ライブラリを取ります');
    return 1;
  }
  try {
    out(`${root} から索引を作っています…`);
    return report(indexDirectory(root), out);
  } catch (error) {
    warn(`誤り: ${reason(error)}`);
    return 1;
  }
}

type Args = { readonly query: string; readonly options: SearchOptions };

function parse(argv: readonly string[]): Args | string {
  const words: string[] = [];
  let options: SearchOptions = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index] ?? '';
    if (argument === '--library' || argument === '--pins' || argument === '--limit') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) return `${argument} の後ろに値を書きます`;
      index += 1;
      if (argument === '--library') options = { ...options, library: value };
      else if (!/^[1-9]\d{0,4}$/.test(value)) return `${argument} は 1 以上の整数で書きます (書かれていたのは ${value})`;
      else options = argument === '--pins' ? { ...options, pins: Number(value) } : { ...options, limit: Number(value) };
    } else if (argument.startsWith('--')) return `知らないオプションです: ${argument}`;
    else words.push(argument);
  }
  return { query: words.join(' '), options };
}

export function searchMain(argv: readonly string[], out: Say = console.log, warn: Say = console.error): number {
  const args = parse(argv);
  if (typeof args === 'string') {
    warn(`${args}\n\n使い方:\n${LIBRARY_USAGE}`);
    return 2;
  }
  try {
    const index = openIndex();
    if (index === null) {
      warn(NO_INDEX);
      return 1;
    }
    try {
      const found = index.search(args.query, args.options);
      if (typeof found === 'string') {
        warn(found);
        return 2;
      }
      out(`「${args.query}」に当たる記号は ${found.total} 個です${found.total > found.hits.length ? ` (先頭の ${found.hits.length} 個。言葉を足すと絞れます)` : ''}`);
      for (const hit of found.hits) {
        out(`${hit.ref}${hit.bundled ? ' [内蔵]' : ''} — ピン ${hit.pins} 本${hit.units > 1 ? `・${hit.units} ユニット` : ''} — ${hit.description}`);
      }
      const other = found.hits.find((hit) => !hit.bundled);
      if (other !== undefined) out(`[内蔵] でない記号は、写してから描きます: part-card vendor-kicad ${other.ref}`);
      return found.total === 0 ? 1 : 0;
    } finally {
      index.close();
    }
  } catch (error) {
    warn(`誤り: ${reason(error)}`);
    return 1;
  }
}
