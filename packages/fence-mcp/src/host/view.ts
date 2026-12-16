import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 束ねたときに書く、画面の HTML の名前。 */
export const VIEW_FILE = 'figure-view.html';

/**
 * 入口が置いてある場所 (`here`) から、会話の中に図を出す画面を読む。束ねたときに書いた HTML が隣にあればそれ。
 * 無ければ (ソースのまま動かしているとき) 画面は出さない — 道具はそのまま使える。
 */
export function viewNear(here: string): string | undefined {
  const packed = join(here, VIEW_FILE);
  return existsSync(packed) ? readFileSync(packed, 'utf8') : undefined;
}
