"""結果をグラフにする。sheet.py が呼び、結果のフォルダーに PNG を 4 枚置く。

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
LOSSES = {"部品と値": (25, "#257de0"), "つなぎ方": (25, "#f47230"), "見やすさ": (20, "#00b894"),
          "時間": (10, "#f2a600"), "費用": (10, "#ee7fac")}
WORKMANSHIP = ("図", "部品と値", "つなぎ方", "見やすさ")
INK, SOFT, GRID = "#191919", "#666666", "#e3e3e3"
GOOD, GOOD_ARROW, GOOD_INK = "#0aac23", "#a9dfb1", "#006c10"  # 良い側の角の色・矢印・字
UNDER_TICKS = -0.115  # 目盛りの字のすぐ下 (枠の高さに対する割合)
ARROW = {"arrowstyle": "simple,head_width=2.2,head_length=1.6,tail_width=0.8", "color": GOOD_ARROW, "mutation_scale": 17}
FREE_AT, YEN_TICKS = 0.4, (1, 3, 10, 30, 100, 300)  # 0 円は対数の軸に置けないので、左端に離して置く
FILES = {
    "graph-cost-score.png": "費用と点数",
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
            "work": average(sum(m[k] for k in WORKMANSHIP) for m in marks),
            "seconds": average(row["seconds"] for row in rows), "yen": None if None in costs else average(costs),
            "loss": {kind: average(full - m[kind] for m in marks) for kind, (full, _) in LOSSES.items()}})
    return stats


# 名前を置く所の候補 (点からのずれ、横のそろえ、縦のそろえ)。まず点のすぐ隣、だめなら上下に離して細い線で結ぶ
BESIDE = (((0, 11), "center", "bottom"), ((0, -11), "center", "top"), ((13, 0), "left", "center"), ((-13, 0), "right", "center"))
APART = tuple(((0, side * far), "center", "bottom" if side > 0 else "top") for far in (28, 45, 62, 79, 96) for side in (1, -1))


def write_names(figure, axes, stats, places):
    """点の上・下・右・左、離れた上下の順に、ほかの点と名前に重ならない所を探して名前と値を書く。"""
    figure.canvas.draw()
    renderer = figure.canvas.get_renderer()
    dots = [axes.transData.transform(place) for place in places]
    reach = 9 * figure.dpi / 72  # 点の半径と余白 (画面の点)
    taken = [Bbox.from_extents(x - reach, y - reach, x + reach, y + reach) for x, y in dots]
    for stat, (x, y) in zip(stats, places):
        for offset, across, up in BESIDE + APART:
            line = {"arrowstyle": "-", "color": SOFT, "linewidth": 0.8, "shrinkB": 7} if (offset, across, up) in APART else None
            name = axes.annotate(f"{stat['name']} {y:.1f}".removesuffix(".0"), (x, y), xytext=offset, textcoords="offset points",
                                 ha=across, va=up, fontsize=12, color=INK, arrowprops=line)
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
    """良い方向を示す。左上の角を緑にぼかし、tail (悪い) から head (良い) へ太い矢印を引く。位置は枠の中の割合。"""
    limits = axes.get_xlim(), axes.get_ylim()
    across, up = numpy.meshgrid(numpy.linspace(0, 1, 200), numpy.linspace(0, 1, 200))
    strength = numpy.clip(1 - numpy.hypot(across, 1 - up) / 0.9, 0, 1) * 0.28
    shade = numpy.dstack([numpy.full_like(across, part) for part in to_rgb(GOOD)] + [strength])
    axes.imshow(shade, extent=(0, 1, 0, 1), origin="lower", transform=axes.transAxes, aspect="auto", zorder=0)
    axes.set_xlim(limits[0])
    axes.set_ylim(limits[1])
    axes.annotate("", head, tail, xycoords="axes fraction", textcoords="axes fraction", zorder=1,
                  arrowprops=ARROW)
    axes.text(head[0], head[1] + 0.02, "良い", transform=axes.transAxes, ha="center", va="bottom", fontsize=15, color=GOOD_INK)
    axes.text(tail[0], tail[1] - 0.02, "悪い", transform=axes.transAxes, ha="center", va="top", fontsize=13, color=SOFT)


def scatter(stats, places, title, x_name, y_name, limits):
    figure, axes = pyplot.subplots(figsize=(9, 5.6), dpi=130)
    for stat, (x, y) in zip(stats, places):
        axes.scatter(x, y, s=130, color=COLORS[stat["plan"]], marker=MARKERS[stat["plan"]], edgecolor="white", linewidth=1.5, zorder=3)
    for plan in COLORS:
        axes.scatter([], [], s=90, color=COLORS[plan], marker=MARKERS[plan], label=f"{plan}の AI")
    axes.legend(loc="lower right", frameon=False, fontsize=12, labelcolor=INK)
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
    figure, axes = scatter(known, places, title, "図 1 枚の費用 (円、対数の目盛。左ほど安い)", y_name, limits)
    axes.set_xscale("log")
    axes.set_xlim(FREE_AT * 0.4, YEN_TICKS[-1])
    axes.set_xticks([FREE_AT, *YEN_TICKS], ["0 円\n(無料)", *map(str, YEN_TICKS)])
    axes.minorticks_off()
    show_better(axes, (0.64, 0.16), (0.42, 0.44))
    axes.axvline(0.8, color=SOFT, linewidth=1, linestyle=(0, (3, 3)))
    figure.tight_layout()
    write_names(figure, axes, known, places)
    return figure


def floor_of(stats, key, usual):
    """縦軸の下の端。いつもの値 (比べやすいように固定) より低い点があれば、そこまで下げる。"""
    return min(usual, math.floor((min((stat[key] for stat in stats), default=usual) - 2) / 5) * 5)


def by_time(stats):
    places = [(stat["seconds"], stat["work"]) for stat in stats]
    low = floor_of(stats, "work", 60)
    figure, axes = scatter(stats, places, "速さと図の出来 — 左上ほど、速くてきれい", "1 題の時間 (秒、全部の題の平均)",
                           f"図の出来 (80 点満点、縦軸は {low} 点から)", (low, 84))
    axes.set_xlim(0, max(x for x, _ in places) * 1.25)
    show_better(axes, (0.34, 0.26), (0.12, 0.56))
    figure.tight_layout()
    write_names(figure, axes, stats, places)
    return figure


def losses(stats):
    figure, axes = pyplot.subplots(figsize=(9, 5.6), dpi=130)
    ordered = sorted(stats, key=lambda stat: stat["score"])
    left = [0] * len(ordered)
    for kind, (_, color) in LOSSES.items():
        widths = [stat["loss"][kind] for stat in ordered]
        if not any(widths):
            continue
        axes.barh([s["name"] for s in ordered], widths, left=left, color=color, height=0.56, edgecolor="white", linewidth=2, label=kind)
        for row, (start, width) in enumerate(zip(left, widths)):
            if width >= 0.8:
                axes.text(start + width / 2, row, f"{width:.1f}", ha="center", va="center", fontsize=10.5, color=INK)
        left = [start + width for start, width in zip(left, widths)]
    for row, (end, stat) in enumerate(zip(left, ordered)):
        axes.text(end + 0.2, row, f"{stat['score']:.1f} 点", va="center", fontsize=11, color=INK)
    axes.set_xlim(0, max(left) * 1.15)
    dress(axes, "どこで点を落としたか — 短いほど良い", "落とした点 (100 点からの差、全部の題の平均)", "")
    axes.tick_params(axis="y", labelsize=12, labelcolor=INK)
    axes.xaxis.set_major_locator(MultipleLocator(5))
    axes.grid(axis="x", color=GRID, linewidth=0.8)
    axes.xaxis.labelpad = 34  # 目盛りと軸の名前の間に、良い方向の矢印を入れる
    for at, word, color, size in ((0.03, "良い", GOOD_INK, 15), (0.97, "悪い", SOFT, 13)):
        axes.text(at, UNDER_TICKS, word, transform=axes.transAxes, ha="center", va="center", fontsize=size, color=color)
    axes.annotate("", (0.075, UNDER_TICKS), (0.93, UNDER_TICKS), xycoords="axes fraction", textcoords="axes fraction",
                  arrowprops=ARROW)
    axes.legend(loc="upper right", frameon=False, fontsize=11, labelcolor=INK)
    figure.tight_layout()
    return figure


def use_font():
    font_manager.fontManager.addfont(FONT)
    pyplot.rcParams["font.family"] = font_manager.FontProperties(fname=FONT).get_name()


def draw_graphs(folder, found, ais, names, plans, outside=()):
    """グラフを folder に置き、(ファイル名, 題) の並びを返す。outside はグラフに載せない AI の説明で、図の下に書く。"""
    use_font()
    stats = averages(found, ais, names, plans)
    low, base = floor_of(stats, "score", 80), floor_of(stats, "work", 60)
    figures = (by_cost(stats, "score", "費用と点数 — 左上ほど、安くて点が高い", f"平均点 (100 点満点、縦軸は {low} 点から)", (low, 102)),
               by_cost(stats, "work", "費用と図の出来 — 時間と費用の点を除く", f"図の出来 (80 点満点、縦軸は {base} 点から)", (base, 84)),
               by_time(stats), losses(stats))
    for name, figure in zip(FILES, figures):
        for i, line in enumerate(outside):
            figure.text(0.02, -0.02 - 0.045 * i, f"※ グラフの外: {line}", ha="left", va="top", fontsize=11, color=SOFT)
        figure.savefig(folder / name, bbox_inches="tight", pad_inches=0.12)
        pyplot.close(figure)
    return list(FILES.items())
