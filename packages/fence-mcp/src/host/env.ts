import { homedir } from 'node:os';
import { isAbsolute, parse, resolve } from 'node:path';
import { ENGINE_CHOICES, isEngineChoice } from 'fence-sim/node';
import type { EngineChoice } from 'fence-sim/node';
import { isServerLang } from '../words/index.ts';
import type { ServerLang } from '../words/index.ts';

/**
 * 2 つの入口 (stdio と HTTP) が共通で読む環境変数。
 *
 * | 名前 | 意味 | 既定 |
 * | --- | --- | --- |
 * | `FENCE_MCP_LANG` | AI が読む言葉 (道具の説明)。`ja` か `en` | `ja` |
 * | `FENCE_MCP_VIEW` | 会話の中に図を出す画面を出すか。`1` か `0` | `1` |
 * | `FENCE_MCP_SIM` | 回路図を回す ngspice。`auto` (機械にあればそれ、無ければ束の中の WebAssembly 版)・`process`・`wasm`・`off` (道具を出さない) | `auto` |
 *
 * 手元版 (stdio) だけが読む `FENCE_MCP_ROOT` は、`path` で読める範囲 (そのフォルダの下だけ)。
 * 無ければ、起こしたフォルダ (作業ディレクトリ) の下だけ — AI が読み込んだ文書に唆されて、機械のどこかの設定ファイルを読まされないため。
 * 起こしたフォルダが根かホームのときは、範囲が決まらないので `path` を読まない。
 *
 * 公開版 (HTTP) だけが読む `FENCE_MCP_KICAD` は、KiCad の公式の記号を置いたフォルダ (`dist/kicad-library.cjs` が作る)。
 * 無ければ、公開版は内蔵の記号だけを描く。
 */

export class ConfigError extends Error {}

export function flag(name: string, raw: string, fallback = false): boolean {
  const value = raw.trim().toLowerCase();
  if (value === '') return fallback;
  if (['1', 'true', 'yes', 'on'].includes(value)) return true;
  if (['0', 'false', 'no', 'off'].includes(value)) return false;
  throw new ConfigError(`${name}: 1 か 0 を書きます (書かれていたのは「${raw}」)`);
}

type Env = Readonly<Record<string, string | undefined>>;

export function serverLangOf(env: Env): ServerLang {
  const raw = (env['FENCE_MCP_LANG'] ?? '').trim().toLowerCase();
  if (raw === '') return 'ja';
  if (!isServerLang(raw)) throw new ConfigError(`FENCE_MCP_LANG: ja か en を書きます (書かれていたのは「${raw}」)`);
  return raw;
}

export const viewWanted = (env: Env): boolean => flag('FENCE_MCP_VIEW', env['FENCE_MCP_VIEW'] ?? '', true);

/** 回路図を回すエンジン。`off` なら null (`fence_simulate` を並べない)。 */
export function simOf(env: Env): EngineChoice | null {
  const raw = (env['FENCE_MCP_SIM'] ?? '').trim().toLowerCase();
  if (raw === '') return 'auto';
  if (raw === 'off') return null;
  if (!isEngineChoice(raw)) throw new ConfigError(`FENCE_MCP_SIM: ${ENGINE_CHOICES.join(' / ')} / off のどれかを書きます (書かれていたのは「${raw}」)`);
  return raw;
}

/**
 * `path` で読める範囲のフォルダ。書いていなければ、起こしたフォルダ (広げるときは `FENCE_MCP_ROOT` に上のフォルダを書く)。
 *
 * **起こしたフォルダがファイルシステムの根かホームのときは null** (範囲が決まらない)。設定ファイルに手で登録したサーバーは、
 * アプリが `/` やホームで起こすことがあり、それを範囲にすると「どこでも読む」のと変わらない。そのときは読まずに、
 * `FENCE_MCP_ROOT` を書くように言う (自分で `FENCE_MCP_ROOT=/` と書いた人は、そのまま通す)。
 */
export function rootOf(env: Env, cwd: string = process.cwd(), home: string = homedir()): string | null {
  const written = (env['FENCE_MCP_ROOT'] ?? '').trim();
  if (written !== '') return written;
  const here = resolve(cwd);
  return here === parse(here).root || here === resolve(home) ? null : here;
}

/**
 * 公開版が KiCad の公式の記号を引くフォルダ。書いていなければ null (内蔵の記号だけを描く)。
 *
 * **書いたときだけ引く。** 機械にたまたまある索引 (`part-card kicad-index` で作った、公式でないライブラリかもしれない) を、
 * 公開版が黙って外へ見せないため。受け口と道具のスレッドの両方が、同じ値を読む。
 */
export function kicadDirOf(env: Env): string | null {
  const raw = (env['FENCE_MCP_KICAD'] ?? '').trim();
  if (raw === '') return null;
  if (!isAbsolute(raw)) throw new ConfigError(`FENCE_MCP_KICAD: フォルダを絶対パスで書きます (書かれていたのは「${raw}」)`);
  return raw;
}
