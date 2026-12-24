#!/usr/bin/env python3
"""複数の AI に、同じ題を何組も同時に流す。中では run.py を AI と組ごとに 1 つずつ動かす。

使い方: ./many.py --server 0.18.2-r1 --ai claude,copilot,codex --prompts 11,12,15,16,22 --sets 2

答えは毎回変わるので、直しの効き目は 2 組以上で見る。**各アカウントの利用枠を、組の数だけ使う** (Claude Code は有料)。
同時に流すほど 1 題の秒数は延びるので、時間を比べるときは --sets 1 で AI も 1 つずつ流す。
Ctrl-C で全部止まる。終わった題の結果は results/ に残る。
"""
import argparse
import os
import pathlib
import subprocess
import sys
import threading
import time

from rank import GROUPS
from run import AIS, SERVER as BUILT
from snapshot import SERVER, SNAPSHOTS, tag_problem

HERE = pathlib.Path(__file__).resolve().parent
START_GAP_SEC = 1.2  # 始まりをずらす。結果のフォルダーの名前は秒まで


def server_of_tag(tag, snapshots=SNAPSHOTS):
    """札の付いたサーバーの場所。無ければ、AI を呼ぶ前に止まる。"""
    problem = tag_problem(tag)
    if problem:
        sys.exit(problem)
    server = snapshots / tag / SERVER
    if not server.exists():
        sys.exit(f"札 {tag} がありません。先に ./snapshot.py {tag} で作ります (一覧は ./snapshot.py --list)")
    return server


def commands(ais, prompts, sets):
    """(見出し, コマンド) の並び。1 組目を全部の AI で始めてから、2 組目を始める。"""
    return [(f"{ai} {count} 組目", [sys.executable, "-u", str(HERE / "run.py"), "--ai", ai, "--prompts", prompts])
            for count in range(1, sets + 1) for ai in ais]


def relay(name, process):
    """run.py の出した行に、AI と組の見出しを付けて出す。"""
    for line in process.stdout:
        print(f"{name}: {line.rstrip()}", flush=True)


def run_all(found, env):
    """全部を同時に動かして、終わりを待つ。返すのは、最後まで動かなかった物の見出し。"""
    running = []
    try:
        for name, command in found:
            process = subprocess.Popen(command, cwd=HERE, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            thread = threading.Thread(target=relay, args=(name, process), daemon=True)
            thread.start()
            running.append((name, process, thread))
            time.sleep(START_GAP_SEC)
        for _, process, thread in running:
            process.wait()
            thread.join()
    finally:
        for _, process, _ in running:
            if process.poll() is None:
                process.terminate()
    # run.py は、不合格の題があるだけでも 1 で終わる。それより大きい数と、信号で止まった物を失敗と見る。
    return [name for name, process, _ in running if process.returncode not in (0, 1)]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--server", metavar="札", help="snapshot.py で付けた札。省くと dist/ の今の組み立て")
    parser.add_argument("--ai", default="copilot,codex", help="|".join(AIS))
    which = parser.add_mutually_exclusive_group()
    which.add_argument("--prompts", default="1,2,3", help="題 (カンマ区切り)")
    which.add_argument("--set", choices=GROUPS, help="題の組 (--prompts の代わり)")
    parser.add_argument("--sets", type=int, default=2, help="何組流すか (既定 2)")
    args = parser.parse_args()
    ais = args.ai.split(",")
    if set(ais) - set(AIS) or args.sets < 1:
        parser.error(f"AI は {', '.join(AIS)} から選び、組は 1 以上にします")
    server = server_of_tag(args.server) if args.server else BUILT
    prompts = ",".join(map(str, GROUPS[args.set])) if args.set else args.prompts
    count = len(prompts.split(","))
    print(f"題 {prompts} を流します。AI を呼ぶのは {count} 題 × {len(ais)} AI × {args.sets} 組 = {count * len(ais) * args.sets} 回", flush=True)
    failed = run_all(commands(ais, prompts, args.sets), {**os.environ, "FENCE_MCP_SERVER": str(server)})
    if failed:
        sys.exit(f"動かなかった物: {'、'.join(failed)}")
    if args.server:
        print(f"減点の理由は ./why.py {args.server}")


if __name__ == "__main__":
    main()
