import { spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { restartEnv } from './host/startEnv.ts';

/**
 * npm の `tommie-fence-mcp` の入口。手元版 (`server.cjs`) を起こすだけ。
 *
 * Windows では、フォントの設定を環境変数で渡して別のプロセスとして起こす (`host/startEnv.ts`)。待つ側を軽くするため、
 * サーバーの束はここでは読まない。標準入出力はそのまま渡すので、相手が話を終えればサーバーが終わり、こちらも終わる。
 */
const here = dirname(realpathSync(process.argv[1] ?? '.'));
const server = join(here, 'server.cjs');
const env = restartEnv(process.platform, process.env, join(here, 'fonts.conf'), existsSync);

const runHere = async (): Promise<void> => {
  // サーバーは、手引きと計算の束を自分の置き場の隣から探す (`argv[1]`)。同じフォルダなので、そのままでよい。
  await import(pathToFileURL(server).href);
};

if (env === null) {
  void runHere();
} else {
  const child = spawn(process.execPath, [...process.execArgv, server, ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: true });
  child.once('error', (error) => {
    console.error(`fence-mcp: フォントの設定を渡して起こせなかったので、そのまま動きます (PNG の字が別のフォントになることがあります)。${error.message}`);
    void runHere();
  });
  child.once('exit', (code) => process.exit(code ?? 1));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => child.kill(signal));
}
