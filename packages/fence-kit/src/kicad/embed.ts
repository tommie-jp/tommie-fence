import { kicadParentOf } from './library.ts';
import type { KicadSource } from './symbol.ts';

/** 親を辿る段数 (`library.ts` と同じ)。 */
const MAX_PARENTS = 4;

/** 記号の塊 `(symbol "名前" …)` の、名前の後ろから閉じ括弧の前まで。 */
function bodyOf(text: string, name: string): string | null {
  const head = `(symbol "${name}"`;
  const start = text.indexOf(head);
  return start < 0 ? null : text.slice(start + head.length, text.trimEnd().lastIndexOf(')')).trimEnd();
}

/**
 * KiCad 10 で増えた語。KiCad 9 は知らない語が 1 つでもあると、図面ごと開けない。ほとんどは見え方と部品表の設定。
 * `duplicate_pin_numbers_are_jumpers` と `jumper_pin_groups` (ピンどうしが中でつながる) も落とす: フェンスの図では、そのピンどうしはつながらない。
 * 引用符の中の字は、同じ綴りでも触らない。
 */
const SINCE_TEN = /"(?:[^"\\]|\\.)*"|(?<!\s)\s*\((?:in_pos_files|show_name|do_not_autoplace|duplicate_pin_numbers_are_jumpers|jumper_pin_groups|body_styles)\b(?:\s+[\w-]+|\s*"(?:[^"\\]|\\.)*"|\s*\((?:[^()"]|"(?:[^"\\]|\\.)*")*\))*\s*\)/g;
const forNine = (text: string): string => text.replace(SINCE_TEN, (found) => (found.startsWith('"') ? found : ''));

/**
 * 記号を、回路図 (`.kicad_sch` の `lib_symbols`) に埋める形の字にする (52 の docs/215)。
 * **中の字は逐語のまま**で、変えるのは名前 (`R` → `Device:R`) と、KiCad 9 の読めない語を落とすことだけ。
 *
 * 回路図の中には親を置けないので、派生 (`extends`) の記号は、親の字を子の名前で埋める (図形とピンは親と同じ)。
 * `source` は記号の名前からファイルの字 (記号 1 つのライブラリ) を引く口。見つからなければ null。
 */
export function embedKicadSymbol(ref: string, source: KicadSource): string | null {
  const [library = '', name = ''] = ref.split('/');
  let root = name;
  for (let depth = 0; depth <= MAX_PARENTS; depth += 1) {
    const text = source(root);
    if (text === null) return null;
    const parent = kicadParentOf(text);
    if (parent === undefined) {
      const body = bodyOf(text, root);
      return body === null ? null : `(symbol "${library}:${name}"${forNine(body).replaceAll(`(symbol "${root}_`, () => `(symbol "${name}_`)}`;
    }
    root = parent;
  }
  return null;
}
