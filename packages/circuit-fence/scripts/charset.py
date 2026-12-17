#!/usr/bin/env python3
"""circuit フェンスが通す ASCII の外の字の表を作る (52 の docs/179・181)。

    python3 packages/circuit-fence/scripts/charset.py [フォントの .ttc / .otf]

書き出す物は 2 つ。どちらも**生成物**で、手では直さない。

- src/core/tex/charset.generated.ts — 通す字の範囲 (escape.ts が正規表現の字の組に並べる)
- src/core/tex/charset.fixture.ts   — 試験が見張る JIS X 0213 の字 (通す字と断る字)

選び方 (理由は charset.ts の頭):

1. cp932 (Windows の Shift_JIS) の全部の字。フォントに字形が無くても通す (無いのは ≒ だけで、escape.ts が綴り直す)
2. ラテン 1 補助 (U+00A1〜00FF) と €
3. JIS X 0213 の字のうち、フォントに字形のある字
4. BMP の外の漢字 (拡張 B〜H) のうち、フォントに字形のある字の全部。JIS X 0213 の 303 字はこの中に入る。
   JIS の外でも人名に使う字 (𠮷 など) があるので、BMP の漢字を区画ごと通すのと同じく、描ける字は通す
5. 日本語の文書と回路図でよく使う区画のうち、フォントに字形のある字

見えない字 (改行しない空白・ソフトハイフン) と、前の字に重なる結合文字 (U+0300〜036F) は入れない。

フォントは書き出す `.tex` を組む Noto Sans CJK JP。**フォントの版を上げたら回し直す** (字形が増えれば通す字が増える)。
Node は JIS X 0213 の文字コードもフォントの cmap も読めないので、この 1 本だけ Python (fontTools が要る)。
"""

from __future__ import annotations

import sys
from pathlib import Path

from fontTools.ttLib import TTCollection, TTFont

DEFAULT_FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
HERE = Path(__file__).resolve().parent
OUT_DIR = HERE.parent / 'src' / 'core' / 'tex'

# 日本語の文書と回路図でよく使う区画。フォントに字形のある字だけを拾う。
BLOCKS = [
    (0x0391, 0x03A9), (0x03B1, 0x03C9),  # ギリシャ文字
    (0x0400, 0x045F),                    # キリル文字
    (0x2010, 0x2027), (0x2030, 0x203B),  # 句読点と引用符
    (0x2100, 0x214F), (0x2150, 0x218F),  # 文字様記号、ローマ数字
    (0x2190, 0x21FF), (0x2200, 0x22FF),  # 矢印、数学記号
    (0x2460, 0x24FF), (0x2500, 0x257F),  # 丸数字と囲み字、罫線
    (0x25A0, 0x25FF), (0x2605, 0x2606),  # 図形
    (0x3000, 0x303F), (0x3040, 0x30FF),  # 和文の記号、ひらがな・カタカナ
    (0x3200, 0x32FF), (0x3300, 0x33FF),  # 囲み字、単位の合字
    (0xF900, 0xFAFF),                    # CJK 互換漢字
    (0xFF01, 0xFF5E), (0xFF61, 0xFF9F), (0xFFE0, 0xFFE6),  # 全角の英数字と記号、半角カナ、全角の通貨記号
]
LATIN1 = (0x00A1, 0x00FF)
EURO = 0x20AC

# 丸ごと通す漢字の区画 (CJK 統合漢字拡張 A と統合漢字)。表には範囲で 1 行ずつ書く。
KANJI_BLOCKS = [(0x3400, 0x4DBF), (0x4E00, 0x9FFF)]

# BMP の外の漢字の区画 (拡張 B〜F、拡張 G〜H)。互換漢字補助 (U+2F800〜) は入れない (正規化で別の字に変わる)。
KANJI_SUPPLEMENTARY = [(0x20000, 0x2EBEF), (0x30000, 0x323AF)]

# 入れない字。見えない字と、前の字に重なる字。
INVISIBLE = {0x00A0, 0x00AD}
COMBINING = (0x0300, 0x036F)


def font_cmap(path: str) -> tuple[set[int], str]:
    font = TTCollection(path).fonts[0] if path.endswith('.ttc') else TTFont(path)
    codes: set[int] = set()
    for table in font['cmap'].tables:
        codes.update(table.cmap.keys())
    return codes, f"{font['name'].getDebugName(1)} {font['name'].getDebugName(5)}"


def cp932_chars() -> set[int]:
    codes: set[int] = set()
    for high in range(0x81, 0xFD):
        if 0xA0 <= high <= 0xDF:
            continue  # 1 バイトの半角カナ
        for low in range(0x40, 0xFD):
            try:
                text = bytes([high, low]).decode('cp932')
            except UnicodeDecodeError:
                continue
            if len(text) == 1:
                codes.add(ord(text))
    for single in range(0xA1, 0xE0):
        codes.add(ord(bytes([single]).decode('cp932')))
    return {code for code in codes if code > 0x7F and not 0xE000 <= code <= 0xF8FF}


def jisx0213_chars() -> tuple[set[int], list[str]]:
    """JIS X 0213 の字。1 つの符号位置の字と、2 つを並べた合成の列。"""
    singles: set[int] = set()
    sequences: list[str] = []
    for prefix in (b'', b'\x8f'):
        for high in range(0xA1, 0xFF):
            for low in range(0xA1, 0xFF):
                try:
                    text = (prefix + bytes([high, low])).decode('euc_jis_2004')
                except UnicodeDecodeError:
                    continue
                if len(text) == 1:
                    singles.add(ord(text))
                else:
                    sequences.append(text)
    return {code for code in singles if code > 0x7F}, sorted(sequences)


def in_blocks(code: int, blocks: list[tuple[int, int]]) -> bool:
    return any(low <= code <= high for low, high in blocks)


def ranges_of(codes: set[int]) -> list[tuple[int, int]]:
    ordered = sorted(codes)
    out: list[tuple[int, int]] = []
    start = prev = ordered[0]
    for code in ordered[1:]:
        if code == prev + 1:
            prev = code
            continue
        out.append((start, prev))
        start = prev = code
    out.append((start, prev))
    return out


def spell(code: int) -> str:
    """正規表現の字の組 (`u` フラグ) に書く綴り。TypeScript の文字列の中なので逆斜線は 2 つ。"""
    return f'\\\\u{code:04X}' if code <= 0xFFFF else f'\\\\u{{{code:X}}}'


def ts_ranges(codes: set[int]) -> str:
    items = [f"'{spell(a)}'" if a == b else f"'{spell(a)}-{spell(b)}'" for a, b in ranges_of(codes)]
    lines, line = [], ' '
    for item in items:
        if len(line) + len(item) + 2 > 118:
            lines.append(line.rstrip())
            line = ' '
        line += f' {item},'
    lines.append(line.rstrip())
    return '\n'.join(lines)


def ts_pairs(codes: set[int]) -> str:
    items = [f'[0x{a:X}, 0x{b:X}]' for a, b in ranges_of(codes)]
    lines, line = [], ' '
    for item in items:
        if len(line) + len(item) + 2 > 118:
            lines.append(line.rstrip())
            line = ' '
        line += f' {item},'
    lines.append(line.rstrip())
    return '\n'.join(lines)


def main() -> None:
    font_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_FONT
    cmap, font_name = font_cmap(font_path)
    cp932 = cp932_chars()
    jis, sequences = jisx0213_chars()

    def drawable(code: int) -> bool:
        return code in cmap and code not in INVISIBLE and not COMBINING[0] <= code <= COMBINING[1]

    allowed = set(cp932)
    allowed |= {code for code in range(LATIN1[0], LATIN1[1] + 1) if drawable(code)}
    allowed |= {EURO} if drawable(EURO) else set()
    allowed |= {code for code in jis if drawable(code)}
    allowed |= {code for low, high in BLOCKS for code in range(low, high + 1) if drawable(code)}
    allowed |= {code for code in cmap if in_blocks(code, KANJI_SUPPLEMENTARY)}
    allowed -= INVISIBLE

    kanji_whole = {code for code in allowed if in_blocks(code, KANJI_BLOCKS)}
    ext_b = {code for code in allowed if code > 0xFFFF}
    assert all(in_blocks(code, KANJI_SUPPLEMENTARY) for code in ext_b)
    plain = allowed - kanji_whole - ext_b
    # cp932 の字で字形の無い字。escape.ts が綴り直す字 (≒) と一致していること。
    cp932_no_glyph = sorted(code for code in cp932 if code not in cmap)
    assert cp932_no_glyph == [0x2252], [hex(code) for code in cp932_no_glyph]

    jis_accepted = {code for code in jis if code in allowed and not in_blocks(code, KANJI_BLOCKS)}
    jis_rejected = {code for code in jis if code not in allowed}
    # JIS X 0213 の BMP の漢字は、丸ごと通す区画に入っている。
    assert all(code in allowed for code in jis if in_blocks(code, KANJI_BLOCKS))

    note = f'// 生成物。手で直さない — python3 packages/circuit-fence/scripts/charset.py で作り直す。\n// フォント: {font_name}\n'
    generated = (
        note
        + '\n/** 漢字のほかの字 (BMP)。 */\n'
        + f'export const PLAIN_RANGES: readonly string[] = [\n{ts_ranges(plain)}\n];\n'
        + '\n/** BMP の外の漢字 (拡張 B〜H) のうち、フォントに字形のある字。`u` フラグの正規表現で読む綴り。 */\n'
        + f'export const KANJI_SUPPLEMENTARY_RANGES: readonly string[] = [\n{ts_ranges(ext_b)}\n];\n'
    )
    fixture = (
        note
        + '\n/** [先頭, 末尾] の符号位置の組。 */\nexport type CodeRange = readonly [number, number];\n'
        + '\n/** JIS X 0213 の字のうち通す字 (丸ごと通す漢字の区画 U+3400〜4DBF・U+4E00〜9FFF の中の字は除く)。 */\n'
        + f'export const JIS_X_0213_ACCEPTED: readonly CodeRange[] = [\n{ts_pairs(jis_accepted)}\n];\n'
        + '\n/** JIS X 0213 の字のうち断る字 (フォントに字形が無い字、結合文字、改行しない空白)。 */\n'
        + f'export const JIS_X_0213_REJECTED: readonly CodeRange[] = [\n{ts_pairs(jis_rejected)}\n];\n'
    )
    (OUT_DIR / 'charset.generated.ts').write_text(generated, encoding='utf-8')
    (OUT_DIR / 'charset.fixture.ts').write_text(fixture, encoding='utf-8')

    print(f'フォント: {font_name}')
    print(f'通す字: 漢字のほか {len(plain)} 字 ({len(ranges_of(plain))} 範囲)、BMP の外の漢字 {len(ext_b)} 字 ({len(ranges_of(ext_b))} 範囲)')
    print(f'JIS X 0213: {len(jis)} 字 + 合成の列 {len(sequences)} 個。通す {len(jis) - len(jis_rejected)}、断る {len(jis_rejected)}')
    no_glyph = sum(1 for code in jis_rejected if code not in cmap)
    print(f'  断る字の内訳: 字形が無い {no_glyph}、結合文字や見えない字 {len(jis_rejected) - no_glyph}')


if __name__ == '__main__':
    main()
