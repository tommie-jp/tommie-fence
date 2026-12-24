import { ENGINE_CHOICES, isEngineChoice } from '../engines/auto.ts';
import type { EngineChoice } from '../engines/auto.ts';

export type Args = {
  readonly file: string;
  readonly engine: EngineChoice;
  readonly analysis?: string;
  readonly values: Readonly<Record<string, string>>;
  readonly sweep: Readonly<Record<string, readonly string[]>>;
  /** 何枚めの circuit フェンスか (1 始まり)。省けば全部。 */
  readonly figure?: number;
  readonly deck: boolean;
};

export const USAGE = `使い方: fence-sim run 題.md [--figure 番号] [--analysis "ac dec 50 10 1M"]
                     [--set R3=2.2k] [--sweep R3=1k,2.2k,4.7k] [--engine ${ENGINE_CHOICES.join('|')}] [--deck]

  circuit フェンスの回路図を ngspice で回し、数の表と graph フェンスを出します。
  --set    部品の値を差し替えて回し、差し替えた回路図も出します (何度でも)
  --sweep  部品の値を振り、組ごとの表を出します (何度でも)
  --deck   組んだネットリストも出します`;

/** 引数を読む。読めなければ理由の字を返す。 */
export function parseArgs(argv: readonly string[]): Args | string {
  const [command, ...rest] = argv;
  if (command !== 'run') return command === undefined ? USAGE : `知らない命令です: ${command}`;
  let args: Args = { file: '', engine: 'auto', values: {}, sweep: {}, deck: false };
  for (let i = 0; i < rest.length; i += 1) {
    const word = rest[i] as string;
    if (word === '--deck') {
      args = { ...args, deck: true };
    } else if (word.startsWith('--')) {
      const value = rest[i += 1];
      if (value === undefined) return `${word} の後ろに値がありません`;
      const pair = /^([^=]+)=(.+)$/.exec(value);
      if (word === '--analysis') args = { ...args, analysis: value };
      else if (word === '--engine' && isEngineChoice(value)) args = { ...args, engine: value };
      else if (word === '--engine') return `--engine は ${ENGINE_CHOICES.join(' / ')} です`;
      else if (word === '--figure' && /^[1-9]\d*$/.test(value)) args = { ...args, figure: Number(value) };
      else if (word === '--figure') return '--figure は 1 からの番号です';
      else if ((word === '--set' || word === '--sweep') && pair === null) return `${word} は R3=2.2k の形で書きます`;
      else if (word === '--set') args = { ...args, values: { ...args.values, [pair?.[1] ?? '']: pair?.[2] ?? '' } };
      else if (word === '--sweep') args = { ...args, sweep: { ...args.sweep, [pair?.[1] ?? '']: (pair?.[2] ?? '').split(',') } };
      else return `知らない引数です: ${word}`;
    } else if (args.file === '') {
      args = { ...args, file: word };
    } else {
      return `ファイルは 1 つだけです: ${word}`;
    }
  }
  return args.file === '' ? 'Markdown のファイルを書いてください' : args;
}
