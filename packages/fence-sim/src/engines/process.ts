import { spawn } from 'node:child_process';
import { lstat, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TOO_LARGE, UNSETTLED, UNSETTLED_MESSAGE } from '../core/types.ts';
import type { Engine, EngineResult } from '../core/types.ts';
import { readRaw } from './raw.ts';

/**
 * 機械に入っている ngspice を起こす。使い捨てのフォルダに字を置き、結果の `.raw` を読んで、フォルダごと消す。
 *
 * 渡す字は circuit-fence が数と識別子から組んだ物だけ。それでも、起こす側で量を切る —
 * `ulimit` で CPU の時間とファイルの大きさを決めておくので、見張りのスレッドごと止められても回り続けない。
 */
export type ProcessOptions = {
  readonly command?: string;
  /** 使えるメモリ (KB)。掛けられない機械 (macOS) では掛けずに回す。 */
  readonly memoryKb?: number;
};

const MAX_LOG = 4000;
/** `.raw` の見出しと、素子の中の節点の分の余裕。 */
const FILE_SLACK = 1_000_000;
const BLOCK = 512;
const PREFIX = 'fence-sim-';
/** これより古いフォルダは、回している途中で止められたときの残り。 */
const STALE_MS = 5 * 60_000;
const GRACE_MS = 200;
/** この利用者の番号 (Windows には無い)。 */
const OWN_UID = typeof process.getuid === 'function' ? process.getuid() : null;

/** 使えるメモリ (KB)。渡された `.subckt` を広げた回路が、機械のメモリを使い切らないように。 */
const MEMORY_KB = 1_500_000;
/** `sh` (dash) の `ulimit` は 1 度に 1 つしか受けない。メモリの上限は、掛けられない機械 (macOS) では掛けずに回す。 */
const LIMITED = 'ulimit -t "$1" && ulimit -f "$2" && { ulimit -v "$3" 2>/dev/null || true; } && shift 3 && exec "$@"';

type Ended = { readonly code: number | null; readonly output: string; readonly timedOut: boolean; readonly error: string | null };

function execute(command: string, args: readonly string[], cwd: string, timeoutMs: number, maxBytes = FILE_SLACK, memoryKb = MEMORY_KB): Promise<Ended> {
  return new Promise((resolve) => {
    const seconds = String(Math.ceil(timeoutMs / 1000) + 1);
    const child = spawn('/bin/sh', ['-c', LIMITED, 'sh', seconds, String(Math.ceil(maxBytes / BLOCK)), String(memoryKb), command, ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      // 親の環境 (鍵など) は渡さない。
      env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: cwd, LANG: 'C', OMP_NUM_THREADS: '1' },
    });
    let output = '';
    let timedOut = false;
    const collect = (chunk: Buffer): void => {
      if (output.length < MAX_LOG * 4) output += chunk.toString('latin1');
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    const end = (code: number | null, error: string | null): void => {
      clearTimeout(timer);
      resolve({ code, output, timedOut, error });
    };
    child.on('error', (error) => end(null, error.message));
    child.on('close', (code) => end(code, null));
  });
}

/** エラーの行だけを残す (版の名乗りやメモリの報告は要らない)。フォルダの名前は消す。 */
export const troubleOf = (output: string, folder: string): string => {
  const lines = output.replaceAll(folder, '').split('\n').map((line) => line.trim())
    .filter((line) => /error|warning|singular|timestep|too small|failed|unknown|abort/i.test(line));
  return [...new Set(lines)].slice(0, 12).join('\n').slice(0, MAX_LOG);
};

export async function processVersion(command = 'ngspice'): Promise<string | null> {
  if (process.platform === 'win32') return null;
  const { output, error } = await execute(command, ['--version'], tmpdir(), 3000);
  return error === null ? (/ngspice-(\d+(?:\.\d+)?)/.exec(output)?.[1] ?? null) : null;
}

/** スレッドごと止められると後始末が走らず、フォルダが残る。次に回すときに片付ける。 */
export async function sweepStale(root = tmpdir(), now = Date.now()): Promise<void> {
  const names = await readdir(root).catch(() => []);
  await Promise.all(names.filter((name) => name.startsWith(PREFIX)).map(async (name) => {
    const path = join(root, name);
    // リンクはたどらない。自分が作った本物のフォルダだけを消す (共有の一時フォルダに、同じ名前で置かれた他人の物に触れない)。
    const found = await lstat(path).catch(() => null);
    if (found === null || !found.isDirectory() || (OWN_UID !== null && found.uid !== OWN_UID)) return;
    if (now - found.mtimeMs > STALE_MS) await rm(path, { recursive: true, force: true }).catch(() => undefined);
  }));
}

export function processEngine({ command = 'ngspice', memoryKb = MEMORY_KB }: ProcessOptions = {}): Engine {
  let found: Promise<string | null> | null = null;
  /** 見つかった版は覚えておく。見つからなければ、次にまた探す。 */
  const version = async (): Promise<string | null> => {
    found ??= processVersion(command);
    const known = await found;
    if (known === null) found = null;
    return known;
  };
  return {
    name: 'process',
    version,
    dispose: () => Promise.resolve(),
    run: async (deck, { timeoutMs, maxValues, plot }): Promise<EngineResult> => {
      const known = await version();
      if (known === null) return { ok: false, reason: 'failed', message: 'ngspice が見つかりません' };
      await sweepStale();
      const maxBytes = maxValues * 8 + FILE_SLACK;
      const folder = await mkdtemp(join(tmpdir(), PREFIX));
      try {
        await writeFile(join(folder, 'deck.cir'), deck);
        const { output, timedOut } = await execute(command, ['-b', '-n', '-r', 'out.raw', 'deck.cir'], folder, timeoutMs + GRACE_MS, maxBytes, memoryKb);
        if (timedOut) return { ok: false, reason: 'timeout', message: '時間切れ' };
        const path = join(folder, 'out.raw');
        const size = await stat(path).then((found) => found.size, () => 0);
        // `ulimit` で切られた書きかけも、ここに来る。
        if (size >= maxBytes - BLOCK) return { ok: false, reason: 'large', message: TOO_LARGE };
        const vectors = size === 0 ? null : readRaw(await readFile(path), plot === 'disto2' ? 1 : 0);
        if (UNSETTLED.test(output)) return { ok: false, reason: 'failed', message: UNSETTLED_MESSAGE };
        const trouble = troubleOf(output, folder);
        // 途中で収束しなくなると、書きかけの結果を残して終わる。それを答えにしない。
        if (vectors === null || /simulation\(s\) aborted|timestep too small|singular matrix.*\n.*abort/i.test(output)) {
          return { ok: false, reason: 'failed', message: trouble === '' ? '結果が出ませんでした' : trouble };
        }
        return { ok: true, version: known, vectors };
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
  };
}
