import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** `doRelease.sh` がタグを打つ前に回す `wait-ci.sh`。本物の gh は呼ばず、決めた答えを返す偽物を PATH の先頭に置く。 */
const SCRIPT = fileURLToPath(new URL('./wait-ci.sh', import.meta.url));
const SHA = 'a'.repeat(40);
const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true })));

/** `answers` は、gh の n 回目 (1 から) にすることを書いた sh の `case` の中身。 */
function run(answers, args = [SHA]) {
  const dir = mkdtempSync(join(tmpdir(), 'wait-ci-'));
  made.push(dir);
  const log = join(dir, 'log');
  writeFileSync(log, '');
  writeFileSync(join(dir, 'gh'), `#!/bin/sh
echo "$*" >> '${log}'
case "$(grep -c '' '${log}')" in
${answers}
esac
`, { mode: 0o755 });
  const { status, stderr } = spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, CI_PAUSE: '0', CI_TRIES: '4' },
  });
  return { status, stderr, calls: readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) };
}

test('CI が通っていれば、すぐに進む', () => {
  const { status, calls } = run("*) echo '7 completed success' ;;");
  assert.equal(status, 0);
  assert.equal(calls.length, 1);
  assert.match(calls[0], new RegExp(`--workflow ci\\.yml .*--commit ${SHA}`));
});

test('始まる前と走っている間は待つ', () => {
  const { status, calls } = run("1) ;;\n2) echo '7 in_progress ' ;;\n*) echo '7 completed success' ;;");
  assert.equal(status, 0);
  assert.equal(calls.length, 3);
});

for (const conclusion of ['failure', 'cancelled', 'timed_out']) {
  test(`CI が ${conclusion} なら、直し方を言って止まる`, () => {
    const { status, stderr } = run(`*) echo '7 completed ${conclusion}' ;;`);
    assert.equal(status, 1);
    assert.match(stderr, new RegExp(conclusion));
    assert.match(stderr, /gh run view 7/);
  });
}

test('gh が 1 度失敗しても、次の回で読む', () => {
  assert.equal(run("1) exit 1 ;;\n*) echo '7 completed success' ;;").status, 0);
});

test('いつまでも終わらなければ、通ったことにせずに止まる', () => {
  const { status, stderr, calls } = run('*) ;;');
  assert.equal(status, 1);
  assert.equal(calls.length, 4);
  assert.match(stderr, /終わりません/);
});

test('コミットが無ければ、使い方を言う', () => {
  assert.equal(run('*) ;;', []).status, 2);
});
