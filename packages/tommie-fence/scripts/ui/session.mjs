import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/**
 * VS Code を 1 つ立てて、画面を外から操作する道具。**普段の設定と拡張には触れない** —
 * 設定と拡張の置き場を `home` の下に分ける。開いている VS Code があっても別に立つ。
 */

/** ファイルを選ぶ画面を VS Code の入力欄にする (OS の画面はブラウザの道具から押せない)。 */
const SETTINGS = {
  'files.simpleDialog.enable': true,
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none',
  'extensions.autoUpdate': false,
  'workbench.startupEditor': 'none',
  'chat.disableAIFeatures': true,
};

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** `check` が真の値を返すまで待ち、その値を返す。画面の途中の状態で投げたら、まだとみなす。 */
export async function until(check, message, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = ` (${error.message.split('\n')[0]})`;
    }
    await pause(100);
  }
  throw new Error(`待っても満たされません: ${message}${last}`);
}

const freePort = () => new Promise((resolve, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

/** 自分で立てた VS Code だけを、子ごと止める。 */
function stop(child) {
  if (child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

export async function openCode({ code, home, folder }) {
  const user = join(home, 'user');
  mkdirSync(join(user, 'User'), { recursive: true });
  writeFileSync(join(user, 'User', 'settings.json'), JSON.stringify(SETTINGS));

  // VS Code の端末から回すと、親の印 (`ELECTRON_RUN_AS_NODE` など) を受け継いでいる (e2e.mjs と同じ)。
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => key !== 'ELECTRON_RUN_AS_NODE' && !key.startsWith('VSCODE_')));
  const port = await freePort();
  const child = spawn(code, [
    `--user-data-dir=${user}`, `--extensions-dir=${join(home, 'ext')}`, `--remote-debugging-port=${port}`,
    '--new-window', '--skip-welcome', '--skip-release-notes', folder,
  ], { env, stdio: 'ignore', detached: process.platform !== 'win32' });
  let failed = null;
  child.once('error', (error) => { failed = error; });

  try {
    const browser = await until(() => {
      if (failed !== null) return { failed };
      return chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    }, 'VS Code が立つ', 30_000);
    if (browser.failed) throw browser.failed;
    const page = await until(() => browser.contexts().flatMap((one) => one.pages())
      .find((one) => one.url().includes('workbench')), 'VS Code の窓が出る', 20_000);
    page.setDefaultTimeout(10_000);
    await page.locator('.part.statusbar').waitFor({ timeout: 20_000 });
    return { page, ...actions(page), close: async () => { stop(child); await browser.close().catch(() => undefined); } };
  } catch (error) {
    stop(child);
    throw error;
  }
}

function actions(page) {
  const input = page.locator('.quick-input-widget input[type=text]').first();
  const text = page.locator('.editor-instance .monaco-editor .view-lines').first();

  /** 入力欄へ書き、`label` を含む候補を選ぶ (大文字小文字は見ない。よく似た別の命令が先頭に来ることがある)。 */
  const choose = async (keys, value, label) => {
    await page.keyboard.press(keys);
    await input.waitFor();
    await input.fill(value);
    await page.locator('.quick-input-list .monaco-list-row', { hasText: label }).first().click();
    await input.waitFor({ state: 'hidden' });
  };
  const command = (name) => choose('Control+Shift+P', `>${name}`, name);

  /** `selector` のある webview のうち、見えているもの。 */
  const webview = (selector, message) => until(async () => {
    for (const frame of page.frames()) {
      const found = frame.locator(selector).first();
      if (await found.isVisible().catch(() => false)) return frame;
    }
    return null;
  }, message, 15_000);

  return {
    input, text, command, webview,
    /** `file` をテキストで開き直す。 */
    openText: async (file) => {
      await command('View: Close All Editors');
      await choose('Control+P', file, file);
      await page.locator('.tab.active', { hasText: file }).first().waitFor();
      // 前にプレビューで開いた文書は、次もプレビューで開く。
      if (await text.waitFor({ timeout: 1500 }).then(() => true, () => false)) return;
      await command('View: Reopen Editor With Text Editor');
      await text.waitFor();
    },
  };
}
