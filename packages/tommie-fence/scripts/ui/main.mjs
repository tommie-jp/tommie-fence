import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { NOTE, dragsPart, installs, letters, opensFromPreview, previews, reportsTypo, snippet } from './checks.mjs';
import { fetchRelease } from './release.mjs';
import { removeFolder } from './removeFolder.mjs';
import { openCode } from './session.mjs';

/**
 * **配る `.vsix` を本物の VS Code に画面から入れ、図が出るまでを確かめる。** `test:e2e` は拡張を
 * 開発用に読み込ませて API で見る。こちらは利用者と同じくキーとマウスで操作する。
 *
 *   npm run test:ui -w tommie-fence                      … 公開中の最新の Release
 *   npm run test:ui -w tommie-fence -- --vsix <道>       … 手元で束ねた物
 *   npm run test:ui:windows -w tommie-fence              … WSL から、Windows 側の VS Code で
 *
 * `--code <道>` で VS Code を選ぶ。無ければ、Windows は入れてある物、ほかは `.vscode-test/` に落とした物。
 * 画面写しは `--out` (既定は `.vscode-test/ui/`)。画面の無い所では `xvfb-run -a` を前に付ける。
 */
const here = dirname(fileURLToPath(import.meta.url));

const { values } = parseArgs({ options: {
  vsix: { type: 'string' }, code: { type: 'string' }, out: { type: 'string' },
} });

async function findCode() {
  if (values.code !== undefined) return resolve(values.code);
  if (process.platform === 'win32') {
    const installed = join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code', 'Code.exe');
    if (existsSync(installed)) return installed;
  }
  const { downloadAndUnzipVSCode } = await import('@vscode/test-electron');
  return downloadAndUnzipVSCode('stable');
}

const FOLDERS = [
  { name: 'plain', checks: [
    ['.vsix を画面から入れる', installs],
    ['Ctrl+Shift+V で図が出る', previews],
    ['図の字が豆腐にならず、重ならない', letters],
    ['プレビューのタブのボタンから図のエディタが開く', opensFromPreview],
    ['bread のひな形から図になる', snippet],
    ['書き間違いが行番号つきで出る', reportsTypo],
  ] },
  { name: '日本語 と 空白', checks: [
    ['Ctrl+Shift+V で図が出る', previews],
    ['図のエディタで部品を動かすと番地が変わる', dragsPart],
  ] },
];

async function runFolder({ name, checks }, { code, home, vsix, out }) {
  const folder = join(home, 'ws', name);
  const file = join(folder, 'test.md');
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, NOTE);
  const window = { ...await openCode({ code, home, folder }), vsix, file };
  const failures = [];
  let broken = false;
  try {
    for (const [index, [title, check]] of checks.entries()) {
      const label = `${name}: ${title}`;
      const started = Date.now();
      try {
        await check(window);
        console.log(`  ok   ${label} (${Date.now() - started} ms)`);
      } catch (error) {
        console.log(`  FAIL ${label}: ${error.message}`);
        failures.push(label);
        broken = check === installs;
      }
      await window.page.screenshot({ path: join(out, `${name}-${index + 1}.png`), scale: 'css' })
        .catch((error) => console.log(`       画面写しを撮れません: ${error.message.split('\n')[0]}`));
      // 拡張が無ければ、残りは全部落ちるだけ。
      if (broken) throw new Error('拡張を入れられないので、残りは回しません');
    }
  } finally {
    await window.close();
  }
  return failures;
}

const out = resolve(values.out ?? join(here, '../../.vscode-test/ui'));
mkdirSync(out, { recursive: true });
const home = mkdtempSync(join(tmpdir(), 'tf-ui-'));
let failures = ['始められませんでした'];
try {
  const vsix = values.vsix === undefined ? await fetchRelease(home) : resolve(values.vsix);
  if (!existsSync(vsix)) throw new Error(`.vsix がありません: ${vsix}`);
  const code = await findCode();
  console.log(`拡張: ${vsix}\nVS Code: ${code}`);
  failures = [];
  // 1 つずつ。2 つ目は、1 つ目で入れた拡張をそのまま使う。
  for (const folder of FOLDERS) failures.push(...await runFolder(folder, { code, home, vsix, out }));
} catch (error) {
  console.error(error.message);
  failures.push(error.message);
} finally {
  await removeFolder(home);
}
const total = FOLDERS.reduce((sum, one) => sum + one.checks.length, 0);
console.log(failures.length === 0 ? `${total} / ${total} passed` : `失敗: ${failures.length}`);
if (values.out === undefined) console.log(`画面写し: ${out}`);
process.exit(failures.length === 0 ? 0 : 1);
