import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bakePng, fontsConf, prepareFonts } from './png.ts';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100"><rect width="200" height="100" fill="#246"/></svg>';

describe('PNG に焼く', () => {
  it('倍率どおりの大きさで焼く', async () => {
    const png = await bakePng(SVG, { scale: 2, maxSide: 1568 });
    expect(png.data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.width, png.height]).toEqual([400, 200]);
    expect(png.scale).toBe(2);
  });

  it('長い辺が上限を越えるときは、収まる倍率に下げる', async () => {
    const png = await bakePng(SVG, { scale: 4, maxSide: 300 });
    expect([png.width, png.height]).toEqual([300, 150]);
    // 焼いた倍率を返す (頼まれた 4 ではない)。相手に「下げた」と言うのに使う。
    expect(png.scale).toBeCloseTo(1.5);
  });

  it('トークンの上限を越えるときも、収まる倍率に下げる', async () => {
    const png = await bakePng(SVG, { scale: 4, maxSide: 800, maxTokens: 100 });
    expect(Math.ceil(png.width / 28) * Math.ceil(png.height / 28)).toBeLessThanOrEqual(100);
    expect(png.width).toBeGreaterThan(300);
    expect(png.width).toBeLessThan(800);
  });

  it('SVG でない物は、焼けなかったと言う (例外)', async () => {
    await expect(bakePng('これは SVG ではない', { scale: 1, maxSide: 100 })).rejects.toThrow();
  });
});

describe('fontconfig の設定', () => {
  it('システムの設定を読み、足す置き場と Noto Sans CJK JP への寄せを書く', () => {
    const conf = fontsConf(['/a/fonts', '/b & c/<ttf>'], '/tmp/cache');
    expect(conf).toContain('<include ignore_missing="yes">/etc/fonts/fonts.conf</include>');
    expect(conf).toContain('<dir>/a/fonts</dir>');
    expect(conf).toContain('<dir>/b &amp; c/&lt;ttf&gt;</dir>');
    expect(conf).toContain('<cachedir>/tmp/cache</cachedir>');
    expect(conf).toContain('<family>sans-serif</family><prefer><family>Noto Sans CJK JP</family>');
  });

  it('設定を書いて FONTCONFIG_FILE を向ける。TeX のフォントの置き場が入る', () => {
    const env: NodeJS.ProcessEnv = {};
    prepareFonts(env);
    const path = env['FONTCONFIG_FILE'] ?? '';
    expect(existsSync(path)).toBe(true);
    expect(readFileSync(path, 'utf8')).toMatch(/node-tikzjax[\\/]css[\\/]bakoma[\\/]ttf<\/dir>/);
  });

  it('既に決めてある FONTCONFIG_FILE には触らない', () => {
    const env: NodeJS.ProcessEnv = { FONTCONFIG_FILE: '/somewhere/fonts.conf' };
    prepareFonts(env);
    expect(env['FONTCONFIG_FILE']).toBe('/somewhere/fonts.conf');
  });
});
