#!/usr/bin/env python3
"""手元の fence-mcp を組み立て、版の札を付けて残す。MCP を直すたびに札を変えて流し、compare.py で比べる。AI は呼ばない。

使い方: ./snapshot.py 0.18.2-r1     組み立てて、その札で残す
        ./snapshot.py --list        残してある札を並べる

残す場所は node_modules/.cache/bench/<札>/ (追跡しない)。札は、図・表・結果の記録に MCP の版として出る。
"""
import argparse
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

PACKAGE = pathlib.Path(__file__).resolve().parent.parent
SNAPSHOTS = PACKAGE / "node_modules/.cache/bench"
SERVER = "dist/server.cjs"


def tag_problem(tag):
    """札はフォルダーの名前と版の字になるので、英数字と . _ - だけ。"""
    return None if re.fullmatch(r"\w[\w.-]*", tag, re.ASCII) else f"札は英数字で始め、英数字と . _ - だけで書きます: {tag!r}"


def new_target(snapshots, tag):
    target = snapshots / tag
    if target.exists():
        sys.exit(f"札 {tag} はもうあります (結果を版で見分けるため、上書きしません): {target}")
    return target


def copy_with_tag(package, snapshots, tag):
    """組み立てた物を写し、版の字を札に書き替える。元の組み立ては変えない。返すのはサーバーの場所。"""
    target = new_target(snapshots, tag)
    about = json.loads((package / "package.json").read_text())
    code = (package / SERVER).read_text()
    old, new = f'"{about["version"]}"', f'"{tag}"'
    if old not in code:
        sys.exit(f"組み立てたサーバーに版 {about['version']} の字が見つかりません。組み立て直してください")
    shutil.copytree(package / "dist", target / "dist")
    (target / SERVER).write_text(code.replace(old, new))
    (target / "package.json").write_text(json.dumps({**about, "version": tag}, ensure_ascii=False, indent=2) + "\n")
    return target / SERVER


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("tag", nargs="?", help="版の札 (例: 0.18.2-r1)")
    parser.add_argument("--list", action="store_true", help="残してある札を並べる")
    args = parser.parse_args()
    if args.list:
        print(*sorted((path.name for path in SNAPSHOTS.glob("*") if (path / SERVER).exists()), key=lambda tag: (SNAPSHOTS / tag).stat().st_mtime), sep="\n")
        return
    problem = "札を書きます (例: ./snapshot.py 0.18.2-r1)" if args.tag is None else tag_problem(args.tag)
    if problem:
        parser.error(problem)
    new_target(SNAPSHOTS, args.tag)  # 組み立てる前に分かることは、先に言う
    # ふつうの組み立ては package.json の版を 1 つ上げる。測るだけなので上げない。
    built = subprocess.run(["node", "esbuild.mjs"], cwd=PACKAGE, env={**os.environ, "FENCE_MCP_NO_BUMP": "1"}, capture_output=True, text=True)
    if built.returncode:
        sys.exit(f"組み立てに失敗しました:\n{built.stderr}")
    print(copy_with_tag(PACKAGE, SNAPSHOTS, args.tag))


if __name__ == "__main__":
    main()
