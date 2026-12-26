#!/usr/bin/env bash
#
# CI で Ubuntu のパッケージを入れる。取得が途中で止まったら打ち切り、続きからやり直す。
#
# なぜ要るか: apt の取得元の応答が途絶えると、`apt-get install` が何分も黙って待ち、
# ジョブの上限まで止まったままになる (61 MB の fonts-noto-cjk で何度も起きた)。
# 打ち切るのは取得だけ。取りかけのファイルは残り、次の回は続きから取る。
#
#   scripts/apt-install.sh fonts-noto-cjk ngspice
#
#   APT_TIMEOUT    1 回の取得にかけてよい秒数 (既定 120)
#   APT_ARCHIVES   取った .deb の置き場 (絶対パス)。CI がキャッシュで戻す所 (.github/actions/noto-cjk)。
#                  合う版があれば apt は取りに行かず、無ければ取ってここに残す
#
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "使い方: scripts/apt-install.sh パッケージ..." >&2
  exit 2
fi

retry="$(dirname "$0")/retry.sh"
seconds="${APT_TIMEOUT:-120}"
# 応答が 20 秒無ければ、apt が自分でつなぎ直す。ロックは、ほかの apt が終わるまで待つ。
options=(-q -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 -o DPkg::Lock::Timeout=60)
if [ -n "${APT_ARCHIVES:-}" ]; then
  # root になる前に作る。キャッシュを戻す側 (root でない) も書ける所にしておく。
  mkdir -p "$APT_ARCHIVES"
  options+=(-o "Dir::Cache::archives=$APT_ARCHIVES" -o APT::Keep-Downloaded-Packages=true)
fi

# コンテナの中は初めから root で、sudo が入っていない。
sudo=(sudo)
if [ "$(id -u)" -eq 0 ]; then sudo=(); fi

"${sudo[@]}" "$retry" "$seconds" apt-get "${options[@]}" update
"${sudo[@]}" "$retry" "$seconds" apt-get "${options[@]}" install -y --no-install-recommends --download-only "$@"

# ここからは手元のファイルを入れるだけ。途中で切ると dpkg が壊れるので、時間では打ち切らない。
"${sudo[@]}" apt-get "${options[@]}" install -y --no-install-recommends "$@"
