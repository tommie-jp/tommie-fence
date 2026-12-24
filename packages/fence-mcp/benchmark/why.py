#!/usr/bin/env python3
"""ある版の MCP で流した回を、減点の理由と一緒に 1 行ずつ並べる。MCP のどこを直すかを決めるのに使う。AI は呼ばない。

使い方: ./why.py 0.18.2-r1                         その版の全部の回
        ./why.py 0.18.2-r1 --ai codex --prompts 16  AI と題を絞る
        ./why.py 0.18.2-r1 --below                  目標に届かない回だけ

目標は題ごとに 72 点 (80 点満点の 9 割)。--goal で変えられる。目標に届かない回があれば 1 で終わる。
点は今の決まりで付け直す。返事と AI のやり取りは、行の終わりに出る results/ の .md と .log にある。
"""
import argparse
import sys

from rank import GROUPS, load

GOAL = 72


def wanted(version, ais, numbers):
    """記録の行を、採点する前にふるい分ける条件。"""
    return lambda row: ((row.get("versions") or {}).get("fence-mcp") == version
                        and (not ais or row["ai"] in ais) and (not numbers or row["number"] in numbers))


def lines_of(rows, goal):
    lines = []
    for row in rows:
        total = row["total"]
        result = row["result"] or {"problems": ["CLI が動かなかった"], "warnings": []}
        reasons = [*result["problems"], *(result.get("warnings") or [])]
        mark = "" if is_enough(row, goal) else f" ★{goal} 点未満"
        lines.append(f"題 {row['number']} {row['ai']}: {'採点できず' if total is None else f'{total} 点'}{mark} {row['seconds']} 秒 — "
                     f"{' / '.join(reasons) or '減点なし'} [{row['stem'].parent.name}/{row['stem'].name}]")
    return lines


def is_enough(row, goal):
    return row["total"] is not None and row["total"] >= goal


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("version", help="fence-mcp の版か、snapshot.py の札")
    parser.add_argument("--ai", help="カンマ区切り")
    which = parser.add_mutually_exclusive_group()
    which.add_argument("--prompts", help="題 (カンマ区切り)")
    which.add_argument("--set", choices=GROUPS, help="題の組 (--prompts の代わり)")
    parser.add_argument("--goal", type=int, default=GOAL, help=f"目標の点 (既定 {GOAL})")
    parser.add_argument("--below", action="store_true", help="目標に届かない回だけを出す")
    args = parser.parse_args()
    ais, numbers = set((args.ai or "").split(",")) - {""}, {int(n) for n in (args.prompts or "").split(",") if n} | set(GROUPS[args.set] if args.set else ())
    rows = sorted(load(keep=wanted(args.version, ais, numbers)), key=lambda row: (row["number"], row["ai"], row["stem"].parent.name))
    if not rows:
        sys.exit(f"版 {args.version} の結果がありません")
    below = [row for row in rows if not is_enough(row, args.goal)]
    print(*lines_of(below if args.below else rows, args.goal), sep="\n")
    print(f"{len(rows)} 回のうち、{args.goal} 点以上は {len(rows) - len(below)} 回")
    return int(bool(below))


if __name__ == "__main__":
    sys.exit(main())
