import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse, resolve, sep } from 'node:path';
import { describe, expect, test } from 'vitest';
import { ConfigError, flag, rootOf, serverLangOf, simOf, viewWanted } from './env.ts';
import { VIEW_FILE, viewNear } from './view.ts';

describe('2 つの入口が共通で読む設定', () => {
  test('AI が読む言葉は、書かなければ日本語。ja か en だけを受ける', () => {
    expect(serverLangOf({})).toBe('ja');
    expect(serverLangOf({ FENCE_MCP_LANG: '  ' })).toBe('ja');
    expect(serverLangOf({ FENCE_MCP_LANG: ' EN ' })).toBe('en');
    expect(serverLangOf({ FENCE_MCP_LANG: 'ja' })).toBe('ja');
    expect(() => serverLangOf({ FENCE_MCP_LANG: 'english' })).toThrow(ConfigError);
    expect(() => serverLangOf({ FENCE_MCP_LANG: 'english' })).toThrow('FENCE_MCP_LANG: ja か en を書きます (書かれていたのは「english」)');
  });

  test('会話の中に図を出す画面は、書かなければ出す。0 で止める', () => {
    expect(viewWanted({})).toBe(true);
    expect(viewWanted({ FENCE_MCP_VIEW: '0' })).toBe(false);
    expect(viewWanted({ FENCE_MCP_VIEW: 'off' })).toBe(false);
    expect(viewWanted({ FENCE_MCP_VIEW: 'yes' })).toBe(true);
    expect(() => viewWanted({ FENCE_MCP_VIEW: '2' })).toThrow('FENCE_MCP_VIEW: 1 か 0 を書きます (書かれていたのは「2」)');
  });

  test('回路図を回すエンジンは、書かなければ auto。off で道具ごと出さない', () => {
    expect(simOf({})).toBe('auto');
    expect(simOf({ FENCE_MCP_SIM: ' WASM ' })).toBe('wasm');
    expect(simOf({ FENCE_MCP_SIM: 'process' })).toBe('process');
    expect(simOf({ FENCE_MCP_SIM: 'off' })).toBeNull();
    expect(() => simOf({ FENCE_MCP_SIM: 'spice' })).toThrow(ConfigError);
  });

  test('flag: 書かなければ既定の値', () => {
    expect(flag('X', '')).toBe(false);
    expect(flag('X', '', true)).toBe(true);
    expect(flag('X', 'TRUE')).toBe(true);
    expect(flag('X', 'No', true)).toBe(false);
  });
});

describe('path で読める範囲の既定', () => {
  // Windows では `/work/project` が `D:\work\project` になる。比べる相手も同じ読み方 (resolve) を通す。
  const project = resolve('/work/project');
  const home = resolve('/home/me');
  const root = parse(project).root;

  test('書いていなければ起こしたフォルダ、書いてあればそのフォルダ', () => {
    expect(rootOf({}, project, home)).toBe(project);
    expect(rootOf({ FENCE_MCP_ROOT: '  ' }, project, home)).toBe(project);
    expect(rootOf({ FENCE_MCP_ROOT: ' /home/me ' }, project, home)).toBe('/home/me');
    expect(rootOf({}, process.cwd(), join(home, 'nowhere'))).toBe(process.cwd());
  });

  test('起こしたフォルダが根かホームなら、範囲を決めない (書いてあれば、根やホームでも通す)', () => {
    expect(rootOf({}, root, home)).toBeNull();
    expect(rootOf({}, `${home}${sep}`, home)).toBeNull();
    expect(rootOf({}, join(home, 'notes'), home)).toBe(join(home, 'notes'));
    expect(rootOf({ FENCE_MCP_ROOT: '/' }, root, home)).toBe('/');
    expect(rootOf({ FENCE_MCP_ROOT: '/home/me' }, root, home)).toBe('/home/me');
  });
});

describe('束ねた画面を読む', () => {
  test('入口の隣に HTML があれば読み、無ければ画面なしで動く', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fence-mcp-view-'));
    try {
      expect(viewNear(dir)).toBeUndefined();
      writeFileSync(join(dir, VIEW_FILE), '<!doctype html>図');
      expect(viewNear(dir)).toBe('<!doctype html>図');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
