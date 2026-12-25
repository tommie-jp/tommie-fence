#!/usr/bin/env python3
"""100 点満点のベンチマークを流す。題の組は 3 つ: asks (ふつうの頼み方)・edits (続けて直す)・copies (画像を写す)。

使い方: ./hundred.py --set asks --ai copilot              組の題を 1 回ずつ
        ./hundred.py --set asks --ai copilot --only ask-1  名前の頭で絞る
        ./hundred.py --again results/hundred/日時          AI を呼ばずに採点し直す

**AI の利用枠を使う** (Claude Code は有料)。返事は results/hundred/日時/ に残る (追跡しない)。
手順まで書いた題 (run.py。80 点満点) とは決まりが違うので、点をまぜない。
"""
import argparse
import base64
import dataclasses
import importlib
import collections
import json
import pathlib
import re
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

SETS = {"asks": "ふつうの頼み方", "edits": "続けて直す", "copies": "画像を写す"}
WORKERS = 3  # 同時に呼ぶ AI の数。多くすると、混雑で断られる
FLAW = 2     # 見やすさの誤り 1 つで引く点


@dataclasses.dataclass(frozen=True)
class Case:
    """1 題。`asks` が 2 つ以上なら、前の回に返った図を渡して続ける。`image` は見せる図で、フェンスの字なら焼き、ファイルならそのまま見せる。"""
    name: str
    title: str
    asks: tuple
    grade: object
    start: str = None
    prompt_of: object = None
    image: object = None


def tidy(flaws, full):
    return max(0, full - FLAW * len(flaws))


def new_flaws(flaws, old):
    """もとの図に無かった崩れ。広さなどの数は違っても、同じ崩れとみる (ID の数字は残す)。"""
    def words(flaw):
        return re.sub(r"(?<![\w.])\d+(?:\.\d+)?", "0", flaw)
    left, fresh = collections.Counter(map(words, old)), []
    for flaw in flaws:
        if left[words(flaw)] > 0:
            left[words(flaw)] -= 1
        else:
            fresh.append(flaw)
    return fresh


def readable(fence):
    """(読めたか, ネットリスト, 崩れの言葉, エラー)。"""
    from drawing import drawing_flaws
    from run import FLAWS, call_tool
    from scoring import parts_of
    from tracing import circuit_tracing
    found = call_tool("fence_check", {"markdown": fence, "layout": True}).get("structuredContent", {})
    figure = (found.get("figures") or [{}])[0]
    if not found.get("ok"):
        return False, [], [], figure.get("errors") or ["読めないフェンス"]
    layout = found.get("layout", {})
    rows = layout.get("findings", [])
    flaws = [f"図の崩れ {FLAWS.get(w['kind'], w['kind'])}: {w['a']} と {w['b']}" for w in rows]
    # 動かない所のある図では、道具は崩れを件数でしか言わない。減点は同じだけする
    flaws += [] if rows else ["図の崩れ (場所は、動かない所を直してから)"] * layout.get("total", 0)
    parts = parts_of(fence)
    return True, figure["netlist"], flaws + drawing_flaws(fence, parts) + circuit_tracing(fence, parts, figure), []


def _inputs(value):
    """道具に渡した引数を、記録の JSON の中から深さ優先で集める。"""
    if isinstance(value, dict):
        if isinstance(value.get("markdown"), str) or isinstance(value.get("source"), str):
            yield value
        for one in value.values():
            yield from _inputs(one)
    elif isinstance(value, list):
        for one in value:
            yield from _inputs(one)
    elif isinstance(value, str) and value.startswith("{") and ("markdown" in value or "source" in value):
        try:
            yield from _inputs(json.loads(value))
        except ValueError:
            return


def fence_in_log(log, kind):
    """AI が道具に最後に渡した、その種類のフェンス。無ければ None。"""
    from run import json_lines
    from scoring import SPELLINGS, extract_fence
    spellings = SPELLINGS.get(kind, kind).split("|")
    found = None
    for given in _inputs(json_lines(log)):
        if isinstance(given.get("markdown"), str):
            found = extract_fence(given["markdown"], kind) or found
        elif given.get("kind") in spellings:
            found = f"```{kind}\n{given['source'].strip()}\n```"
    return found


def play(case, ask, image=None):
    """1 題を最後まで流す。返すのは回ごとの (頼み, 返事)。図が返らなければ、そこで止める。"""
    from scoring import extract_fence
    rounds, fence = [], case.start
    for text in case.asks:
        run = ask(case.prompt_of(fence, text) if case.prompt_of else text, image)
        rounds.append(run)
        fence = extract_fence(run["answer"]) if case.prompt_of else fence
        if run["code"] != 0 or fence is None and case.prompt_of:
            break
    return rounds


LATE = {"total": 0, "problems": ["時間切れ"], "fence": None}


def timed_out(run):
    return run["code"] != 0 and "秒で打ち切り" in run.get("stderr", "")


def marked(case, rounds):
    """採点の道具が落ちても、ほかの題の点と返事は残す。落ちた題は点なしにして、そう書く。"""
    try:
        return mark(case, rounds)
    except Exception as error:  # noqa: BLE001 - AI の返事しだいで何でも起こる
        return {"total": None, "problems": [f"採点できなかった: {type(error).__name__}: {error}"], "rounds": []}


def mark(case, rounds):
    """題の点。続ける題は回の平均で、止まった後の回は 0 点。

    時間切れは AI の結果なので 0 点。CLI が動かなかった題 (混雑・ログイン切れ) だけを、点なし (None) にする。
    """
    if any(run["code"] != 0 and not timed_out(run) for run in rounds):
        return {"total": None, "problems": ["CLI が動かなかった"], "rounds": []}
    if not case.prompt_of:
        if timed_out(rounds[0]):
            return {**LATE, "rounds": [LATE]}
        return {**(one := case.grade(rounds[0])), "rounds": [one]}
    done, before = [], case.start
    for grade, run in zip(case.grade, rounds):
        done.append(LATE if timed_out(run) else grade(run, before))
        if done[-1]["fence"] is None:
            break
        before = done[-1]["fence"]
    return {"total": round(sum(one["total"] for one in done) / len(case.asks), 1), "rounds": done,
            "problems": [f"{at} 回目: {said}" for at, one in enumerate(done, 1) for said in one["problems"]]}


def baked(image):
    """見せる図の PNG。フェンスの字なら、題も注記も無い図を焼く。"""
    if isinstance(image, pathlib.Path):
        from copies import picture
        return picture(image)
    from run import call_tool
    return base64.b64decode(next(c["data"] for c in call_tool("fence_render", {"markdown": image})["content"] if c["type"] == "image"))


def table(rows):
    lines = [f"{'—' if row['total'] is None else format(row['total'], '.1f'):>6}  {row['ai']}  {row['case']}  {row['title']}"
             + "".join(f"\n          {said}" for said in row["problems"][:6]) for row in rows]
    for ai in dict.fromkeys(row["ai"] for row in rows):
        mine = [row["total"] for row in rows if row["ai"] == ai]
        totals = [total for total in mine if total is not None]
        out = f"。点に入れなかった題 {len(mine) - len(totals)}" if len(mine) > len(totals) else ""
        lines.append(f"**{ai}: {sum(totals) / len(totals):.1f} 点** / 100 ({len(totals)} 題、90 点以上は {sum(t >= 90 for t in totals)} 題、0 点は {sum(t == 0 for t in totals)} 題{out})"
                     if totals else f"{ai}: 1 題も動かなかった")
        # 題の名前の頭 (copy・kicad・photo・hand など) ごとの平均。見かけの違いをくらべる
        kinds = {}
        for row in rows:
            if row["ai"] == ai and row["total"] is not None:
                kinds.setdefault(row["case"].split("-")[0], []).append(row["total"])
        if len(kinds) > 1:
            lines.append("  " + "・".join(f"{kind} {sum(some) / len(some):.1f} ({len(some)} 題)" for kind, some in kinds.items()))
    return "\n".join(lines)


def cases_of(name):
    return importlib.import_module(name).CASES


def again(folder):
    saved = json.loads((folder / "rounds.json").read_text())
    cases = {case.name: case for name in SETS for case in cases_of(name)}
    return [{"ai": one["ai"], "case": one["case"], "title": cases[one["case"]].title, **marked(cases[one["case"]], one["rounds"])} for one in saved]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--set", choices=SETS, default="asks")
    parser.add_argument("--ai", help="カンマ区切り。利用枠を使うので、既定は無い")
    parser.add_argument("--only", help="題の名前の頭 (カンマ区切り)")
    parser.add_argument("--again", type=pathlib.Path, metavar="フォルダー")
    args = parser.parse_args()
    if args.again:
        print(table(again(args.again)))
        return 0
    import run
    ais = (args.ai or "").split(",")
    if set(ais) - set(run.AIS):
        parser.error(f"--ai で名指しします ({', '.join(run.AIS)})")
    if args.set == "copies" and (blind := [ai for ai in ais if not run.can_see(ai)]):
        parser.error(f"画像を添える形を決めていない AI: {', '.join(blind)}")
    starts = tuple((args.only or "").split(","))
    cases = [case for case in cases_of(args.set) if case.name.startswith(starts)]
    if not cases:
        parser.error("当てはまる題がありません")
    jobs = [(ai, case) for case in cases for ai in ais]
    print(f"{SETS[args.set]}: AI を呼ぶのは多くて {sum(len(case.asks) for _, case in jobs)} 回", flush=True)
    out = run.new_folder(run.HERE / "results" / "hundred")
    images = {case.name: baked(case.image) for case in cases if case.image}

    kept, lock = [], threading.Lock()

    def one(job):
        ai, case = job
        rounds = play(case, lambda text, image: run.ask(ai, text, image=image), images.get(case.name))
        for at, got in enumerate(rounds, 1):
            (out / f"{case.name}-{ai}-{at}.log").write_text(got["log"] + "\n--- stderr ---\n" + got["stderr"])
            (out / f"{case.name}-{ai}-{at}.md").write_text(got["answer"])
        # 返事は採点の前に残す。ここから先で落ちても、--again で採点し直せる
        with lock:
            kept.append({"ai": ai, "case": case.name, "rounds": rounds})
            (out / "rounds.json").write_text(json.dumps(kept, ensure_ascii=False))
        row = {"ai": ai, "case": case.name, "title": case.title, **marked(case, rounds)}
        print(f"  {case.name} {ai}: {row['total']}", flush=True)
        return row

    with ThreadPoolExecutor(WORKERS) as pool:
        rows = list(pool.map(one, jobs))
    (out / "summary.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1))
    print(table(rows), out, sep="\n")
    return 0


if __name__ == "__main__":
    # 題の組は `from hundred import …` で読む。直に動かしたときの __main__ と 2 つに分かれないようにする
    sys.modules["hundred"] = sys.modules["__main__"]
    sys.exit(main())
