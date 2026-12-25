#!/usr/bin/env python3
"""results/ にたまった返事を今の決まりで採点し直し、AI ごとの点数を表にする。AI は呼ばない。"""
import argparse
import json
import pathlib
from concurrent.futures import ThreadPoolExecutor

from run import HERE, PLANS, cost_of, model_of, score, yen_text

WORKERS = 8  # 同時に採点する数
LEVELS = {"入門": (1, 2, 3), "初級": (4, 5), "ほかの図": (11, 12, 13, 14), "難しい題": (6, 7, 8, 15, 16, 21, 22, 23),
          "回路図を回す題": (31, 33, 35, 36, 38, 47, 48, 49, 50), "新しい図": range(41, 47)}
# 表とページを分ける組。題の数も減点の決まりも違うので、点を混ぜない
SETS = {"circuit": range(1, 6), "figures": range(11, 15), "hard": LEVELS["難しい題"], "simulate": LEVELS["回路図を回す題"],
        "new": LEVELS["新しい図"]}
# 流す・ページにする組。基板図の題は、上の 2 つの組にまたがる
GROUPS = {**SETS, "boards": (11, 12, 15, 16, 22)}
GROUPS = {**GROUPS, "all": sorted({number for one in GROUPS.values() for number in one})}


def load(results=HERE / "results", keep=lambda row: True):
    """たまった結果の並び。動いた回は今の決まりで採点し直す。keep で、採点する前に記録の行をふるい分ける。"""
    found = [(path, row) for path in sorted(results.glob("*/summary.json")) for row in json.loads(path.read_text()) if keep(row)]
    with ThreadPoolExecutor(WORKERS) as pool:
        return list(pool.map(lambda one: _scored(*one), found))


def _scored(path, row):
    stem = pathlib.Path(path.parent, f"{row['number']}-{row['ai']}")
    worked = row["verdict"] != "動かず"
    log = stem.with_suffix(".log").read_text()
    yen = cost_of(row["ai"], log)
    timed_out = not worked and any("秒で打ち切り" in problem for problem in row["problems"])
    result = score(row["number"], {"answer": stem.with_suffix(".md").read_text(), "code": 0, "stderr": "",
                                   "seconds": row["seconds"], "yen": yen}) if worked else None
    return {"ai": row["ai"], "model": model_of(row["ai"], log), "number": row["number"], "seconds": row["seconds"], "yen": yen, "stem": stem,
            "versions": row.get("versions") or {},
            "worked": worked, "timed_out": timed_out, "result": result, "total": result["points"]["total"] if worked else 0}


def countable(rows):
    """点に数える回。時間切れは AI の結果なので、いつも 0 点で数える。

    CLI が動かなかった回 (混雑・ログイン切れ) は、その AI が一度も動いていないときだけ 0 点として残す。
    """
    alive = {r["ai"] for r in rows if r["worked"]}
    return [r for r in rows if r["total"] is not None and (r["worked"] or r["timed_out"] or r["ai"] not in alive)]


def mean(values):
    return sum(values) / len(values) if values else None


def table(rows):
    """(見出し, 行の並び)。一度も動いていない AI は、どの題も 0 点。"""
    numbers = sorted({r["number"] for r in rows})
    levels = {name: ns for name, ns in LEVELS.items() if set(ns) & set(numbers)}
    lines = []
    for ai in dict.fromkeys(r["ai"] for r in rows):
        mine = [r for r in rows if r["ai"] == ai]
        dead = not any(r["worked"] for r in mine)
        marks = {n: 0 if dead else mean([r["total"] for r in mine if r["number"] == n]) for n in numbers}
        # 全部の題を流した段だけ平均を出す (一部だけの平均は、ほかの AI と比べられない)
        means = [mean([marks[n] for n in ns]) if all(marks.get(n) is not None for n in ns) else None
                 for ns in levels.values()]
        seconds = None if dead else mean([r["seconds"] for r in mine])
        costs = [r["yen"] for r in mine if r["worked"]]
        yen = None if dead or None in costs else mean(costs)
        lines.append((ai, [*marks.values(), *means, seconds, yen], sum(r["worked"] for r in mine)))
    head = [f"題 {n}" for n in numbers] + [f"{name}の平均" for name in levels] + ["平均の秒数", "平均の費用 (円)", "動いた回数"]
    first = len(numbers)
    return head, sorted(lines, key=lambda line: (-(line[1][first] or 0), line[0]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--detail", action="store_true", help="1 回ずつの内訳も出す")
    parser.add_argument("--set", choices=GROUPS, default="circuit", help="題の組。既定は回路図")
    parser.add_argument("--nosim", action="store_true", help="fence_simulate を渡さずに流した結果を見る")
    args = parser.parse_args()
    rows = countable([r for r in load(HERE / "results" / "nosim" if args.nosim else HERE / "results") if r["number"] in GROUPS[args.set]])
    if args.detail:
        for r in rows:
            if r["worked"]:
                notes = [*r["result"]["problems"], *r["result"].get("warnings", [])]
                print(r["number"], r["ai"], f"{r['seconds']} 秒", f"{yen_text(r['yen'])}", r["result"]["points"], *notes, sep=" / ")
            else:
                print(r["number"], r["ai"], "時間切れ" if r["timed_out"] else "動かず", sep=" / ")
    head, lines = table(rows)
    models = {ai: sorted({r["model"] for r in rows if r["ai"] == ai and r["model"]}) for ai, _, _ in lines}
    print("| AI | 料金 | モデル | " + " | ".join(head) + " |\n| --- | --- | --- |" + " --- |" * len(head))
    for ai, cells, count in lines:
        print(f"| {ai} | {PLANS[ai]} | {'・'.join(models[ai]) or '—'} | " + " | ".join("—" if c is None else f"{c:.0f}" for c in cells[:-1])
              + " | " + ("—" if cells[-1] is None else f"{cells[-1]:.1f}") + f" | {count} |")


if __name__ == "__main__":
    main()
