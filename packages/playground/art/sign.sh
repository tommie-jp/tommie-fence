#!/usr/bin/env bash
# 開発中の看板 (sign.html) を ../src/sign.webp に焼く。要るのは google-chrome・Rounded Mplus 1c・Python の Pillow。
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
png="$(mktemp --suffix=.png)"
trap 'rm -f "$png"' EXIT
google-chrome --headless --disable-gpu --hide-scrollbars --allow-file-access-from-files \
  --window-size=1000,1400 --screenshot="$png" "file://$PWD/sign.html" 2>/dev/null
python3 -I -c 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2], quality=88)' "$png" ../src/sign.webp
