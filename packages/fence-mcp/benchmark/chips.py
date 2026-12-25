"""IC の描き方の違いをならす (写す題の採点が使う。AI も MCP も呼ばない部分)。

同じ IC を、働きの並び (ic)・DIP の姿 (dip8)・KiCad の記号 (kicad)・三角 (opamp) のどれで写しても、同じ点にする。
ピンは名前でなくピン番号で、種類は型番の芯の字で比べる。
"""
import re

from same import Drawing

PINS = {
    "555": {"GND": 1, "TRIG": 2, "TR": 2, "OUT": 3, "Q": 3, "RESET": 4, "RST": 4, "CONT": 5, "CV": 5, "CTRL": 5, "THRES": 6, "THR": 6, "DISCH": 7, "DIS": 7, "VCC": 8},
    "358": {"OUT1": 1, "IN1-": 2, "IN1+": 3, "V-": 4, "IN2+": 5, "IN2-": 6, "OUT2": 7, "V+": 8},
    "386": {"GAIN1": 1, "-INPUT": 2, "-": 2, "+INPUT": 3, "+": 3, "GND": 4, "VOUT": 5, "OUT": 5, "VS": 6, "V+": 6, "BYPASS": 7, "GAIN8": 8},
    "7809": {"IN": 1, "VIN": 1, "GND": 2, "OUT": 3, "VOUT": 3},
}
UNITS = {"A": {"OUT": 1, "-": 2, "+": 3}, "B": {"OUT": 7, "-": 6, "+": 5}}  # 2 個入りのオペアンプの三角。U1A・U1B と書く
UNSEEN = {"358": (4, 8)}  # 三角の図には電源のピンが出ない。DIP で写してつないであっても、比べない


def core_of(kind, value):
    """型番の芯の字。IC でない部品と、知らない型番は None。"""
    if kind not in ("ic", "kicad", "regulator", "opamp", "device") and not re.match(r"(dip|sip)\d", kind):
        return None
    told = f"{value:g}" if isinstance(value, float) else str(value)
    return next((core for core in PINS if core in told), None)


def leveled(drawing):
    """IC のピンを番号に、種類を芯の字にそろえた姿。知らない IC と、ほかの部品は、そのまま。"""
    cores = {i: core_of(kind, value) for i, (kind, value) in drawing.parts.items()}
    # KiCad の LM358 は 3 つに分かれ、C が電源
    units = {i for i, (kind, _) in drawing.parts.items() if len(i) > 1 and (kind == "opamp" and i[-1] in UNITS or kind == "kicad" and cores[i] == "358" and i[-1] in "ABC")}

    def pin(name):
        part, dot, leg = name.partition(".")
        if drawing.parts.get(part, ("",))[0].startswith("potentiometer"):
            return name if leg == "WIPER" else part  # 両端は、回して描けば入れ替わる
        core, leg = cores.get(part), leg.removeprefix("PIN ")
        if part in units:
            number = UNITS.get(part[-1], {}).get(leg) or PINS["358"].get(leg, leg)
            return None if str(number) in map(str, UNSEEN["358"]) else f"{part[:-1]}.{number}"
        if core is None or not dot:
            return name
        number = PINS[core].get(leg, leg)
        return None if number in UNSEEN.get(core, ()) or leg in map(str, UNSEEN.get(core, ())) else f"{part}.{number}"

    parts = {i: ("IC", cores[i]) if cores[i] else told for i, told in drawing.parts.items() if i not in units}
    for name in {i[:-1] for i in units}:
        mine = sorted(i for i in units if i[:-1] == name and i[-1] in UNITS)
        told = {cores[i] or "型番なし" for i in mine}
        both = "" if len(mine) == len(UNITS) else f" ({mine[0][-1] if mine else '電源'} だけ)"
        parts[name] = ("IC", "・".join(sorted(told)) + both)
    copy = object.__new__(Drawing)
    copy.symbols, copy.parts = drawing.symbols, parts
    copy.nets = [frozenset(p for p in map(pin, net) if p) for net in drawing.nets]
    return copy
