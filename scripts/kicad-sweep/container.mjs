// KiCad の公式のコンテナで kicad-cli を動かす (kicad:compare と kicad:circuits が使う)。
import { spawnSync } from 'node:child_process';

/** 正解の版も固定する。上げるときはここを替え、使う試験の --update の差分を見る。 */
export const IMAGE = 'kicad/kicad:10.0.9@sha256:a76312572fee46b01e877c387935de542c5715d5c538ae7a6b3557663e92cc10';
/** 言ったことの字 (1 枚に 1 行) の上限。いちばん大きい冊で 1 MB に届かない。 */
const MAX_OUTPUT = 64 * 1024 * 1024;

export const hasDocker = () => spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;

function docker(what, args) {
  const { status, error, stdout, stderr } = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: MAX_OUTPUT });
  if (error !== undefined) throw error;
  if (status !== 0) throw new Error(`${what}が動きません (${status}): ${stderr.trim().slice(-400)}`);
  return stdout;
}

export const pullKicad = () => docker('docker pull ', ['pull', '--quiet', IMAGE]);

/** コンテナの中で kicad-cli を動かし、言ったことを返す。`/out` は `out`、`/symbols` は `root` (公式ライブラリ。要るときだけ)。 */
export const kicadCli = ({ out, root = null }, args) => docker(`kicad-cli ${args.slice(0, 2).join(' ')} `, [
  'run', '--rm', '--network', 'none', '--user', `${process.getuid()}:${process.getgid()}`, '-e', 'HOME=/tmp',
  ...(root === null ? [] : ['-v', `${root}:/symbols:ro`]), '-v', `${out}:/out`, IMAGE, 'kicad-cli', ...args,
]);

/** 1 つのコンテナの中で、`out` を開いてシェルの 1 行を動かす。図 1 枚ごとにコンテナを起こすと、枚数の多い試験では遅い。 */
export function kicadShell(out, line, input) {
  const { status, error, stderr } = spawnSync('docker', ['run', '--rm', '-i', '--network', 'none', '--user', `${process.getuid()}:${process.getgid()}`, '-e', 'HOME=/tmp', '-v', `${out}:/out`, '-w', '/out', IMAGE, 'sh', '-c', line], { input, encoding: 'utf8', maxBuffer: MAX_OUTPUT });
  if (error !== undefined) throw error;
  if (status !== 0) throw new Error(`コンテナの中の命令が動きません (${status}): ${stderr.trim().slice(-400)}`);
}
