#!/usr/bin/env python3
"""焼いた図を、紙面を傾けて撮った写真か、手描きの図に似せる。題の図を作り直すときだけ使う (numpy・scipy・Pillow が要る)。

使い方: ./worn.py photo もとの.png 出力.jpg 種の数 字体のファイル
        ./worn.py hand  もとの.png 出力.jpg 種の数
**本物の写真や手描きではなく、合成。** 乱数の種を決めてあるので、同じ版の numpy なら同じ図になる。
"""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import gaussian_filter, map_coordinates

LINES = {
    "above": ["次の図の回路を考える。部品の番号と値は、図に示したとおりとする。", "線の交わる所は、黒い丸のある所だけがつながっている。"],
    "below": ["組み立てる前に、電源の電圧と、極性のある部品の向きを確かめておく。", "それぞれの部品の働きは、次の節で順に説明する。測る所は図の右の端とする。"],
}


def smooth(rng, shape, size, amount):
    """なめらかに変わる乱数の面。"""
    field = gaussian_filter(rng.standard_normal(shape), size)
    return field / np.abs(field).max() * amount


def page(figure, font_file):
    """図を、上下に本文のある紙面に刷った姿。"""
    width = figure.width + 200
    font = ImageFont.truetype(font_file, 30)
    sheet = Image.new("L", (width, figure.height + 420), 246)
    draw = ImageDraw.Draw(sheet)
    for at, line in enumerate(LINES["above"]):
        draw.text((100, 40 + at * 56), line, font=font, fill=45)
    sheet.paste(figure, (100, 180))
    for at, line in enumerate(LINES["below"]):
        draw.text((100, 230 + figure.height + at * 56), line, font=font, fill=45)
    return sheet


def tilted(sheet, rng):
    """斜めから撮った遠近。紙の外は机の色にする。返すのは (明るさ, 紙の所か)。"""
    w, h = sheet.size
    corners = np.array([[0, 0], [w, 0], [w, h], [0, h]], float)
    # 上の辺を遠く (短く)、全体を少し回す
    seen = np.array([[0.13, 0.08], [0.90, 0.03], [0.985, 0.95], [0.02, 0.985]]) + rng.uniform(-0.015, 0.015, (4, 2))
    if rng.random() < 0.5:
        seen = np.array([[1 - x, y] for x, y in seen])[[1, 0, 3, 2]]
    seen *= [w, h]
    rows = [row for (x, y), (u, v) in zip(seen, corners) for row in ([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y])]
    to_sheet = np.linalg.solve(np.array(rows), corners.reshape(-1))
    look = sheet.transform((w, h), Image.PERSPECTIVE, to_sheet, Image.BICUBIC, fillcolor=0)
    paper = Image.new("L", (w, h), 255).transform((w, h), Image.PERSPECTIVE, to_sheet, Image.BICUBIC, fillcolor=0)
    return np.asarray(look, float), np.asarray(paper, float) / 255


def photo(source, target, seed, font_file):
    rng = np.random.default_rng(seed)
    grey, paper = tilted(page(Image.open(source).convert("L"), font_file), rng)
    h, w = grey.shape
    # 紙のたわみ
    y, x = np.mgrid[0:h, 0:w].astype(float)
    bend = smooth(rng, (h // 10 + 1, w // 10 + 1), 22, 7)
    bend = np.asarray(Image.fromarray(bend.astype(np.float32)).resize((w, h), Image.BICUBIC))
    grey, paper = (map_coordinates(one, [y + bend, x + bend * 0.4], order=1, mode="nearest") for one in (grey, paper))
    # 明かりのむらと、撮る人の影
    light = 0.92 - 0.30 * (x / w if rng.random() < 0.5 else 1 - x / w) - 0.12 * y / h
    edge = w * (0.62 + rng.uniform(-0.1, 0.1)) + (y - h / 2) * 0.35
    light *= 1 - 0.22 / (1 + np.exp(-(x - edge) / 45))
    warm = np.stack([grey * light * tone for tone in (1.0, 0.965, 0.89)], axis=-1)
    desk = np.stack([np.full((h, w), tone) for tone in (92, 70, 52)], axis=-1) * light[..., None] + smooth(rng, (h, w), 3, 9)[..., None]
    shot = warm * paper[..., None] + desk * (1 - paper[..., None])
    shot = gaussian_filter(shot, (1.15, 1.15, 0)) + rng.normal(0, 5.5, (h, w, 1)) + rng.normal(0, 2.5, (h, w, 3))
    Image.fromarray(shot.clip(0, 255).astype(np.uint8)).save(target, quality=62)


def hand(source, target, seed):
    rng = np.random.default_rng(seed)
    figure = Image.open(source).convert("L")
    sheet = Image.new("L", (figure.width + 160, figure.height + 160), 255)
    sheet.paste(figure, (80, 80))
    ink = 255 - np.asarray(sheet.filter(ImageFilter.GaussianBlur(0.6)), float)
    h, w = ink.shape
    y, x = np.mgrid[0:h, 0:w].astype(float)
    # 大きなゆがみ (まっすぐ引けない線) と、細かいふるえ
    dy, dx = (smooth(rng, (h, w), 70, 13) + smooth(rng, (h, w), 14, 3.2) for _ in range(2))
    ink = map_coordinates(ink, [y + dy, x + dx], order=1, mode="constant")
    # 筆圧のむらと、紙のざらつきでかすれる線
    ink = ink * (0.80 + smooth(rng, (h, w), 40, 0.22)) * (0.88 + 0.12 * rng.random((h, w)))
    paper = 243 + smooth(rng, (h, w), 90, 6) + rng.normal(0, 2.2, (h, w))
    lined = np.zeros((h, w))
    lined[40::58] = 1  # ノートの罫線
    rule = gaussian_filter(lined, 0.8) * 60
    shot = np.stack([paper - rule * 0.8 - ink * 0.80, paper - rule * 0.45 - ink * 0.78, paper - 4 - rule * 0.05 - ink * 0.70], axis=-1)
    Image.fromarray(shot.clip(0, 255).astype(np.uint8)).save(target, quality=70)


if __name__ == "__main__":
    kind, source, target, seed, *rest = sys.argv[1:]
    if kind == "photo":
        photo(source, target, int(seed), *rest)
    else:
        hand(source, target, int(seed))
