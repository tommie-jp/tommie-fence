/**
 * 周波数の範囲 `1M..300M` を両端に割る。**区切りは `..`** (graph の軸・logic のレーンと同じ。52 の docs/223 の A8)。
 * `1M-300M` は古い綴りとして読む — 周波数に負の数は無いので、`-` を読み違えることは無い。
 */
export const splitRange = (text: string): string[] => text.split(text.includes('..') ? '..' : '-');
