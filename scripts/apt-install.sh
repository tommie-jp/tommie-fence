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
#   APT_ATTEMPTS   取得を試す回数 (既定 3)
#   APT_PAUSE      やり直す前に待つ秒数 (既定 5)
#
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "使い方: scripts/apt-install.sh パッケージ..." >&2
  exit 2
fi

seconds="${APT_TIMEOUT:-120}"
attempts="${APT_ATTEMPTS:-3}"
# 応答が 20 秒無ければ、apt が自分でつなぎ直す。ロックは、ほかの apt が終わるまで待つ。
options=(-q -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 -o DPkg::Lock::Timeout=60)

# timeout は sudo の内側に置く (外側だと、root で動く apt-get を止められない)。
fetch() {
  sudo timeout -k 10 "$seconds" apt-get "${options[@]}" update &&
    sudo timeout -k 10 "$seconds" apt-get "${options[@]}" install -y --no-install-recommends --download-only "$@"
}

for ((attempt = 1; ; attempt += 1)); do
  if fetch "$@"; then break; fi
  echo "apt-install: 取得できなかった ($attempt / $attempts 回目)" >&2
  if ((attempt >= attempts)); then exit 1; fi
  sleep "${APT_PAUSE:-5}"
done

# ここからは手元のファイルを入れるだけ。途中で切ると dpkg が壊れるので、時間では打ち切らない。
sudo apt-get "${options[@]}" install -y --no-install-recommends "$@"
