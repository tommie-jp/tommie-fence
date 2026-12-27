#!/usr/bin/env python3
"""fence-mcp の 2 つの版で流した結果を比べ、reports/compare-前-後/ に表とグラフを作る。AI は呼ばない。"""
import argparse
import pathlib

from matplotlib import pyplot
from matplotlib.ticker import MultipleLocator

from graph import ARROW, COLORS, GOOD_INK, INK, SOFT, UNDER_TICKS, dress, floor_of, use_font
from rank import countable, load, mean
from run import HERE, PLANS
from sheet import NAMES, REPORTS

NUMBERS = (1, 2, 3, 4, 5)
BEFORE_COLOR = "#9a9a9a"


def rounds(rows, ai, version, fallback, numbers=NUMBERS):
    """その版で流した回を、題 (既定は 1〜5) がそろった組に分ける。版の記録が無い回は fallback の版と見なす。"""
    mine = [r for r in rows if r["ai"] == ai and r["worked"] and r["versions"].get("fence-mcp", fallback) == version]
    by_number = [[r for r in mine if r["number"] == n] for n in numbers]
    return list(zip(*by_number))


def compare(rows, before, after, numbers=NUMBERS):
    """両方の版で題 (既定は 1〜5) を流した AI ごとの平均。"""
    stats = []
    for ai in NAMES:
        old, new = (rounds(rows, ai, version, before, numbers) for version in (before, after))
        if old and new:
            stats.append({"ai": ai, **{key: {
                "times": len(tries), "each": [mean([r["total"] for r in one]) for one in tries],
                "score": mean([r["total"] for one in tries for r in one]),
                "numbers": [mean([one[i]["total"] for one in tries]) for i in range(len(numbers))],
            } for key, tries in (("before", old), ("after", new))}})
    return sorted(stats, key=lambda s: s["before"]["score"] - s["after"]["score"])


def table(stats, before, after, numbers=NUMBERS):
    lines = ["| AI | 版 | 回数 | " + " | ".join(f"題 {n}" for n in numbers) + " | 平均 (80 点満点) | 差 |",
             "| --- |" + " --- |" * (len(numbers) + 4)]
    for stat in stats:
        for key, version in (("before", before), ("after", after)):
            one = stat[key]
            change = f"{one['score'] - stat['before']['score']:+.1f}" if key == "after" else "—"
            lines.append(f"| {NAMES[stat['ai']]} | {version} | {one['times']} | " + " | ".join(f"{p:.0f}" for p in one["numbers"])
                         + f" | {one['score']:.1f} | {change} |")
    return "\n".join(lines)


def tries_text(stat):
    old, new = stat["before"]["times"], stat["after"]["times"]
    return f"{old} 回ずつ" if old == new else f"前 {old} 回、後 {new} 回"


def draw(stats, before, after):
    """版ごとの平均を大きい点、1 回ごと (題の平均) を小さい点で描く。"""
    use_font()
    figure, axes = pyplot.subplots(figsize=(9, 4.6), dpi=130)
    ordered = sorted(stats, key=lambda stat: stat["after"]["score"])  # 点の高いほうを上に
    for row, stat in enumerate(ordered):
        for key, height, color in (("before", row + 0.16, BEFORE_COLOR), ("after", row - 0.16, COLORS["有料"])):
            one = stat[key]
            axes.scatter(one["each"], [height] * one["times"], s=34, color=color, alpha=0.45, linewidth=0, zorder=2)
            axes.scatter(one["score"], height, s=150, color=color, edgecolor="white", linewidth=1.5, zorder=3)
            change = f" ({one['score'] - stat['before']['score']:+.1f})" if key == "after" else ""
            axes.text(max(one["each"]) + 0.5, height, f"{one['score']:.1f}{change}", va="center", fontsize=12, color=INK)
    for color, version, word in ((BEFORE_COLOR, before, "前"), (COLORS["有料"], after, "後")):
        axes.scatter([], [], s=110, color=color, label=f"{word} ({version})")
    names = [f"{NAMES[s['ai']]}\n{PLANS[s['ai']]}・{tries_text(s)}" for s in ordered]
    axes.set_yticks(range(len(stats)), names)
    axes.set_ylim(-0.6, len(stats) - 0.4)
    axes.set_xlim(floor_of([stat[key] for stat in stats for key in ("before", "after")], "score", 60), 84)
    axes.xaxis.set_major_locator(MultipleLocator(5))
    dress(axes, "MCP を更新した前と後の点数", "図の出来 (80 点満点)。大きい点が平均、小さい点が 1 回ごと", "")
    axes.tick_params(axis="y", labelsize=12, labelcolor=INK)
    axes.grid(axis="x", color="#e3e3e3", linewidth=0.8)
    axes.xaxis.labelpad = 42
    under = UNDER_TICKS * 5.6 / 4.6 - 0.015
    for at, word, color, size in ((0.97, "良い", GOOD_INK, 15), (0.03, "悪い", SOFT, 13)):
        axes.text(at, under, word, transform=axes.transAxes, ha="center", va="center", fontsize=size, color=color)
    axes.annotate("", (0.925, under), (0.07, under), xycoords="axes fraction", textcoords="axes fraction", arrowprops=ARROW)
    axes.legend(loc="lower right", bbox_to_anchor=(1, 1), ncols=2, frameon=False, fontsize=11, labelcolor=INK)
    figure.tight_layout()
    return figure


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", help="前の版 (例: 0.13.0)")
    parser.add_argument("after", help="後の版 (例: 0.14.1)")
    parser.add_argument("--results", nargs="+", type=pathlib.Path, default=[HERE / "results", HERE / "results" / "again"],
                        help="結果のフォルダー。results/again/ には、公開の表に入れない 2 回目以降を置く")
    parser.add_argument("--prompts", default=",".join(map(str, NUMBERS)), help="比べる題 (例: ブレッドボードの 11,15,22)")
    args = parser.parse_args()
    numbers = tuple(int(n) for n in args.prompts.split(","))
    rows = countable([row for folder in args.results for row in load(folder)])
    stats = compare(rows, args.before, args.after, numbers)
    if not stats:
        parser.error(f"両方の版で題 {args.prompts} を流した AI が無い")
    suffix = "" if numbers == NUMBERS else "-" + "-".join(map(str, numbers))
    folder = REPORTS / f"compare-{args.before}-{args.after}{suffix}"
    folder.mkdir(parents=True, exist_ok=True)
    figure = draw(stats, args.before, args.after)
    figure.savefig(folder / "graph-update.png", bbox_inches="tight", pad_inches=0.12)
    pyplot.close(figure)
    print(table(stats, args.before, args.after, numbers), folder, sep="\n")


if __name__ == "__main__":
    main()
