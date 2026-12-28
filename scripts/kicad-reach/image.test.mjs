// kicad:image の純関数の試験。Docker は使わない。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIMIT_MB, RUN_FLAGS, argsOf, mbOf, memoryVerdict } from './image-lib.mjs';

test('--image だけを取り、残りは kicad:reach へ渡す', () => {
  assert.deepEqual(argsOf(['--names=classics', '--image=a:b', '--jobs=2']), { image: 'a:b', rest: ['--names=classics', '--jobs=2'] });
  assert.deepEqual(argsOf([]), { image: null, rest: [] });
  for (const wrong of ['--image=', '--image']) assert.throws(() => argsOf([wrong]), /--image=/);
  for (const taken of ['--host=local', '--url=http://x', '--per-minute=3']) assert.throws(() => argsOf([taken]), /書けません/);
});

test('docker stats の並び (画面を消す印つき) から、使っている量だけを読む', () => {
  assert.deepEqual(mbOf('\u001b[2J\u001b[H512MiB / 768MiB\n\u001b[H1.5GiB / 2GiB\n0B / 0B\n--'), [512, 1536, 0]);
});

test('上限の 85% を越えるか、止まっていたら不合格。測れなくても不合格', () => {
  const live = { isKilled: false, isRunning: true };
  assert.equal(memoryVerdict({ peak: 400, ...live }).ok, true);
  assert.equal(memoryVerdict({ peak: LIMIT_MB * 0.9, ...live }).ok, false);
  assert.equal(memoryVerdict({ peak: 0, ...live }).ok, false);
  assert.match(memoryVerdict({ peak: 400, isKilled: true, isRunning: false }).line, /メモリ不足/);
  assert.equal(memoryVerdict({ peak: 400, isKilled: false, isRunning: false }).ok, false);
});

test('コンテナは、読むだけ・メモリの上限つきで起こす', () => {
  for (const flag of ['--read-only', `${LIMIT_MB}m`, 'ALL']) assert.ok(RUN_FLAGS.includes(flag), flag);
});
