"""2 枚の図の、部品とつなぎ方をくらべる (AI も MCP も呼ばない部分)。直す題と写す題の採点が使う。

ピンが 2 本で向きの無い部品 (抵抗など) は、1 番と 2 番を入れ替えて書いても同じとする。
電源と GND の記号は、何個置いても、どんな名前でも、同じ物とする。
"""
import collections
import re

from scoring import ohms, parts_of
from symbols import native

TWO_WAY = ("resistor", "capacitor", "inductor", "switch", "button", "crystal", "thermistor", "photoresistor", "speaker", "mic", "fuse")
SCALES = {"p": 1e-12, "n": 1e-9, "u": 1e-6, "µ": 1e-6, "μ": 1e-6, "m": 1e-3}

TURNS = ("+up", "+down", "mirror", "r90", "r180", "r270")  # 値と同じ所に書く、向きの語


FIELD = r"(?:^|[\s{,])%s:\s*[\"'\[]?([^\"'\]}\n]+)"


def flat(fence):
    """`U1: {type: device, at: "5,5", …}` と、それを行に分けた書き方を、ほかの部品と同じ 1 行の書き方に直す。"""
    def line(m):
        told = {key: found[1].strip() for key in ("type", "at", "model", "label") if (found := re.search(FIELD % key, m[2], re.M))}
        at = "".join(told.get("at", "").split())
        spot = re.match(r"-?[\d.]+,-?[\d.]+", at)
        name = re.split(r",\s*\w+:", told.get("model") or told.get("label", ""))[0]
        return f"{m[1]}: {re.split(r'[,\s]', told['type'])[0]} {spot[0] if spot else ''} {name}\n" if "type" in told else m[0]
    fence = re.sub(r"^([ \t]+[\w-]+):[ \t]*(\{[^\n]*\})[ \t]*\n", line, fence, flags=re.M)
    return re.sub(r"^([ \t]{1,4}[\w-]+):[ \t]*\n((?:[ \t]{3,}(?!- )[^\n]*\n)+)", line, fence, flags=re.M)


def is_two_way(kind):
    return kind.startswith(TWO_WAY)


def symbol_of(kind):
    """電源と GND の記号の、そろえた名前。ほかの部品は None。"""
    return {"ground": "GND", "vcc": "VCC", "vee": "VEE"}.get(kind)


def amount(kind, rest):
    """値を数にする。読めなければ、番地を外した最初の語 (型番や色)。どちらも無ければ None。"""
    if kind == "port":
        return None  # 端子の後ろの語は、字の置き場や表示の名前
    if kind == "resistor":
        return ohms(rest)
    words = [re.sub(r"(?i)(ohms?|Ω)$", "", w) for w in rest.split() if not re.fullmatch(r"-?[\d.]+,-?[\d.]+", w) and "=" not in w and w not in TURNS]
    if not words:
        return None
    between = re.fullmatch(r"(\d+)([pnuµμmRV])(\d+)", words[0])  # 6V2・4u7 のように、小数点の所に書く単位
    words[0] = words[0] if between is None else f"{between[1]}.{between[3]}{between[2].strip('RV')}"
    found = re.fullmatch(r"\+?(\d+(?:\.\d+)?)([pnuµμm]?)[FHV]?", words[0])
    return float(f"{float(found[1]) * SCALES.get(found[2], 1):.6g}") if found else words[0].upper()


def placed(fence):
    """ID → 番地の並び。"""
    return {i: tuple(re.findall(r"-?[\d.]+,-?[\d.]+", rest)) for i, kind, rest in parts_of(fence) if symbol_of(kind) is None}


class Drawing:
    """1 枚の図の、くらべるための姿。"""

    def __init__(self, fence, netlist):
        read = [(i, *native(kind, rest)) for i, kind, rest in parts_of(flat(fence))]
        rows, self.legs = [row[:3] for row in read], {i: legs for i, _, _, legs in read}
        self.symbols = {i: symbol_of(kind) for i, kind, _ in rows if symbol_of(kind)}
        self.parts = {i: (kind, amount(kind, rest)) for i, kind, rest in rows if symbol_of(kind) is None}
        # 電源の記号は、名前でなく電圧をくらべる。同じ電圧の記号は 1 つと数える
        volts = sorted({amount(kind, rest) for _, kind, rest in rows if symbol_of(kind) in ("VCC", "VEE")}, key=str)
        self.parts = {**self.parts, **({"電源": ("vcc", tuple(volts))} if volts else {})}
        self.nets = [frozenset(self._pin(ref) for ref in net["refs"]) for net in netlist]

    def two_ways(self):
        return {i for i, (kind, _) in self.parts.items() if is_two_way(kind)}

    def _pin(self, ref):
        name = ref.partition(".")[0]
        if name in self.symbols:
            return self.symbols[name]
        kind = self.parts.get(name, ("", None))[0]
        return name if is_two_way(kind) else f"{name}.{self._leg(name, ref.partition('.')[2].upper())}" if "." in ref else name

    def _leg(self, name, leg):
        return self.legs.get(name, {}).get(leg, leg)

    def keys(self, plain=()):
        """ネットの集まり。1 本だけのネットは、つながっていないのと同じなので入れない。`plain` の部品は、ピンの向きを見ない。"""
        nets = (frozenset(p.partition(".")[0] if p.partition(".")[0] in plain else p for p in net) for net in self.nets)
        return collections.Counter(net for net in nets if len(net) > 1)

    def around(self, name):
        """部品のピンがあるネットの番号。"""
        return [at for at, net in enumerate(self.nets) if any(pin.partition(".")[0] == name for pin in net)]

    def without(self, name, joined):
        """部品を取り去った姿。`joined` なら、その 2 つのピンの先を 1 つにつなぐ (直列に入れた物を外す)。"""
        ends = self.around(name)
        nets = [net - {p for p in net if p.partition(".")[0] == name} for net in self.nets]
        if joined and len(ends) == 2:
            nets = [net for at, net in enumerate(nets) if at not in ends] + [nets[ends[0]] | nets[ends[1]]]
        copy = object.__new__(Drawing)
        copy.symbols, copy.nets = self.symbols, nets
        copy.parts = {i: value for i, value in self.parts.items() if i != name}
        return copy


def share(want, got):
    """同じ物の割合 (0〜1)。足りない物も余った物も引く。"""
    most = max(sum(want.values()), sum(got.values()))
    return 1.0 if most == 0 else sum((want & got).values()) / most


def same_nets(a, b):
    """同じネットの割合。電解コンデンサーを普通のコンデンサーで描いた図は、部品の種類で引くので、ピンの向きではもう引かない。"""
    plain = a.two_ways() | b.two_ways()
    return share(a.keys(plain), b.keys(plain))


def same_parts(a, b, skip=()):
    """(種類と値がどちらも同じ部品の割合, 違う所の言葉)。"""
    names = [i for i in {**a.parts, **b.parts} if i not in skip]
    wrong = [i for i in names if a.parts.get(i) != b.parts.get(i)]
    said = [f"{i} が無い" if i not in b.parts else f"{i} が余分" if i not in a.parts else f"{i} が {b.parts[i]} (正しくは {a.parts[i]})" for i in wrong]
    return (1.0 if not names else 1 - len(wrong) / len(names)), said
