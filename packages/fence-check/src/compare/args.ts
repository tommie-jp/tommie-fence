export const COMPARE_USAGE = `使い方: fence-check compare <Markdown> [--figures <行,行,...>] [--base <行>] [--same <基準の名前=この図の名前>]... [--json]

  同じ回路を描いた図 (回路図・ブレッドボード図・基板図) のネットリストを突き合わせて、
  合ったネットの数、合わないピンの組、片方にしか無い部品、比べから外した物を言う。

  選ばなければ、題が同じ図を組にする (頭の「回路図03」「図03」は落として比べる)。基準は回路図。
  題の違う図は組まない (別の回路どうしを比べて食い違いを言わないため)。--figures で選ぶ。

  --figures 比べる図を、フェンスの開き記号の行で選ぶ
  --base    基準にする図の行 (書かなければ回路図。無ければ先に書いた図)
  --same    呼び名の違う同じ物を教える。部品は U1=MCU、ピンは U1.Vout=U1.3 (左が基準の名前)。何度でも書ける
  --json    結果を JSON で標準出力へ

終了コード: どの組にも合わない所が無ければ 0、合わない所があるか組が 1 つも無ければ 1、引数とファイルの誤りは 2。`;

export type CompareArgs = {
  readonly target: string;
  readonly figures: readonly number[] | null;
  readonly base: number | null;
  readonly same: readonly string[];
  readonly json: boolean;
};

export type CompareArgsResult =
  | { readonly ok: true; readonly value: CompareArgs }
  | { readonly ok: false; readonly message: string };

const lineOf = (value: string): number | null => (/^[1-9]\d*$/.test(value) ? Number(value) : null);

export function parseCompareArgs(argv: readonly string[]): CompareArgsResult {
  const targets: string[] = [];
  let figures: number[] | null = null;
  let base: number | null = null;
  const same: string[] = [];
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === '--json') {
      json = true;
      continue;
    }
    if (arg === '--figures' || arg === '--base' || arg === '--same') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) return { ok: false, message: `${arg} の後に値がありません` };
      index += 1;
      if (arg === '--same') {
        same.push(value);
        continue;
      }
      const lines = value.split(',').map((one) => lineOf(one.trim()));
      if (lines.includes(null) || (arg === '--base' && lines.length !== 1)) {
        return { ok: false, message: `${arg} はフェンスの行 (1 以上の整数) です: ${value}` };
      }
      if (arg === '--base') base = lines[0] ?? null;
      else figures = [...(figures ?? []), ...lines.flatMap((line) => (line === null ? [] : [line]))];
      continue;
    }
    if (arg.startsWith('--')) return { ok: false, message: `知らない指定です: ${arg}` };
    targets.push(arg);
  }
  if (targets.length !== 1) return { ok: false, message: '突き合わせる Markdown を 1 つ書きます' };
  return { ok: true, value: { target: targets[0]!, figures, base, same, json } };
}
