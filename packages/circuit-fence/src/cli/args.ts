/**
 * CLI の引数。**読み取りは fence-kit にある** (`parseCliArgs`) — 3 つのフェンスで
 * 同じ規則なので写しを持たない。ここに残るのは**このフェンスの使い方の字**と、
 * このフェンスだけの決まり (もう効かない旗と、check が何も書き出さないこと)。
 */
import { parseCliArgs } from 'fence-kit/cli';
import { CARD_FLAGS, CARD_USAGE, CARD_VALUES } from 'part-card/cli';
import type { ArgsResult } from 'fence-kit/cli';

export type { ArgsResult, CliCommand } from 'fence-kit/cli';

/**
 * もう効かない旗。TeX を外したので (52 の docs/182 の段 3)、控える図も埋め込む TeX のフォントも無い。
 * 古い台本 (教科書の描き直しなど) を落とさないよう、受けて何もしない。
 */
export const RETIRED_FLAGS = ['--embed-fonts'] as const;
export const RETIRED_VALUES = ['--cache'] as const;

/** TeX の原稿を書き出す旗。描き手から TeX を外したので断る。 */
export const EMIT_TEX = '--emit-tex';

/** SPICE のネットリストを書き出す動詞。読み方は render と同じで、立てる旗だけが違う。 */
export const SPICE = 'spice';

/** KiCad の回路図を書き出す動詞。`spice` と同じく、読み方は render と同じ。 */
export const TO_KICAD = 'to-kicad';

/** KiCad の回路図を読む動詞。入力が Markdown でないので、読み取りごと別にする (`fromKicad.ts`)。 */
export const FROM_KICAD = 'from-kicad';

export const USAGE = `使い方:
  circuit-fence render <ファイルかディレクトリ...> [--out <出力先>]
  circuit-fence check  <ファイルかディレクトリ...>
  circuit-fence spice  <ファイルかディレクトリ...> [--out <出力先>]
  circuit-fence from-kicad <図.kicad_sch...> [--out <出力先>]
  circuit-fence to-kicad <ファイルかディレクトリ...> [--out <出力先>]
  circuit-fence --version

  .md からは \`\`\`circuit フェンスを取り出し、.yaml はそのまま 1 枚の図として描きます。
  1 枚につき .svg を書き出します。--out を省くと入力と同じ場所に書き出します。
  図の字は読み手の環境のゴシック体で出ます (Noto Sans CJK JP があればそれ)。

  check は何も書き出さず、読めなかった行とネットリストと ERC を出します。
  書きながら回すときや CI で使えます。読めなかった行が 1 つでもあれば 0 以外で終わります。

  spice は SPICE のネットリスト (.cir) を書き出します。解析と信号源は spice: の欄に書きます。
  書き出せない部品が 1 つでもあれば、その図は書き出さずに理由を出します (0 以外で終わります)。

  from-kicad は KiCad 6 以降の回路図を読み、\`\`\`circuit フェンスの入った .md を書き出します。
  位置・向き・線は KiCad のまま写します。内蔵に無い記号は .tommie-fence/kicad/ に写します
  (上のフォルダに置き場があればそこへ、無ければ出力先に作ります)。
  既にあるファイルは上書きしません。写さなかった物は、お知らせで言います。

  to-kicad は KiCad 9 以降の回路図 (.kicad_sch) を書き出します。部品は KiCad の記号に、
  合う記号の無い IC などは箱の記号にします。KiCad で保存した図面は上書きしません。

  --version は処理系の版を出します。図の右下にも既定で刻みます (消すなら style: stamp: off)
  (字は処理系が埋めるので、手で書いて古びることがありません)。

  --embed-fonts と --cache は受けますが、何もしません (TeX を外す前の旗)。

${CARD_USAGE}
  KiCad の記号: 内蔵にも手元の写し (.tommie-fence/kicad/) にも無い記号は、索引 (part-card kicad-fetch) があれば、
  その元のライブラリから読んで描き、読んだ記号を言います (その機械でだけ描けます。残すなら part-card vendor-kicad で写します)。
  --no-cards と --strict-cards のときは読みません。`;

const invalid = (message: string): ArgsResult => ({ ok: false, message });

export function parseArgs(argv: readonly string[]): ArgsResult {
  if (argv.includes(EMIT_TEX)) {
    return invalid(`${EMIT_TEX} はなくなりました (回路図は TeX を使わずに描きます。図は render の .svg を使ってください)`);
  }
  const verb = [SPICE, TO_KICAD].find((name) => name === argv[0]);
  const parsed = parseCliArgs(verb !== undefined ? ['render', ...argv.slice(1)] : argv, [...RETIRED_FLAGS, ...CARD_FLAGS], [...CARD_VALUES, ...RETIRED_VALUES]);
  if (!parsed.ok) return parsed;
  if (verb !== undefined) return { ok: true, value: { ...parsed.value, flags: new Set([...parsed.value.flags, verb]) } };
  // check は何も書き出さないので、書き出し先を受けると嘘になる (`--out` は共有の読み取りが断る)。
  if (parsed.value.command === 'check' && RETIRED_FLAGS.some((flag) => parsed.value.flags.has(flag))) {
    return invalid('check は何も書き出しません (--embed-fonts は render で使う旗でした)');
  }
  return parsed;
}
