// kicad:image の純関数と、コンテナの起こし方。

/** 公開版の配備と同じメモリの上限 (MB)。 */
export const LIMIT_MB = 768;
/** 使ってよい割合。越えたら、落ちる前に知らせる。 */
const SAFE = 0.85;

/** 公開版の配備と同じ指定 (読むだけの置き場・権限なし・メモリと CPU の上限)。違うのは、回数の上限だけ (全数を頼むため)。 */
export const RUN_FLAGS = [
  '--read-only', '--tmpfs', '/tmp', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
  '--memory', `${LIMIT_MB}m`, '--memory-swap', `${LIMIT_MB}m`, '--cpus', '2', '--pids-limit', '256',
  '-e', 'NODE_OPTIONS=--no-warnings', '-e', 'FENCE_MCP_RATE_PER_MINUTE=100000',
];

/** `--image=` だけを取り、残りは kicad:reach へ渡す。宿主を選ぶ指定は、ここでは決まっているので断る。 */
export function argsOf(args) {
  const taken = args.find((arg) => /^--(host|url|per-minute)(=|$)/.test(arg));
  if (taken !== undefined) throw new Error(`${taken.split('=')[0]} は書けません (頼む相手は、起こしたコンテナです)`);
  const images = args.filter((arg) => /^--image(=|$)/.test(arg));
  const image = images[0]?.slice('--image='.length) ?? null;
  if (images.length > 1 || image === '') throw new Error('--image=<イメージの名前> を 1 つ書きます');
  return { image, rest: args.filter((arg) => !images.includes(arg)) };
}

const UNITS = { B: 1 / 1024 / 1024, KiB: 1 / 1024, MiB: 1, GiB: 1024 };

/** `docker stats` の `123.4MiB / 768MiB` の並びから、使っている量 (MB)。 */
export const mbOf = (text) => [...text.matchAll(/([\d.]+)(B|KiB|MiB|GiB) \/ /g)].map(([, amount, unit]) => Number(amount) * UNITS[unit]);

export function memoryVerdict({ peak, isKilled, isRunning }) {
  const share = `最大 ${Math.round(peak)} MB / ${LIMIT_MB} MB (${Math.round((100 * peak) / LIMIT_MB)}%)`;
  if (isKilled || !isRunning) return { ok: false, line: `**不合格**: コンテナが${isKilled ? 'メモリ不足で' : '途中で'}止まりました (${share})` };
  if (peak === 0) return { ok: false, line: '**不合格**: メモリを 1 度も測れませんでした' };
  if (peak > LIMIT_MB * SAFE) return { ok: false, line: `**不合格**: メモリが上限の ${SAFE * 100}% を越えました (${share})` };
  return { ok: true, line: `**合格**: メモリは${share}` };
}
