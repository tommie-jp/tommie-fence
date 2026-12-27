"""結果をグラフにする。sheet.py が呼び、結果のフォルダーに PNG を 3 枚置く。

点どうしを比べるので、全部の題を流して動いた AI だけを載せる。
"""
import math

import matplotlib

matplotlib.use("Agg")
import numpy  # noqa: E402
from matplotlib import font_manager, pyplot  # noqa: E402  (画面の無い所でも描けるよう、先に Agg を選ぶ)
from matplotlib.colors import to_rgb  # noqa: E402
from matplotlib.text import Text  # noqa: E402
from matplotlib.ticker import MultipleLocator  # noqa: E402
from matplotlib.transforms import Bbox  # noqa: E402

from caption import FONT  # noqa: E402

COLORS = {"有料": "#257de0", "無料": "#f47230"}
MARKERS = {"有料": "o", "無料": "s"}
LOSSES = {"図": (10, "#8e6bbf"), "部品と値": (25, "#257de0"), "つなぎ方": (25, "#f47230"), "見やすさ": (20, "#00b894")}
INK, SOFT, GRID = "#191919", "#666666", "#e3e3e3"
GOT = "#dde3ea"  # 点の棒の「取った点」
GOOD, GOOD_ARROW, GOOD_INK = "#0aac23", "#a9dfb1", "#006c10"  # 良い側の角の色・矢印・字
MEDAL = "#e02424"  # 1 位と 2 位の外縁と名前の色。点の中は、有料・無料の色のままにする
DOT, MEDAL_DOTS = 130, {1: 620, 2: 330}  # 点の面積 (pt²)。1 位は大きく、2 位は中くらい
MEDAL_EDGES = {1: 5, 2: 3.5}  # 外縁の太さ (pt)
NAME_SIZE, MEDAL_NAMES = 12, {1: 17, 2: 14.5}
UNDER_TICKS = -0.115  # 目盛りの字のすぐ下 (枠の高さに対する割合)
ARROW = {"arrowstyle": "simple,head_width=2.2,head_length=1.6,tail_width=0.8", "color": GOOD_ARROW, "mutation_scale": 17}
FREE_AT, YEN_TICKS = 0.4, (1, 3, 10, 30, 100, 300)  # 0 円は対数の軸に置けないので、左端に離して置く
FILES = {
    "graph-cost-work.png": "費用と図の出来",
    "graph-time-work.png": "時間と図の出来",
    "graph-loss.png": "点を落とした所",
}


def average(values):
    values = list(values)
    return sum(values) / len(values)


def averages(found, ais, names, plans):
    """AI ごとの平均。費用が分からない AI は費用を None にする。"""
    stats = []
    for ai in ais:
        rows = [row for (_, other), row in found.items() if other == ai]
        marks = [row["result"]["points"] for row in rows]
        costs = [row["yen"] for row in rows]
        stats.append({
            "name": names[ai].replace("Claude Code (", "").replace(")", "").replace(" CLI", "").replace(" (OpenAI", "").replace("GitHub ", ""),
            "plan": plans[ai], "score": average(row["total"] for row in rows),
            "seconds": average(row["seconds"] for row in rows), "yen": None if None in costs else average(costs),
            "loss": {kind: average(full - m[kind] for m in marks) for kind, (full, _) in LOSSES.items()}})
    return stats


def medals(stats, by=None):
    """それぞれの順位 (1 位・2 位、ほかは None)。図の点が高い順で、同じ点なら by (費用や時間) の小さい順。"""
    keys = [(-round(stat["score"], 1), stat[by] if by else 0) for stat in stats]
    top = dict(zip(sorted(set(keys)), (1, 2)))
    return [top.get(key) for key in keys]


# 名前を置く所の候補 (点からのずれ、横のそろえ、縦のそろえ)。まず点のすぐ隣、だめなら上下に離して細い線で結ぶ
BESIDE = (((0, 11), "center", "bottom"), ((0, -11), "center", "top"), ((13, 0), "left", "center"), ((-13, 0), "right", "center"))
APART = tuple(((0, side * far), "center", "bottom" if side > 0 else "top") for far in (28, 45, 62, 79, 96) for side in (1, -1))


def write_names(figure, axes, stats, places, ranks):
    """点の上・下・右・左、離れた上下の順に、ほかの点と名前に重ならない所を探して名前と値を書く。"""
    figure.canvas.draw()
    renderer = figure.canvas.get_renderer()
    dots = [axes.transData.transform(place) for place in places]
    radii = [math.sqrt(MEDAL_DOTS.get(rank, DOT)) / 2 for rank in ranks]  # 点の半径 (pt)
    reaches = [(radius + MEDAL_EDGES.get(rank, 0) / 2 + 3.3) * figure.dpi / 72 for radius, rank in zip(radii, ranks)]  # 点の半径と余白 (画面の点)
    taken = [Bbox.from_extents(x - reach, y - reach, x + reach, y + reach) for (x, y), reach in zip(dots, reaches)]
    for stat, (x, y), rank, radius in zip(stats, places, ranks, radii):
        grown = radius - math.sqrt(DOT) / 2  # 大きい点は、その分だけ名前を離す
        for (right, high), across, up in BESIDE + APART:
            offset = (right + grown * ((right > 0) - (right < 0)), high + grown * ((high > 0) - (high < 0)))
            line = {"arrowstyle": "-", "color": SOFT, "linewidth": 0.8, "shrinkB": 7} if abs(high) > 11 else None
            name = axes.annotate(f"{stat['name']} {y:.1f}".removesuffix(".0"), (x, y), xytext=offset, textcoords="offset points",
                                 ha=across, va=up, fontsize=MEDAL_NAMES.get(rank, NAME_SIZE),
                                 color=MEDAL if rank else INK, fontweight="bold" if rank else "normal", arrowprops=line)
            name.get_window_extent(renderer)  # 字の置き場を決めさせる
            box = Text.get_window_extent(name, renderer)  # 線を含めず、字の枠だけを見る
            inside = axes.bbox.x0 < box.x0 and box.x1 < axes.bbox.x1 and axes.bbox.y0 < box.y0 and box.y1 < figure.bbox.y1
            if inside and not any(box.overlaps(other) for other in taken):
                break
            name.remove()
        else:
            raise ValueError(f"{stat['name']} の名前を置く所が無い")
        taken = [*taken, box]


def show_better(axes, tail, head):
    """良い方向を示す。右上の角を緑にぼかし、tail (悪い) から head (良い) へ太い矢印を引く。位置は枠の中の割合。"""
    limits = axes.get_xlim(), axes.get_ylim()
    across, up = numpy.meshgrid(numpy.linspace(0, 1, 200), numpy.linspace(0, 1, 200))
    strength = numpy.clip(1 - numpy.hypot(1 - across, 1 - up) / 0.9, 0, 1) * 0.28
    shade = numpy.dstack([numpy.full_like(across, part) for part in to_rgb(GOOD)] + [strength])
    axes.imshow(shade, extent=(0, 1, 0, 1), origin="lower", transform=axes.transAxes, aspect="auto", zorder=0)
    axes.set_xlim(limits[0])
    axes.set_ylim(limits[1])
    axes.annotate("", head, tail, xycoords="axes fraction", textcoords="axes fraction", zorder=1,
                  arrowprops=ARROW)
    axes.text(head[0], head[1] + 0.02, "良い", transform=axes.transAxes, ha="center", va="bottom", fontsize=15, color=GOOD_INK)
    axes.text(tail[0], tail[1] - 0.02, "悪い", transform=axes.transAxes, ha="center", va="top", fontsize=13, color=SOFT)


def scatter(stats, places, title, x_name, y_name, limits, ranks):
    figure, axes = pyplot.subplots(figsize=(9, 5.6), dpi=130)
    for stat, (x, y), rank in zip(stats, places, ranks):
        axes.scatter(x, y, s=MEDAL_DOTS.get(rank, DOT), color=COLORS[stat["plan"]], marker=MARKERS[stat["plan"]],
                     edgecolor=MEDAL if rank else "white", linewidth=MEDAL_EDGES.get(rank, 1.5), zorder=4 if rank else 3)
    for plan in COLORS:
        axes.scatter([], [], s=90, color=COLORS[plan], marker=MARKERS[plan], label=f"{plan}の AI")
    for rank, edge in MEDAL_EDGES.items():
        axes.scatter([], [], s=MEDAL_DOTS[rank] * 0.45, facecolor="none", edgecolor=MEDAL, linewidth=edge * 0.7, label=f"{rank} 位 (赤い外縁)")
    # 枠の中に置くと点や名前に重なるので、右の外に出す
    axes.legend(loc="lower left", bbox_to_anchor=(1.01, 0), frameon=False, fontsize=12, labelcolor=INK, labelspacing=0.8)
    axes.set_ylim(*limits)
    axes.yaxis.set_major_locator(MultipleLocator(5))
    axes.grid(color=GRID, linewidth=0.8)
    dress(axes, title, x_name, y_name)
    return figure, axes


def dress(axes, title, x_name, y_name):
    axes.set_title(title, loc="left", fontsize=15, color=INK, pad=14)
    axes.set_xlabel(x_name, fontsize=12, color=SOFT)
    axes.set_ylabel(y_name, fontsize=12, color=SOFT)
    axes.tick_params(colors=SOFT, labelsize=11, length=0)
    axes.set_axisbelow(True)
    axes.spines[["top", "right"]].set_visible(False)
    axes.spines[["left", "bottom"]].set_color(GRID)


def by_cost(stats, key, title, y_name, limits):
    known = [stat for stat in stats if stat["yen"] is not None]
    places = [(stat["yen"] or FREE_AT, stat[key]) for stat in known]
    ranks = medals(known, "yen")
    figure, axes = scatter(known, places, title, "図 1 枚の費用 (円、対数の目盛。右ほど安い)", y_name, limits, ranks)
    axes.set_xscale("log")
    axes.set_xlim(YEN_TICKS[-1], FREE_AT * 0.4)  # 右ほど安い
    axes.set_xticks([FREE_AT, *YEN_TICKS], ["0 円\n(無料)", *map(str, YEN_TICKS)])
    axes.minorticks_off()
    show_better(axes, (0.36, 0.16), (0.58, 0.44))
    axes.axvline(0.8, color=SOFT, linewidth=1, linestyle=(0, (3, 3)))
    figure.tight_layout()
    write_names(figure, axes, known, places, ranks)
    return figure


def floor_of(stats, key, usual):
    """縦軸の下の端。いつもの値 (比べやすいように固定) より低い点があれば、そこまで下げる。"""
    return min(usual, math.floor((min((stat[key] for stat in stats), default=usual) - 2) / 5) * 5)


def by_time(stats):
    places = [(stat["seconds"], stat["score"]) for stat in stats]
    low = floor_of(stats, "score", 60)
    ranks = medals(stats, "seconds")
    figure, axes = scatter(stats, places, "速さと図の出来 — 右上ほど、速くてきれい", "1 題の時間 (秒、全部の題の平均。右ほど速い)",
                           f"図の出来 (80 点満点、縦軸は {low} 点から)", (low, 84), ranks)
    axes.set_xlim(max(x for x, _ in places) * 1.25, 0)  # 右ほど速い
    show_better(axes, (0.66, 0.26), (0.88, 0.56))
    figure.tight_layout()
    write_names(figure, axes, stats, places, ranks)
    return figure


def losses(stats):
    """点の棒。長さが点数で、落とした点は内訳の色でその右に続け、満点で終わる。"""
    figure, axes = pyplot.subplots(figsize=(9, 5.6), dpi=130)
    ordered = sorted(stats, key=lambda stat: stat["score"])  # 後ろほど上に描くので、点の高い順に上から並ぶ
    names, scores, ranks = [s["name"] for s in ordered], [s["score"] for s in ordered], medals(ordered)
    full = sum(points for points, _ in LOSSES.values())
    low = floor_of(ordered, "score", full - 20)
    labelled = (full - low) * 0.05  # これより細い区切りには、数を書かない
    bars = axes.barh(names, [score - low for score in scores], left=low, color=GOT, height=0.56)
    axes.scatter([], [], s=90, marker="s", color=GOT, label="取った点")  # 凡例の見本には、赤い縁を付けない
    for row, (bar, score, rank) in enumerate(zip(bars, scores, ranks)):
        if rank:
            bar.set(edgecolor=MEDAL, linewidth=MEDAL_EDGES[rank] * 0.8)
        axes.text(score - labelled / 3, row, f"{score:.1f} 点", ha="right", va="center", fontsize=MEDAL_NAMES.get(rank, 11),
                  color=MEDAL if rank else INK, fontweight="bold" if rank else "normal", zorder=4)
    left = scores
    for kind, (_, color) in LOSSES.items():
        widths = [stat["loss"][kind] for stat in ordered]
        if not any(widths):
            continue
        axes.barh(names, widths, left=left, color=color, height=0.56, edgecolor="white", linewidth=1, label=f"落とした点: {kind}")
        for row, (start, width) in enumerate(zip(left, widths)):
            if width >= labelled:
                axes.text(start + width / 2, row, f"{width:.1f}", ha="center", va="center", fontsize=10.5, color=INK)
        left = [start + width for start, width in zip(left, widths)]
    axes.set_xlim(low, full)
    dress(axes, "どこで点を落としたか — 長いほど良い", f"点 ({full} 点満点、横軸は {low} 点から)", "")
    axes.tick_params(axis="y", labelsize=NAME_SIZE, labelcolor=INK)
    for label, rank in zip(axes.get_yticklabels(), ranks):
        if rank:
            label.set(color=MEDAL, fontsize=MEDAL_NAMES[rank], fontweight="bold")
    axes.xaxis.set_major_locator(MultipleLocator(5))
    axes.grid(axis="x", color=GRID, linewidth=0.8)
    axes.xaxis.labelpad = 34  # 目盛りと軸の名前の間に、良い方向の矢印を入れる
    for at, word, color, size in ((0.97, "良い", GOOD_INK, 15), (0.03, "悪い", SOFT, 13)):
        axes.text(at, UNDER_TICKS, word, transform=axes.transAxes, ha="center", va="center", fontsize=size, color=color)
    axes.annotate("", (0.925, UNDER_TICKS), (0.07, UNDER_TICKS), xycoords="axes fraction", textcoords="axes fraction",
                  arrowprops=ARROW)
    axes.legend(loc="lower left", bbox_to_anchor=(1.01, 0), frameon=False, fontsize=11, labelcolor=INK)
    figure.tight_layout()
    return figure


def use_font():
    font_manager.fontManager.addfont(FONT)
    pyplot.rcParams["font.family"] = font_manager.FontProperties(fname=FONT).get_name()


def draw_graphs(folder, found, ais, names, plans, server, outside=()):
    """グラフを folder に置き、(ファイル名, 題) の並びを返す。図の下に、server (テストした MCP サーバーの版) と、outside (グラフに載せない AI の説明) を書く。"""
    use_font()
    stats = averages(found, ais, names, plans)
    low = floor_of(stats, "score", 60)
    figures = (by_cost(stats, "score", "費用と図の出来 — 右上ほど、安くてきれい", f"図の出来 (80 点満点、縦軸は {low} 点から)", (low, 84)),
               by_time(stats), losses(stats))
    notes = [server, *(f"※ グラフの外: {line}" for line in outside)]
    for name, figure in zip(FILES, figures):
        for i, line in enumerate(notes):
            figure.text(0.02, -0.02 - 0.045 * i, line, ha="left", va="top", fontsize=11, color=SOFT)
        figure.savefig(folder / name, bbox_inches="tight", pad_inches=0.12)
        pyplot.close(figure)
    return list(FILES.items())
