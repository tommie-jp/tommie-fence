import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { removeFolder } from './removeFolder.mjs';

/**
 * **WSL から、Windows 側の VS Code で `main.mjs` を回す。** WSL からは Windows の localhost に
 * 届かない (NAT) ので、この道具ごと Windows の一時フォルダへ写し、Windows の Node で動かす。
 * 要る物は Windows の Node.js と VS Code。
 */
const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({ options: { vsix: { type: 'string' }, out: { type: 'string' } } });

const NODE = '/mnt/c/Program Files/nodejs/node.exe';
if (!existsSync(NODE)) {
  console.error(`Windows の Node.js がありません: ${NODE}`);
  process.exit(1);
}
const toLinux = (path) => execFileSync('wslpath', ['-u', path], { encoding: 'utf8' }).trim();
const toWindows = (path) => execFileSync('wslpath', ['-w', path], { encoding: 'utf8' }).trim();

const temp = toLinux(execFileSync(NODE, ['-p', 'os.tmpdir()'], { encoding: 'utf8', cwd: '/mnt/c' }).trim());
const stage = mkdtempSync(join(temp, 'tf-ui-stage-'));
const out = resolve(values.out ?? join(here, '../../.vscode-test/ui-windows'));
let status = 1;
try {
  cpSync(here, join(stage, 'ui'), { recursive: true });
  const playwright = dirname(createRequire(import.meta.url).resolve('playwright-core/package.json'));
  cpSync(playwright, join(stage, 'node_modules', 'playwright-core'), { recursive: true });
  const args = [toWindows(join(stage, 'ui', 'main.mjs')), '--out', toWindows(stage) + '\\out'];
  if (values.vsix !== undefined) {
    const vsix = resolve(values.vsix);
    cpSync(vsix, join(stage, basename(vsix)));
    args.push('--vsix', toWindows(join(stage, basename(vsix))));
  }
  status = spawnSync(NODE, args, { stdio: 'inherit', cwd: stage }).status ?? 1;
  mkdirSync(out, { recursive: true });
  if (existsSync(join(stage, 'out'))) cpSync(join(stage, 'out'), out, { recursive: true });
  console.log(`画面写し: ${out}`);
} finally {
  await removeFolder(stage);
}
process.exit(status);
