import { describe, expect, test } from 'vitest';
import { ConfigError, DEFAULT_PORT, DEFAULT_RATE_PER_MINUTE, configOf } from './config.ts';

describe('configOf (公開版の設定)', () => {
  test('何も書かなければ、同じ機械の中からだけ届く', () => {
    expect(configOf({})).toEqual({
      host: '127.0.0.1', port: DEFAULT_PORT, allowedHosts: [], trustProxy: false, clientHeader: null, ratePerMinute: DEFAULT_RATE_PER_MINUTE, lang: 'ja', view: true, sim: 'auto', kicad: null,
    });
  });

  test('環境変数から読む', () => {
    expect(configOf({
      FENCE_MCP_HOST: '0.0.0.0',
      FENCE_MCP_PORT: '9000',
      FENCE_MCP_ALLOWED_HOSTS: 'MCP.example.com, fence.example.com ,',
      FENCE_MCP_TRUST_PROXY: '1',
      FENCE_MCP_CLIENT_HEADER: ' X-Fence-Client ',
      FENCE_MCP_RATE_PER_MINUTE: '30',
      FENCE_MCP_LANG: 'en',
      FENCE_MCP_VIEW: '0',
      FENCE_MCP_SIM: 'off',
      FENCE_MCP_KICAD: ' /srv/kicad ',
    })).toEqual({
      host: '0.0.0.0', port: 9000, allowedHosts: ['mcp.example.com', 'fence.example.com'], trustProxy: true, clientHeader: 'x-fence-client', ratePerMinute: 30, lang: 'en', view: false, sim: null, kicad: '/srv/kicad',
    });
  });

  test('PORT も読むが、FENCE_MCP_PORT が先', () => {
    expect(configOf({ PORT: '3000' }).port).toBe(3000);
    expect(configOf({ PORT: '3000', FENCE_MCP_PORT: '4000' }).port).toBe(4000);
    // 0 は「空いているポートを選ばせる」。
    expect(configOf({ FENCE_MCP_PORT: '0' }).port).toBe(0);
  });

  test.each([
    [{ FENCE_MCP_PORT: 'abc' }, 'FENCE_MCP_PORT'],
    [{ FENCE_MCP_PORT: '70000' }, 'FENCE_MCP_PORT'],
    [{ FENCE_MCP_PORT: '80.5' }, 'FENCE_MCP_PORT'],
    [{ FENCE_MCP_RATE_PER_MINUTE: '0' }, 'FENCE_MCP_RATE_PER_MINUTE'],
    [{ FENCE_MCP_TRUST_PROXY: 'maybe' }, 'FENCE_MCP_TRUST_PROXY'],
    [{ FENCE_MCP_CLIENT_HEADER: 'x fence' }, 'FENCE_MCP_CLIENT_HEADER'],
    [{ FENCE_MCP_LANG: 'fr' }, 'FENCE_MCP_LANG'],
    [{ FENCE_MCP_VIEW: 'maybe' }, 'FENCE_MCP_VIEW'],
    [{ FENCE_MCP_SIM: 'spice' }, 'FENCE_MCP_SIM'],
    // 起こしたフォルダで意味が変わる書き方は受けない。
    [{ FENCE_MCP_KICAD: 'kicad' }, 'FENCE_MCP_KICAD'],
  ])('読めない値は、どの変数かを言って断る: %o', (env, name) => {
    expect(() => configOf(env)).toThrow(ConfigError);
    expect(() => configOf(env)).toThrow(name);
  });
});
