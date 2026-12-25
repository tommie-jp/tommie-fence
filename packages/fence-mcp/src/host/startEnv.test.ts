import { describe, expect, it } from 'vitest';
import { restartEnv } from './startEnv.ts';

const FONTS = 'C:\\pkg\\dist\\fonts.conf';
const found = (): boolean => true;

describe('npm から起こすときの環境変数', () => {
  it('Windows では、フォントの設定を足して起こし直す。ほかの変数は残し、渡された物は書き換えない', () => {
    const env = { FENCE_MCP_LANG: 'en' };
    expect(restartEnv('win32', env, FONTS, found)).toEqual({ FENCE_MCP_LANG: 'en', FONTCONFIG_FILE: FONTS });
    expect(env).toEqual({ FENCE_MCP_LANG: 'en' });
  });

  it('自分で決めた FONTCONFIG_FILE があれば、起こし直さない', () => {
    expect(restartEnv('win32', { FONTCONFIG_FILE: 'D:\\mine.conf' }, FONTS, found)).toBeNull();
  });

  it('Windows でない所と、設定ファイルが無い所では、起こし直さない', () => {
    expect(restartEnv('linux', {}, FONTS, found)).toBeNull();
    expect(restartEnv('darwin', {}, FONTS, found)).toBeNull();
    expect(restartEnv('win32', {}, FONTS, () => false)).toBeNull();
  });
});
