#!/usr/bin/env python3
"""回路図の字の幅の表を作る (52 の docs/182)。

    python3 packages/circuit-fence/scripts/advance.py [フォントの .ttc / .otf]

書き出す物は 1 つ。**生成物**で、手では直さない。

- src/core/tex/advance.generated.ts — 字ごとの字送り (1/1000 em)

なぜ要るか: フェンスは図の字を TeX に組ませず、描き上がった SVG に差し込む (figureText.ts)。
TeX は字の幅を知らないので、こちらが幅を数で渡して、値の置き場・寄せ・図の外枠を決めさせる。
決め打ちの幅 (半角 0.6 em) だと、値が部品から離れたり重なったりした (段 0 の試し)。

入れる字: U+0020〜U+2FFF と半角カナ (U+FF61〜FF9F) のうち、フォントに字形があり、字送りが全角 (1 em) でない字。
全角の字は表に載せない (載っていない全角の字は 1 em と数える。notes.ts の isFullWidth)。

フォントは PNG を焼くときと同じ Noto Sans CJK JP。読み手の環境のフォントが違えば幅は少し違う
(その分だけ値の置き場がずれる。図は崩れない)。**フォントの版を上げたら回し直す。**
"""

from __future__ import annotations

import sys
from pathlib import Path

from fontTools.ttLib import TTCollection, TTFont

DEFAULT_FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
FAMILY = 'Noto Sans CJK JP'
HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'src' / 'core' / 'tex' / 'advance.generated.ts'

RANGES = [(0x0020, 0x2FFF), (0xFF61, 0xFF9F)]
# 前の字に重なる結合文字は幅を持たない。字として通していないので載せない。
COMBINING = (0x0300, 0x036F)
PER_LINE = 16


def open_font(path: str) -> TTFont:
    if not path.endswith('.ttc'):
        return TTFont(path)
    for font in TTCollection(path).fonts:
        if font['name'].getDebugName(1) == FAMILY:
            return font
    raise SystemExit(f'{path} に {FAMILY} がありません')


def main() -> None:
    font = open_font(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_FONT)
    cmap = font.getBestCmap()
    metrics = font['hmtx']
    units = font['head'].unitsPerEm
    name = f"{font['name'].getDebugName(1)} {font['name'].getDebugName(5)}"

    entries: list[tuple[int, int]] = []
    for first, last in RANGES:
        for code in range(first, last + 1):
            if code not in cmap or COMBINING[0] <= code <= COMBINING[1]:
                continue
            advance = round(metrics[cmap[code]][0] * 1000 / units)
            if advance != 1000:
                entries.append((code, advance))

    rows = [
        '  ' + ' '.join(f'[0x{code:04X}, {advance}],' for code, advance in entries[at:at + PER_LINE // 2])
        for at in range(0, len(entries), PER_LINE // 2)
    ]
    OUT.write_text(
        f'// 生成物。手で直さない — python3 packages/circuit-fence/scripts/advance.py で作り直す。\n// フォント: {name}\n'
        '\n/** [符号位置, 字送り (1/1000 em)]。全角 (1000) の字は載せない。 */\n'
        'export const ADVANCES: readonly (readonly [number, number])[] = [\n' + '\n'.join(rows) + '\n];\n',
        encoding='utf-8',
    )
    print(f'フォント: {name}')
    print(f'字送りの表: {len(entries)} 字')


if __name__ == '__main__':
    main()
