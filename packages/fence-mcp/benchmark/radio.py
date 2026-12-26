"""題 6 (ゲルマラジオ) と題 8 (LM386 のラジオ) の採点。(値の誤り, つなぎ方の誤り) を返す。"""
import re

from scoring import SUPPLIES
from wiring import nets_of, supply_and_ground

GERMANIUM = re.compile(r"1N34|1N60|1N270|1K60|1K188|OA\d+|SD46|ゲルマ|Ge\b", re.I)
AERIAL_NAME = re.compile(r"ANT(ENNA)?\d*|AE(RIAL)?\d*|アンテナ", re.I)
BAR_ANTENNA = re.compile(r"アンテナ|antenna|ferrite|フェライト", re.I)
LOW_OHMS = re.compile(r"(?<![\d.,])\d{1,2}(\s*(Ω|ohm))?\s*$", re.I)  # 8Ω などのスピーカー。イヤホンは絵が同じなので、値で見分ける
LABELS = re.compile(r"\s[liv](?:\^|_|<|>)*=.*$")  # 値の後ろの l= i= v= (名札と矢印)
EIGHT_OHMS = re.compile(r"(?<![\d.])8(\s*(Ω|ohm))?\s*$")
WINDINGS = (("A1", "A2"), ("B1", "B2"), ("A1", "CT"), ("CT", "A2"), ("B1", "CT"), ("CT", "B2"))


def missing(checks):
    return [message for passed, message in checks if not passed]


def says(pattern, rest):
    """値を読む。値は行の終わりか `l=8Ω` の中にあり、値の後ろに名札が付くこともあるので、両方を見る。"""
    return bool(pattern.search(rest) or pattern.search(LABELS.sub("", rest)))


def branches(parts, nets, *kinds):
    """その種類の 2 端子部品の、両端の網の組。トランスは巻線ごと。短絡した物と、つながっていない物は除く。"""
    found = []
    for name, kind, _ in parts:
        if not kind.startswith(kinds):
            continue
        pins = WINDINGS if kind.startswith("transformer") else (("1", "2"),)
        found += [(nets.get(f"{name}.{a}"), nets.get(f"{name}.{b}")) for a, b in pins]
    return [ends for ends in found if None not in ends and ends[0] != ends[1]]


def reach(start, edges, walls):
    """start から edges をたどって届く網。walls (電源と GND) は通り抜けない。"""
    seen, queue = {start}, [start]
    while queue:
        at = queue.pop()
        for a, b in edges:
            for here, there in ((a, b), (b, a)):
                if here == at and there not in seen | walls:
                    seen.add(there)
                    queue.append(there)
    return seen


def with_notes(parts, fence):
    """コイルの名前を挙げた注記 (`text 1,1 "L1 バーアンテナ"`) を、そのコイルの字に足す。"""
    texts = re.findall(r"^\s+- text .*$", fence, re.M)
    return [(name, kind, " ".join([rest, *(t for t in texts if re.search(rf"(?<![A-Za-z0-9]){re.escape(name)}(?![0-9])", t))])
             if kind.startswith(("inductor", "transformer")) else rest) for name, kind, rest in parts]


def antennas(parts):
    """アンテナの部品の名前。記号のほか、ANT などの名前の端子と、バーアンテナと書いたコイルも認める。"""
    return {name for name, kind, rest in parts if kind == "antenna"
            or kind in ("port", "node") and (AERIAL_NAME.fullmatch(name) or BAR_ANTENNA.search(rest))
            or kind.startswith(("inductor", "transformer")) and BAR_ANTENNA.search(rest)}


def front_end(parts, nets, ground):
    """同調と検波。(検波の出口の網の候補, 誤り)。"""
    coils = branches(parts, nets, "inductor", "transformer")
    tuned = [hot for ends in branches(parts, nets, "capacitor", "varicap") for hot, cold in (ends, ends[::-1])
             if cold in ground and any(ground & {b if a == net else a for a, b in coils if net in (a, b)}
                                       for net in reach(hot, coils, ground))]
    if not tuned:
        return set(), ["コイルと可変コンデンサーの並列共振が、GND との間に無い"]
    tank = reach(tuned[0], coils, ground)
    names = antennas(parts)
    aerial = {net for ref, net in nets.items() if ref.partition(".")[0] in names}
    linked = [(nets.get(f"{name}.{a}"), nets.get(f"{name}.{b}")) for name, kind, _ in parts if kind.startswith("transformer")
              for a in ("A1", "A2") for b in ("B1", "B2")]
    paths = [ends for ends in coils + branches(parts, nets, "capacitor") + linked if None not in ends]
    diodes = branches(parts, nets, "diode")
    outs = {b if a in tank else a for a, b in diodes if (a in tank) != (b in tank)} - ground
    return outs, missing([
        (not names or any(reach(net, paths, ground) & tank for net in aerial), "アンテナが同調回路につながっていない"),
        (outs, "ダイオードが同調回路から検波の出口へつながっていない"),
    ])


def _common(parts):
    diodes = [rest for _, kind, rest in parts if kind.startswith("diode")]
    kinds = [kind for _, kind, _ in parts]
    return [
        (len(diodes) == 1, f"ダイオードが {len(diodes)} 個 (正しくは 1 個)"),
        (all(GERMANIUM.search(rest) for rest in diodes), "ダイオードの型番がゲルマニウムでない"),
        (antennas(parts), "アンテナが無い"),
        (any(k.startswith(("capacitor-var", "varicap")) for k in kinds), "可変コンデンサーが無い"),
    ]


def check_crystal_set(parts, netlist):
    nets = nets_of(netlist)
    _, ground = supply_and_ground(parts, nets)
    outs, wrong = front_end(parts, nets, ground)
    phones = branches(parts, nets, "earphone", "earphone-crystal", "speaker", "speaker-piezo")
    powered = [name for name, kind, _ in parts if kind.startswith(SUPPLIES)]
    spec = missing([*_common(parts), (not powered, "電源がある (ゲルマラジオには要らない)"),
                    (any(kind in ("earphone", "earphone-crystal", "speaker-piezo") or kind == "speaker" and not says(LOW_OHMS, rest) for _, kind, rest in parts), "イヤホンが無い")])
    heard = any(ground & set(ends) and (set(ends) - ground) & reach(out, branches(parts, nets, "capacitor"), ground)
                for ends in phones for out in outs)
    return spec, wrong + missing([(heard, "イヤホンが検波の出口と GND の間に無い")])


def check_speaker_radio(parts, netlist):
    nets = nets_of(netlist)
    plus, ground = supply_and_ground(parts, nets)
    walls = plus | ground
    outs, wrong = front_end(parts, nets, ground)
    pin = {ref.partition(".")[2]: net for ref, net in nets.items()
           if ref.partition(".")[0] in {name for name, _, rest in parts if "LM386" in rest.upper()}}
    pots = [(nets.get(f"{name}.1"), nets.get(f"{name}.2"), nets.get(f"{name}.wiper")) for name, kind, _ in parts if kind.startswith("potentiometer")]
    caps = branches(parts, nets, "capacitor", "ecap")
    series = caps + branches(parts, nets, "resistor")
    heard = set().union(*(reach(out, series, walls) for out in outs)) if outs else set()
    volume = [wiper for a, b, wiper in pots if wiper and any(x in heard and y in ground for x, y in ((a, b), (b, a)))]
    inputs = {pin.get("+INPUT"), pin.get("-INPUT")}
    fed = [i for i in inputs - {None} - ground if any(i in reach(w, series, walls) for w in volume)]
    coupled = [b for name, kind, _ in parts if kind == "ecap" for a, b in [(nets.get(f"{name}.1"), nets.get(f"{name}.2"))] if a and a == pin.get("VOUT")]
    speakers = [set(ends) for ends in branches(parts, nets, "speaker")]
    supplies = [rest for _, kind, rest in parts if kind.startswith(SUPPLIES)]
    spec = missing([
        *_common(parts), (pin, "LM386 が無い"), (pots, "音量の可変抵抗が無い"),
        (any(re.search(r"(?<![\d.])9(\.0)?V?(?!\S)", rest.split(",")[-1]) for rest in supplies), "電源に 9V と書いていない"),
        (any(kind == "speaker" and says(EIGHT_OHMS, rest) for _, kind, rest in parts), "8Ω のスピーカーが無い"),
    ])
    return spec, wrong + missing([
        (pin.get("VS") in plus - {None}, "LM386 の 6 番 (VS) が 9V につながっていない"),
        (pin.get("GND") in ground, "LM386 の 4 番 (GND) が GND につながっていない"),
        (volume, "音量の可変抵抗が、検波の出口と GND の間に無い"),
        (fed and inputs & ground, "LM386 の入力の片方が音量の可変抵抗に、もう片方が GND につながっていない"),
        (any({b, g} == ends for b in coupled for g in ground for ends in speakers), "LM386 の 5 番から電解コンデンサー (+ が 5 番の側) を通ってスピーカーへつながっていない"),
        (any(set(ends) & plus and set(ends) & ground for ends in caps), "電源のパスコンが無い"),
    ])
