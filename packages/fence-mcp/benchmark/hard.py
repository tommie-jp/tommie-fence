"""難しい題のうち、基板の 555・直す題・そろえる題・大規模な題の採点。(値の誤り, つなぎ方の誤り) を返す。"""
import re

from active import check_blinker, check_transistor
from figures import MINUS, PLUS, _pins, _plain, placed_parts
from scoring import check_spec, parts_of
from wiring import check_wiring, nets_of

BROKEN_IDS = {"VCC", "R1", "D1", "Q1", "G1", "IN", "R2"}

# 題 23 の部品 (ID → 種類の頭と値)。値の照らし合わせは、単位と接頭辞の書き方の違いを許す
BIG_VALUES = {
    "R1": "47k", "R2": "10k", "R3": "1.5k", "R4": "100k", "R5": "4.7k", "R6": "470", "R7": "22k", "R8": "4.7k", "R9": "1k", "R10": "47k",
    "R11": "10k", "R12": "470", "R13": "4.7k", "R14": "100", "R15": "10",
    "C1": "10n", "C2": "10n", "C3": "180p", "C4": "10u", "C5": "10n", "C6": "180p", "C7": "10n", "C8": "10n", "C9": "180p", "C10": "10n",
    "C11": "10u", "C12": "47u", "C13": "100u", "VC1": "140p", "VC2": "82p", "VR1": "10k", "D1": "1N60", "SP1": "8",
    **{f"Q{i}": "2SC1815" for i in range(1, 7)}, "T1": "", "T2": "", "T3": "", "T4": "", "T5": "", "T6": "", "T7": "",
}
TWO_WAY = re.compile(r"(?:R\d+|VC\d+|VR1|SP1|C(?:1|2|3|5|6|7|8|9|10))\.[12]")  # どちら向きでもよい部品
SCALES = {"p": 1e-12, "n": 1e-9, "u": 1e-6, "µ": 1e-6, "μ": 1e-6, "m": 1e-3, "k": 1e3, "K": 1e3, "M": 1e6, "": 1}


def big_nets(markdown):
    """README の題 23 の接続表 (`- 名前: 部品.ピン …`)。"""
    body = markdown.partition("## 23. ")[2].partition("接続表:")[2].partition("手順:")[0]
    return {name: refs.split() for name, refs in re.findall(r"^- ([\w ]+): (.+)$", body, re.M)}


def _same_pin(ref):
    name, _, pin = ref.partition(".")
    pin = {"BASE": "B", "COLLECTOR": "C", "EMITTER": "E", "WIPER": "W", **({"A": "1", "K": "2"} if name.startswith("D") else {})}.get(pin.upper(), pin.upper())
    return name if TWO_WAY.fullmatch(ref) else f"{name}.{pin}"


def _amount(text):
    found = re.fullmatch(r"(\d+(?:\.\d+)?)([pnuµμmkKM]?)(?:F|H|Ω|ohm)?", text)
    return float(found[1]) * SCALES[found[2]] if found else None


def _has_value(rest, want):
    if _amount(want) is None:
        return want.upper() in rest.upper()
    return any(got is not None and abs(got - _amount(want)) <= 1e-6 * _amount(want) for got in map(_amount, rest.split()))


def _joined(parts, netlist):
    """同じ電圧の電源の記号は、離して置いてもつながっている。その網を 1 つにまとめる。"""
    volts = {name: rest.split()[-1].upper().removesuffix("V") for name, kind, rest in parts if kind == "vcc" and rest.split()}
    groups, others = {}, []
    for net in netlist:
        volt = next((volts[ref] for ref in net["refs"] if ref in volts), None)
        if volt is None:
            others.append(net)
        else:
            groups[volt] = groups.get(volt, []) + net["refs"]
    return others + [{"name": f"+{volt}V", "refs": refs} for volt, refs in groups.items()]


def check_big(parts, netlist, want):
    netlist = _joined(parts, netlist)
    known = {name: rest for name, _, rest in parts}
    lost = [name for name in BIG_VALUES if name not in known]
    bad = [name for name, value in BIG_VALUES.items() if name in known and value and not _has_value(known[name], value)]
    spec = ([f"部品が足りない: {', '.join(lost)}"] if lost else []) + ([f"値が違う: {', '.join(bad)}"] if bad else [])
    # 電源と GND の記号は置き方が人によって違うので、表にある部品のピンだけを比べる
    got = {frozenset(_same_pin(ref) for ref in net["refs"] if ref.partition(".")[0] in BIG_VALUES) for net in netlist}
    grounded = {frozenset(_same_pin(ref) for ref in net["refs"] if ref.partition(".")[0] in BIG_VALUES)
                for net in netlist if any(name == ref for name, kind, _ in parts if kind == "ground" for ref in net["refs"])}
    wrong = [f"つなぎ方が表と違う: {name}" for name, refs in want.items() if frozenset(map(_same_pin, refs)) not in got]
    if "GND" in want and not wrong and frozenset(map(_same_pin, want["GND"])) not in grounded:
        wrong = ["GND の網に GND の記号が無い"]
    return spec, wrong


def check_fixed(parts, netlist):
    """題 21。値とつなぎ方は題 4 と同じ。元の部品の名前が残っているか (描き直していないか) も見る。"""
    spec, wrong = check_transistor(parts, netlist)
    lost = sorted(BROKEN_IDS - {name for name, _, _ in parts})
    return spec + ([f"元の図の部品が消えた: {', '.join(lost)}"] if lost else []), wrong


def check_board_blinker(fence, figure, number):
    """題 15・16。電源を記号に、LED と電解コンデンサーのピンを 1・2 に読み替えて、題 5 と同じ決まりで見る。"""
    parts = [(name, kind.split("/")[0], rest) for name, kind, rest in placed_parts(fence)]
    own = {name for name, kind, _ in parts if kind != "device"}
    renamed = {"A": "1", "K": "2", "+": "1", "-": "2"}
    netlist = []
    nets = nets_of(figure["netlist"])
    plus, minus = _pins(nets, PLUS, own), _pins(nets, MINUS, own)
    if not plus or not minus:
        return [], ["電源の + か − が、どこにもつながっていない"]
    if plus & minus:
        return [], ["電源の + と − が短絡している"]
    for net in figure["netlist"]:
        refs = [f"{name}.{renamed.get(pin, pin)}" if name in own else ref for ref in net["refs"] for name, _, pin in [ref.partition(".")]]
        netlist.append({"name": net["name"], "refs": [*refs, *(["VCC"] if net["name"] in plus else []), *(["GND"] if net["name"] in minus else [])]})
    volts = "5V" if re.search(r"(?<![\d.])5(\.0)?\s?V", _plain(fence)) else ""
    spec, wrong = check_blinker([*(p for p in parts if p[1] != "device"), ("VCC", "vcc", volts), ("GND", "ground", "")], netlist)
    if number == 16 and not re.search(r"^board:\s*(?:\n\s+\w+:.*)*?.*5\s*x\s*7\s*cm", _plain(fence), re.M | re.I):
        spec = [*spec, "基板が 5x7cm でない"]
    return spec, wrong


def check_pair(fences, figures, compared):
    """題 22。回路図は題 2 と同じ決まり。2 枚のつなぎ方は fence_compare の答えを使う。"""
    if len(fences) < 2 or len(figures) < 2:
        return ["回路図とブレッドボード図の 2 枚がそろっていない"], ["2 枚を比べられない"]
    parts = parts_of(fences[0])
    wrong = check_wiring(2, parts, figures[0].get("netlist", []))
    return check_spec(2, fences[0]), wrong + ([] if compared.get("ok") else ["回路図とブレッドボード図のつなぎ方が違う"])
