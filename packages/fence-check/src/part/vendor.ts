import { dirname, join, relative } from 'node:path';
import { kicadPinIds, kicadPlainName, readKicadSymbol } from 'fence-kit';
import type { KicadSymbol } from 'fence-kit';
import { isBundledKicadRef } from 'kicad-symbols';
import { findCardDir, installedKicadDirs, takeKicadSymbol, writeKicadSymbol } from 'part-card/node';
import type { KicadTaken } from 'part-card/node';
import { openIndex, takeFromIndex } from 'part-index/node';
import type { KicadIndex } from 'part-index/node';

/**
 * `part-card vendor-kicad`: KiCad の記号を手元へ写す (52 の docs/197 の段 B1)。
 * 写す前に読めることを確かめ、写したあと、図に書く行とピンの呼び名を出す。
 */
export const VENDOR_USAGE = `  part-card vendor-kicad <ライブラリ/記号...> [--from <写し元>] [--to <置き場>] [--force]

  KiCad の記号 (と親) を .tommie-fence/kicad/ へ写します。写した記号は circuit フェンスで
  「U1: kicad 5,4 ライブラリ/記号」と描けます。--from は KiCad の symbols のディレクトリか、
  .kicad_sym のファイル (部品メーカーや自作のライブラリ)。省くと、search の索引の元 (取って来た公式
  ライブラリ) と、入れてある KiCad を順に探します。索引があれば、記号の名前だけでも書けます (NE555P)。
  --to を省くと、今の場所から上へ辿って見つけた .tommie-fence/ (無ければここに作る) へ書きます。
  中身の違う写しがあれば書きません (--force で上書き)。`;

type Args = { readonly refs: readonly string[]; readonly from: string | null; readonly to: string | null; readonly force: boolean };

function parse(argv: readonly string[]): Args | string {
  const refs: string[] = [];
  const values: Record<'--from' | '--to', string | null> = { '--from': null, '--to': null };
  let force = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index] ?? '';
    if (argument === '--from' || argument === '--to') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('-')) return `${argument} の後ろに場所を書きます`;
      values[argument] = value;
      index += 1;
    } else if (argument === '--force') force = true;
    else if (argument.startsWith('-')) return `知らないオプションです: ${argument}`;
    else refs.push(argument);
  }
  if (refs.length === 0) return '写す記号を「ライブラリ/記号」で書きます (Timer/NE555P)';
  return { refs, from: values['--from'], to: values['--to'], force };
}

const LETTERS = 26;

/** 図に書く行 (ユニットに分かれた記号は 1 つ目の分) と、ピンの呼び名。 */
export function describeKicadSymbol(ref: string, symbol: KicadSymbol): readonly string[] {
  const letter = symbol.units === 1 ? '' : 'A';
  const lines = [`  図に書く行: U1${letter}: kicad 5,4 ${ref}`];
  if (symbol.units > 1) lines.push(`  ユニットは ${symbol.units} つ (ID の末尾の大文字 A〜${String.fromCharCode(64 + Math.min(symbol.units, LETTERS))} で選びます)`);
  const named: string[] = [];
  const unnamed: string[] = [];
  for (let unit = 1; unit <= symbol.units; unit += 1) {
    const pins = symbol.pins.filter((pin) => pin.unit === unit || (pin.unit === 0 && unit === 1));
    const ids = kicadPinIds(pins);
    for (const pin of pins) {
      const id = ids.get(pin.number);
      if (id !== undefined) named.push(`${pin.number}=${id}`);
      else unnamed.push(pin.name === '' ? pin.number : `${pin.number} (${kicadPlainName(pin.name)})`);
    }
  }
  if (named.length > 0) lines.push(`  ピンの呼び名: ${named.join(' ')}`);
  if (unnamed.length > 0) lines.push(`  番号だけで指すピン: ${unnamed.join(' ')}`);
  return lines;
}

/** 索引を開く。使えなければ (無い・壊れている・古い Node) 入れてある KiCad だけで進め、理由は言う。 */
function indexFor(warn: (line: string) => void): KicadIndex | null {
  try {
    return openIndex();
  } catch (error) {
    warn(`お知らせ: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** `--from` を省いたときの探し方: 索引の元 → 入れてある KiCad。名前だけの参照は索引で 1 つに決まるときだけ通す。 */
function takeAnywhere(ref: string, index: KicadIndex | null): KicadTaken {
  if (index === null) return takeKicadSymbol(ref, installedKicadDirs());
  const refs = ref.includes('/') ? [ref] : index.refsNamed(ref);
  if (refs.length > 1) return { ok: false, error: `${ref} は ${refs.length} つのライブラリにあります。どれかを書きます: ${refs.join(' / ')}` };
  const [full] = refs;
  if (full === undefined) return { ok: false, error: `${ref} という名前の記号は索引にありません。part-card search で探します` };
  const [taken = { ok: false, error: `${full} を取り出せません` } as const] = takeFromIndex(index, [full]);
  if (taken.ok) return taken;
  const installed = takeKicadSymbol(full, installedKicadDirs());
  return installed.ok ? installed : taken;
}

/** 終了コードを返す (1 つでも写せなければ 1、書き方の誤りは 2)。 */
export function vendorMain(argv: readonly string[], out = console.log, warn = console.error, cwd = process.cwd()): number {
  const args = parse(argv);
  if (typeof args === 'string') {
    warn(`${args}\n\n使い方:\n${VENDOR_USAGE}`);
    return 2;
  }
  const { from } = args;
  const index = from === null ? indexFor(warn) : null;
  const cards = findCardDir(cwd);
  const dir = args.to ?? (cards === null ? join(cwd, '.tommie-fence', 'kicad') : join(dirname(cards), 'kicad'));
  let failed = 0;
  for (const ref of args.refs) {
    try {
      const taken = from === null ? takeAnywhere(ref, index) : takeKicadSymbol(ref, [from]);
      if (!taken.ok) {
        warn(`誤り: ${taken.error}`);
        failed += 1;
        continue;
      }
      const full = `${taken.library}/${taken.name}`;
      if (isBundledKicadRef(full)) {
        out(`${full}: 内蔵の記号なので、写さなくても描けます`);
        continue;
      }
      const read = readKicadSymbol(taken.name, (name) => taken.files.find((file) => file.name === name)?.text ?? null);
      if (!read.ok) {
        warn(`誤り: ${full}: ${read.error}`);
        failed += 1;
        continue;
      }
      const written = writeKicadSymbol(dir, taken, args.force);
      const kept = written.filter((file) => file.state === 'kept');
      if (kept.length > 0) {
        warn(`誤り: ${full}: 中身の違う写しがあるので書きません (${kept.map((file) => relative(cwd, file.path)).join(' ')})。上書きするなら --force`);
        failed += 1;
        continue;
      }
      out(`${full}: ${taken.source} から`);
      const said = { new: '書きました', same: '同じ写しがあります', changed: '上書きしました', kept: '' } as const;
      for (const file of written) out(`  ${relative(cwd, file.path)} (${said[file.state]})`);
      for (const line of describeKicadSymbol(full, read.value)) out(line);
    } catch (error) {
      warn(`誤り: ${ref}: ${error instanceof Error ? error.message : String(error)}`);
      failed += 1;
    }
  }
  index?.close();
  return failed === 0 ? 0 : 1;
}
