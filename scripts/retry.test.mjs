import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** CI の取得をやり直す `retry.sh`。`body` は n 回目 (`$n`、1 から) にすることを書いた sh。 */
const SCRIPT = fileURLToPath(new URL('./retry.sh', import.meta.url));
const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true })));

function run(body) {
  const dir = mkdtempSync(join(tmpdir(), 'retry-'));
  made.push(dir);
  const log = join(dir, 'log');
  writeFileSync(log, '');
  const command = `echo "$1" >> '${log}'; n=$(grep -c '' '${log}'); ${body}`;
  const { status, stderr } = spawnSync('bash', [SCRIPT, '1', 'sh', '-c', command, 'sh', 'a b'], {
    encoding: 'utf8',
    env: { ...process.env, RETRY_PAUSE: '0' },
  });
  return { status, stderr, calls: readFileSync(log, 'utf8').trim().split('\n') };
}

test('成功したら 1 回で終わる。引数の空白はそのまま渡す', () => {
  const { status, calls } = run('exit 0');
  assert.equal(status, 0);
  assert.deepEqual(calls, ['a b']);
});

test('止まったら打ち切ってやり直す。子のプロセスも残さない', () => {
  const started = Date.now();
  const { status, stderr, calls } = run('[ "$n" -gt 1 ] || { sleep 30; echo 残った; }');
  assert.equal(status, 0);
  assert.equal(calls.length, 2);
  assert.match(stderr, /1 \/ 3 回目/);
  assert.ok(Date.now() - started < 15_000);
});

test('3 回とも失敗したら、失敗で終わる', () => {
  const { status, calls } = run('exit 7');
  assert.equal(status, 1);
  assert.equal(calls.length, 3);
});

test('秒数とコマンドが無ければ断る', () => {
  assert.equal(spawnSync('bash', [SCRIPT, '10']).status, 2);
});
