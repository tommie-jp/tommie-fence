// scripts/png-fonts.mjs が PNG を焼く前に fontconfig を fonts.conf に向けるか。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { FONTS_CONF, WANT_FAMILY, matchSansSerif } from './png-fonts.mjs';

const MODULE = new URL('./png-fonts.mjs', import.meta.url).href;

/** 別の node でモジュールを読み、そのあとの FONTCONFIG_FILE を返す。 */
function fontconfigAfterImport(env) {
  const code = `await import(${JSON.stringify(MODULE)}); process.stdout.write(process.env.FONTCONFIG_FILE ?? '')`;
  return execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

const envWithout = (name) => Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== name));

test('FONTCONFIG_FILE が無ければ、リポジトリの fonts.conf を指す', () => {
  assert.equal(fontconfigAfterImport(envWithout('FONTCONFIG_FILE')), FONTS_CONF);
});

test('FONTCONFIG_FILE が既にあれば、そのまま使う', () => {
  assert.equal(fontconfigAfterImport({ ...process.env, FONTCONFIG_FILE: '/tmp/mine.conf' }), '/tmp/mine.conf');
});

test('fonts.conf は sans-serif の 3 つの名前を同じフォントに寄せる', () => {
  const conf = readFileSync(FONTS_CONF, 'utf8');
  for (const family of ['sans-serif', 'system-ui', 'ui-sans-serif']) {
    assert.match(conf, new RegExp(`<family>${family}</family>\\s*<prefer><family>${WANT_FAMILY}</family>`));
  }
});

test('Noto Sans CJK JP が入っていれば、sans-serif はそれに当たる', (t) => {
  const installed = matchSansSerif({ ...process.env, FONTCONFIG_FILE: FONTS_CONF });
  if (installed === null) return t.skip('fc-match が無い');
  const hasNoto = execFileSync('fc-list', [':', 'family'], { encoding: 'utf8' }).includes(WANT_FAMILY);
  // CI はフォントを入れてから回すので、無ければ飛ばさず落とす (入れ忘れを黙って通さない)。
  if (!hasNoto && process.env.REQUIRE_NOTO === '1') assert.fail(`${WANT_FAMILY} が入っていない (CI では入れる)`);
  if (!hasNoto) return t.skip(`${WANT_FAMILY} が入っていない`);
  assert.match(installed, new RegExp(WANT_FAMILY));
});
