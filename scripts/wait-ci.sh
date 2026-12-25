#!/usr/bin/env bash
#
# コミットの CI (ci.yml) が終わるのを待ち、通ったときだけ 0 で終わる。
#
# なぜ要るか: Release のタグは push した後すぐに打っていたので、CI が落ちているコミットからも Release が出た。
# 手元の `npm run check` は Linux だけで、Windows の試験は CI でしか回らない。
#
#   scripts/wait-ci.sh <コミット>
#
#   CI_TRIES    見に行く回数 (既定 120)
#   CI_PAUSE    見に行く間隔の秒数 (既定 30)。既定どおりなら 1 時間で諦める (CI はふだん 10〜15 分)
#
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "使い方: scripts/wait-ci.sh <コミット>" >&2
  exit 2
fi

sha="$(git rev-parse -q --verify "$1^{commit}" 2>/dev/null || echo "$1")"   # gh は短いハッシュでは引けない
for _ in $(seq "${CI_TRIES:-120}"); do
  # まだ始まっていない回も、通信に失敗した回も、空のまま次の回へ
  found="$(gh run list --workflow ci.yml --branch main --commit "$sha" --limit 1 \
    --json databaseId,status,conclusion -q '.[0] // empty | "\(.databaseId) \(.status) \(.conclusion)"' 2>/dev/null || true)"
  read -r id status conclusion <<<"$found" || true
  if [ "$status" = completed ]; then
    [ "$conclusion" != success ] || exit 0
    echo "${sha:0:9} の CI が通っていません ($conclusion)。gh run view $id --log-failed で理由を見ます" >&2
    exit 1
  fi
  sleep "${CI_PAUSE:-30}"
done
echo "${sha:0:9} の CI が終わりません (始まっていないか、長くかかっています)。gh run list --workflow ci.yml で確かめます" >&2
exit 1
