"""結線 (fence_check の netlist) がお題どおりかを見る。見た目や番地は見ない。"""
from scoring import SUPPLIES


def nets_of(netlist):
    return {ref: net["name"] for net in netlist for ref in net["refs"]}


def supply_and_ground(parts, nets):
    plus, ground = set(), set()
    for name, kind, _ in parts:
        if kind.startswith("ground") or kind == "gnd":
            ground.add(nets.get(name))
        elif kind.startswith(SUPPLIES):
            plus.add(nets.get(name) or nets.get(f"{name}.1"))
            ground.add(nets.get(f"{name}.2"))
    return plus - {None}, ground - {None}


def led_paths(parts, nets, at, goals, used=(), walls=frozenset()):
    """at から goals まで、2 端子の部品を通る道の全部。LED は 1 → 2 の向きだけ通す。walls の網は通り抜けない。"""
    if at in goals:
        return [used]
    found = []
    for name, kind, _ in parts:
        a, b = nets.get(f"{name}.1"), nets.get(f"{name}.2")
        if name in used or kind.startswith(SUPPLIES) or None in (a, b) or a == b:
            continue
        for start, end in ((a, b),) if kind == "led" else ((a, b), (b, a)):
            if start == at and (end in goals or end not in walls):
                found += led_paths(parts, nets, end, goals, (*used, name), walls)
    return found


def _led_problems(parts, nets, with_switch):
    plus, ground = supply_and_ground(parts, nets)
    if not plus or not ground:
        return ["電源か GND が見つからない"]
    kinds = {name: kind for name, kind, _ in parts}
    paths = [p for start in plus for p in led_paths(parts, nets, start, ground)]
    problems, resistors = [], []
    for led in (name for name, kind in kinds.items() if kind == "led"):
        mine = [p for p in paths if led in p]
        own = {n for p in mine for n in p if kinds[n] == "resistor"}
        if not mine:
            problems.append(f"{led} に電流が流れる道が無い (向きか配線の誤り)")
        elif any(not any(kinds[n] == "resistor" for n in p) for p in mine):
            problems.append(f"{led} に直列の抵抗が無い")
        elif with_switch and any(not any("switch" in kinds[n] for n in p) for p in mine):
            problems.append(f"{led} がスイッチを通っていない")
        elif own & set(resistors):
            problems.append(f"{led} の抵抗がほかの LED と共用")
        resistors += own
    return problems


def _filter_problems(parts, nets):
    _, ground = supply_and_ground(parts, nets)
    names = {name.upper(): net for name, net in nets.items()}
    source, out = names.get("IN"), names.get("OUT")
    if None in (source, out) or not ground:
        return ["IN・OUT・GND のどれかが見つからない"]
    ends = {kind: {nets.get(f"{name}.1"), nets.get(f"{name}.2")} for name, kind, _ in parts}
    return [message for ok, message in (
        (ends.get("resistor") == {source, out}, "抵抗が IN と OUT の間に無い"),
        (any(ends.get("capacitor") == {out, g} for g in ground), "コンデンサーが OUT と GND の間に無い"),
    ) if not ok]


def check_wiring(number, parts, netlist):
    """結線の誤りの並び。決まりの無い題は None。"""
    nets = nets_of(netlist)
    if number in (1, 2):
        if not any(kind == "led" for _, kind, _ in parts):
            return ["LED が無い"]
        return _led_problems(parts, nets, with_switch=number == 2)
    return _filter_problems(parts, nets) if number == 3 else None
