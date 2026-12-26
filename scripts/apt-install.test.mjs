import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** CI の `apt-install.sh`。本物の apt-get は呼ばず、呼ばれ方を書き留める偽物を PATH の先頭に置く。 */
const SCRIPT = fileURLToPath(new URL('./apt-install.sh', import.meta.url));
const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true })));

/** `download` は、取得の n 回目 (1 から) にすることを書いた sh の `case` の中身。 */
function run(packages, download, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'apt-install-'));
  made.push(dir);
  const log = join(dir, 'log');
  writeFileSync(log, '');
  writeFileSync(join(dir, 'sudo'), '#!/bin/sh\nexec "$@"\n', { mode: 0o755 });
  writeFileSync(join(dir, 'apt-get'), `#!/bin/sh
echo "$*" >> '${log}'
case "$*" in *--download-only*) ;; *) exit 0 ;; esac
case "$(grep -c -e --download-only '${log}')" in
${download}
esac
`, { mode: 0o755 });
  const { status, stderr } = spawnSync('bash', [SCRIPT, ...packages], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, APT_TIMEOUT: '1', RETRY_PAUSE: '0', APT_ARCHIVES: '', ...env },
  });
  const calls = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean);
  return { status, stderr, downloads: calls.filter((call) => call.includes('--download-only')), last: calls.at(-1) };
}

test('1 回で取れたら、そのまま入れる', () => {
  const { status, downloads, last } = run(['fonts-noto-cjk', 'ngspice'], '*) exit 0 ;;');
  assert.equal(status, 0);
  assert.equal(downloads.length, 1);
  assert.match(last, /install .*fonts-noto-cjk ngspice$/);
  assert.doesNotMatch(last, /--download-only/);
});

test('途中で応答が途絶えたら、打ち切ってやり直す', () => {
  const { status, stderr, downloads } = run(['fonts-noto-cjk'], '1) exec sleep 30 ;;\n*) exit 0 ;;');
  assert.equal(status, 0);
  assert.equal(downloads.length, 2);
  assert.match(stderr, /1 \/ 3 回目/);
});

test('3 回とも取れなければ、入れずに落とす', () => {
  const { status, downloads, last } = run(['fonts-noto-cjk'], '*) exit 100 ;;');
  assert.equal(status, 1);
  assert.equal(downloads.length, 3);
  assert.match(last, /--download-only/);
});

test('APT_ARCHIVES があれば、取得も導入もそのフォルダを使う', () => {
  const root = mkdtempSync(join(tmpdir(), 'apt-archives-'));
  made.push(root);
  const archives = join(root, 'new', 'apt');
  const { status, downloads, last } = run(['fonts-noto-cjk'], '*) exit 0 ;;', { APT_ARCHIVES: archives });
  assert.equal(status, 0);
  assert.ok(existsSync(archives));
  for (const call of [downloads[0], last]) assert.ok(call.includes(`Dir::Cache::archives=${archives}`), call);
});

test('APT_ARCHIVES が無ければ、apt の置き場は変えない', () => {
  assert.doesNotMatch(run(['fonts-noto-cjk'], '*) exit 0 ;;').last, /Dir::Cache/);
});

test('パッケージの名前が無ければ、何も呼ばずに断る', () => {
  const { status, last } = run([], '*) exit 0 ;;');
  assert.equal(status, 2);
  assert.equal(last, undefined);
});
