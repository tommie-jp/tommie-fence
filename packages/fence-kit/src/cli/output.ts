import { closeSync, constants, lstatSync, openSync, writeFileSync } from 'node:fs';

/**
 * CLI が外へ出す 2 つの出口 — ファイルへの書き出しと、端末への表示 — の守り。**全部のフェンスの CLI で同じもの**を使う。
 *
 * どちらも、渡されたフォルダの中身 (ファイルの名前と、先に置かれていたファイル) は**他人が決めた物かもしれない**前提に立つ。
 * 落としてきたリポジトリや、取り込む前の変更で `render` や `check` を回すのは、ふつうの使い方。
 */

/**
 * 図を書き出す。**書く先がシンボリックリンクなら書かない** — 入力の隣に `doc.svg -> ~/.bashrc` のようなリンクを
 * 置かれると、リンクの先を図で上書きしてしまう。確かめた後に差し替えられる隙も、開くときの `O_NOFOLLOW` で塞ぐ
 * (Windows には無いので、そこでは先の確かめだけ)。
 */
export function writeOutput(path: string, text: string): void {
  if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true) {
    throw new Error(`${printable(path)} はシンボリックリンクなので、書き出しません (リンクの先を書き換えないため。リンクを消すか、--out で別の出力先を書きます)`);
  }
  const noFollow = typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0;
  const handle = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | noFollow, 0o666);
  try {
    writeFileSync(handle, text);
  } finally {
    closeSync(handle);
  }
}

/**
 * 端末を操る字 (ESC・BEL・復帰などの制御文字と、並びを入れ替える bidi の上書き)。改行とタブは残す。
 * フェンスの中の字は各コアが言う前に除いているが、**ファイルの名前はここまで生で届く**。
 */
const TERMINAL_CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;

/** 端末に出してよい字にする (端末を操る字を `?` に替える)。 */
export const printable = (text: string): string => text.replace(TERMINAL_CONTROL, '?');

type Speaker = Pick<Console, 'log' | 'error' | 'warn'>;

/**
 * この先 `console` に出す字を、全部 `printable` に通す。CLI の入口で 1 度呼ぶ。
 *
 * 表示の 1 行ずつに掛けて回ると、掛け忘れた行がそのまま穴になる (ファイルの名前は、見出し・書き出し先・誤りの文のどれにも載る)。
 * 出口の 1 か所で掛ける。
 */
export function guardTerminal(speaker: Speaker = console): void {
  for (const name of ['log', 'error', 'warn'] as const) {
    const speak = speaker[name].bind(speaker);
    speaker[name] = (...parts: unknown[]): void => {
      speak(...parts.map((part) => (typeof part === 'string' ? printable(part) : part)));
    };
  }
}
