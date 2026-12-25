"""続けて直す題。1 枚の図を、短い頼みで 3 回つづけて直させる (1 回 100 点の平均)。

前の回に AI が返した図を、次の頼みに貼って渡す。会話の続け方は AI の CLI ごとに違うので、どの AI でも同じ条件になる形にした。
**見るのは「頼んだ所が変わり、ほかは変わっていないか」。** 正しい答えは、直す前の図から決まる。
"""
import pathlib
import re

from hundred import Case, new_flaws, readable, tidy
from same import Drawing, placed, same_nets, same_parts
from scoring import extract_fence

FIGURES = dict(re.findall(r"^## (\w+)\n+(```.*?^```)", pathlib.Path(__file__).with_name("cases").joinpath("edits.md").read_text(), re.M | re.S))
FULL = {"頼んだ所": 40, "ほかのつながり": 20, "ほかの部品": 10, "置き場所": 10, "読める": 10, "見やすさ": 10}


def set_value(name, value):
    """部品の値を替える。(頼みどおりか, 直す前とくらべる姿, 変わってよい部品)"""
    return lambda before, after: (name in before.parts and after.parts.get(name) == (before.parts[name][0], value), after, {name})


def add_series(name, kinds, beside):
    """直列に入れる。`beside` は、同じ電流が流れる道のピン (この中のどれかの隣なら、どこでもよい)。

    直列なら、両端にほかのピンがあり、取り去って両端をつなぐと、直す前の 1 つのネットに戻る。
    """
    def check(before, after):
        ends = after.around(name)
        plain = after.without(name, joined=True)
        sides = [after.nets[at] - {name} for at in ends]
        cut = frozenset().union(*sides)
        near = any(pin in beside or pin.partition(".")[0] in beside for pin in cut)
        inserted = len(sides) == 2 and all(sides) and cut in before.nets
        return after.parts.get(name, ("",))[0].startswith(kinds) and inserted and near, plain, {name}
    return check


def add_across(name, kind, value, ends):
    """2 か所の間に入れる。`ends` は、直す前の図のピン (`R3`・`GND` など) の組。"""
    def check(before, after):
        nets = [after.nets[at] for at in after.around(name)]
        hit = len(nets) == 2 and any(ends[0] <= a and ends[1] <= b for a, b in (nets, nets[::-1]))
        return after.parts.get(name) == (kind, value) and hit, after.without(name, joined=False), {name}
    return check


ROUNDS = {
    "lamp": (("R1 を 470Ω に変えて", set_value("R1", 470)),
             ("LED と直列にスイッチ SW1 を足して", add_series("SW1", ("switch", "button"), ("R1", "D1", "Q1.EMITTER"))),
             ("R2 を 10kΩ にして", set_value("R2", 10_000))),
    "amp": (("利得を 23 倍にしたい。R3 を 22k に変えて", set_value("R3", 22_000)),
            ("R3 と並列に 100pF のコンデンサー C2 を足して", add_across("C2", "capacitor", 1e-10, ({"R3", "R2"}, {"R3", "OUT"}))),
            ("OUT に 10k の負荷抵抗 R4 をつないで。反対側は GND", add_across("R4", "resistor", 10_000, ({"OUT"}, {"GND"})))),
}


def marks_of(check, before, after, was, now, flaws):
    """1 回ぶんの点。`before` `after` は図の姿、`was` `now` は部品の番地。"""
    done, rest, free = check(before, after)
    nets = same_nets(before, rest)
    parts, wrong = same_parts(before, rest, skip=free)
    stayed = [i for i in was if i not in free]
    still = 1.0 if not stayed else sum(now.get(i) == was[i] for i in stayed) / len(stayed)
    # ほかのつなぎ方が 1 つでも変わったら半分より下げる。小さな変化も、回路としては壊れているため
    points = {"読める": FULL["読める"], "頼んだ所": FULL["頼んだ所"] * done, "ほかのつながり": FULL["ほかのつながり"] * (1 if nets == 1 else nets / 2),
              "ほかの部品": FULL["ほかの部品"] * parts, "置き場所": FULL["置き場所"] * still, "見やすさ": tidy(flaws, FULL["見やすさ"])}
    problems = [*([] if done else ["頼んだ所が直っていない"]), *([] if nets == 1 else ["ほかのつながりが変わった"]), *wrong,
                *([] if still == 1 else [f"動かなくてよい部品を {round((1 - still) * len(stayed))} 個動かした"]), *flaws]
    return {"total": round(sum(points.values()), 1), "parts": points, "problems": problems}


def prompt_of(fence, order):
    return f"tommie-fence の図です。\n\n{fence}\n\n{order}。直した図のフェンスを、全文で返して"


def grade(figure, at):
    def marks(run, before):
        fence = extract_fence(run["answer"])
        if fence is None:
            return {"total": 0, "problems": ["返事にフェンスが無い"], "fence": None}
        ok, netlist, flaws, errors = readable(fence)
        if not ok:
            return {"total": 0, "problems": errors, "fence": None}
        _, old, old_flaws, _ = readable(before)
        return {**marks_of(ROUNDS[figure][at][1], Drawing(before, old), Drawing(fence, netlist), placed(before), placed(fence), new_flaws(flaws, old_flaws)), "fence": fence}
    return marks


CASES = [Case(f"edit-{name}", f"{name} の図を 3 回つづけて直す", tuple(order for order, _ in rounds),
              tuple(grade(name, at) for at in range(len(rounds))), start=FIGURES[name], prompt_of=prompt_of) for name, rounds in ROUNDS.items()]
