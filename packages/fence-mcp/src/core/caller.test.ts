import { describe, expect, it } from 'vitest';
import { callerOf } from './caller.ts';

describe('呼び出した AI のアプリの名前', () => {
  it('知っている名乗りは、人が読む名前に直す', () => {
    expect(callerOf('claude-code', undefined)).toBe('Claude Code');
    expect(callerOf('claude-ai', undefined)).toBe('Claude');
    expect(callerOf('codex-mcp-client', undefined)).toBe('Codex');
    expect(callerOf(undefined, 'copilot-cli/1.0.129')).toBe('GitHub Copilot CLI');
    expect(callerOf(undefined, 'Claude-User')).toBe('Claude');
  });

  it('MCP の名乗りが先。無ければ User-Agent の頭の製品名を使い、版とかっこの中は捨てる', () => {
    expect(callerOf('codex-mcp-client', 'claude-code/2.1.355 (cli)')).toBe('Codex');
    expect(callerOf(undefined, 'claude-code/2.1.355 (cli)')).toBe('Claude Code');
    expect(callerOf('', 'Some-Bot/1.0 (Windows NT 10.0)')).toBe('Some-Bot');
  });

  it('知らない名乗りは、そのまま出す', () => {
    expect(callerOf('Visual Studio Code', undefined)).toBe('Visual Studio Code');
  });

  it('通信の部品やブラウザーの名前は AI の名前ではないので、出さない', () => {
    for (const agent of ['node', 'undici', 'python-httpx/0.28', 'Mozilla/5.0 (X11)', 'curl/8.0']) {
      expect(callerOf(undefined, agent), agent).toBeNull();
    }
    expect(callerOf(undefined, undefined)).toBeNull();
  });

  it('決めた字と長さに合わない名乗りは捨てる (図に刻む字を、相手に自由に書かせない)', () => {
    for (const name of ['<script>', 'a&b', 'x'.repeat(33), '改行\n']) expect(callerOf(name, undefined), name).toBeNull();
  });

  it('物の持つ名前 (constructor など) を、知っている名乗りと取り違えない', () => {
    expect(callerOf('constructor', undefined)).toBe('constructor');
  });
});
