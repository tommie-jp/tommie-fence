#!/usr/bin/env bash
#
# CI の取得が途中で止まったら打ち切り、3 回まで試す。
#
#   scripts/retry.sh 180 npx playwright install chromium   (1 回に 180 秒まで)
#
# 何度走らせてもよいコマンドにだけ使う。root で動くコマンドは `sudo scripts/retry.sh …` の形で呼ぶ
# (外側で sudo しないと、root のプロセスを打ち切れない)。
#
#   RETRY_PAUSE   やり直す前に待つ秒数 (既定 5)
#
set -euo pipefail

ATTEMPTS=3

if [ "$#" -lt 2 ]; then
  echo "使い方: scripts/retry.sh 秒数 コマンド..." >&2
  exit 2
fi
seconds="$1"
shift

for ((attempt = 1; attempt <= ATTEMPTS; attempt += 1)); do
  if timeout -k 10 "$seconds" "$@"; then exit 0; fi
  echo "retry: 失敗したか、$seconds 秒で終わらなかった ($attempt / $ATTEMPTS 回目): $*" >&2
  if ((attempt < ATTEMPTS)); then sleep "${RETRY_PAUSE:-5}"; fi
done
exit 1
