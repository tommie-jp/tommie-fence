#!/bin/bash
# 写す題の図を作り直す (7 回路 × KiCad の図・紙面の写真・手描き)。ふだんは要らない。題の図はもう置いてある。
# 使い方: ./make.sh KiCadの記号のフォルダー 手書きの字体のフォルダー 出力のフォルダー
#   記号 … KiCad の公式ライブラリの *.kicad_sym   字体 … Patrick Hand・Kalam・Gaegu (どれも OFL) の .ttf
# docker (KiCad の図を描かせる)・fc-list・numpy・scipy・Pillow・Noto Sans CJK が要る。
set -euo pipefail
symbols=$(realpath "$1"); fonts=$(realpath "$2"); mkdir -p "$3"; out=$(realpath "$3"); cd "$(dirname "$0")"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cat > "$work/fonts.conf" <<X
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig><dir>$fonts</dir><dir>/usr/share/fonts</dir><cachedir>$work/cache</cachedir></fontconfig>
X
cjk=$(fc-list | grep -i "NotoSansCJK-Regular" | head -1 | cut -d: -f1)

./kicad.py "$symbols" "$work"
docker run --rm --network none --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$work:/w" -w /w kicad/kicad:10.0.9 \
  bash -c 'for f in *.kicad_sch; do kicad-cli sch export svg --exclude-drawing-sheet -o kicad "$f"; done' > "$work/kicad.log" || { cat "$work/kicad.log" >&2; exit 1; }
(cd .. && python3 -c '
import pathlib, sys
from copies import CHIPS, FIGURES, WORN
from run import call_tool
for name in WORN + CHIPS:
    said = call_tool("fence_render", {"markdown": FIGURES[name], "format": "svg"})["content"]
    pathlib.Path(sys.argv[1], f"{name}.svg").write_text(next(c["text"] for c in said if c.get("text", "").lstrip().startswith("<svg")))
' "$work")

make() { # 回路 種の数 横幅 字体 ずらす字 [KiCad の図の横幅 いちばん小さい字]
  node bake.mjs "$work/kicad/$1.svg" "$out/$1-kicad.png" "${6:-1500}" --trim
  node bake.mjs "$work/$1.svg" "$work/$1-print.png" "$3" --move "$5" --least "${7:-9}"
  FONTCONFIG_FILE="$work/fonts.conf" node bake.mjs "$work/$1.svg" "$work/$1-pen.png" "$3" --hand "$4" --move "$5" --least "${7:-9}"
  ./worn.py photo "$work/$1-print.png" "$out/$1-photo.jpg" "$2" "$cjk"
  ./worn.py hand "$work/$1-pen.png" "$out/$1-hand.jpg" "$(($2 + 10))"
}
make blinker 11 1300 'Patrick Hand' '' &
make regulator 12 1300 Kalam '2SD882 36 0' &
make relay 13 1650 Gaegu '2N7000 -5 1' &
make output 14 1500 'Patrick Hand' '2SC1815 -6 2;2SC2655 -6 2' &
make siren 15 2300 'Patrick Hand' '2SC2655 -10 2 10;NE555 0 0 8' 2200 7 &   # IC の中のピン名は、大きくすると重なる
make sound 16 2300 'Patrick Hand' '10 kΩ 0 -14;2SC1815 -8 2 10' 2200 &
make amp 17 2200 Gaegu '20 kΩ 0 -14;2SC1815 -10 2 10;7809 0 0 9;LM386 0 0 9' 2200 7 &
wait
ls -l "$out"
