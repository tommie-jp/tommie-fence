"""題 4 (トランジスター) と題 5 (555) の採点。(値の誤り, つなぎ方の誤り) を返す。"""
import re

from scoring import SUPPLIES, has_five_volts, ohms
from symbols import plain
from wiring import led_paths, nets_of, supply_and_ground

LED_OHMS = (130, 330)      # 555 の出力は 5V 電源で約 3.5V まで下がるので、低めの値も正しい
FREE_LED_OHMS = (130, 1_000)  # 題 46 は電流を頼んでいない。1 kΩ でも 1 mA 以上流れて点く
SWITCH_OHMS = (270, 330)
BASE_OHMS = (1_000, 13_000)
BLINK_HZ = (0.7, 1.4)
FARADS = {"p": 1e-12, "n": 1e-9, "u": 1e-6, "µ": 1e-6, "μ": 1e-6, "m": 1e-3}


def farads(rest):
    for word in rest.split():
        m = re.fullmatch(r"(\d+(?:\.\d+)?)([pnuµμm])F?", word)
        if m:
            return float(m[1]) * FARADS[m[2]]
    return None


def _within(value, limits):
    return value is not None and limits[0] <= value <= limits[1]


def _pin(nets, *names):
    """「部品.ピン名」の網。名前は大文字小文字を分けない。"""
    return next((net for ref, net in nets.items() if ref.partition(".")[2].upper() in names), None)


def _between(parts, nets, kinds, a, b):
    """a と b の間に直に入っている部品の (ID, 残り)。"""
    return [(name, rest) for name, kind, rest in parts
            if kind in kinds and {nets.get(f"{name}.1"), nets.get(f"{name}.2")} == {a, b}]


def _common(parts, chip, label):
    leds = sum(kind == "led" for _, kind, _ in parts)
    supplies = [p for p in parts if p[1].startswith(SUPPLIES)]
    return [m for ok, m in (
        (leds == 1, f"LED が {leds} 個 (正しくは 1 個)"),
        (any(chip in rest.upper() for _, _, rest in parts), f"{label} と書いた部品が無い"),
        (has_five_volts(supplies), "電源に 5V と書いていない"),
    ) if not ok]


def _five_volt_nets(parts, nets):
    marked = [p for p in parts if not p[1].startswith(SUPPLIES) or has_five_volts([p])]
    plus, _ = supply_and_ground(marked, nets)
    every, ground = supply_and_ground(parts, nets)
    return plus or every, ground


def _led_branch(parts, nets, starts, goals, limits, walls):
    """starts から goals まで、LED と抵抗を直列に通る道があるか。(値の誤り, つなぎ方の誤り)。"""
    kinds = {name: (kind, rest) for name, kind, rest in parts}
    paths = [p for s in starts for p in led_paths(parts, nets, s, goals, walls=walls)]
    paths = [p for p in paths if any(kinds[n][0] == "led" for n in p)]
    if not paths:
        return [], ["LED に電流が流れる道が無い (向きか配線の誤り)"]
    series = [[ohms(kinds[n][1]) for n in p if kinds[n][0] == "resistor"] for p in paths]
    if any(not values for values in series):
        return [], ["LED に直列の抵抗が無い"]
    total = None if None in series[0] else sum(series[0])
    return ([] if _within(total, limits) else [f"LED の抵抗が {total} Ω ({limits[0]}〜{limits[1]} Ω のはず)"]), []


def check_transistor(parts, netlist):
    spec, nets = _common(parts, "2SC1815", "2SC1815"), nets_of(netlist)
    plus, ground = _five_volt_nets(parts, nets)
    base, collector, emitter = (_pin(nets, *n) for n in (("BASE", "B"), ("COLLECTOR", "C"), ("EMITTER", "E")))
    if None in (base, collector, emitter):
        return spec, ["トランジスターのピンがどこかつながっていない"]
    wrong = [] if emitter in ground else ["エミッターが GND につながっていない"]
    values, broken = _led_branch(parts, nets, plus, {collector}, SWITCH_OHMS, plus | ground)
    inputs = [(name, rest) for name, kind, rest in parts if kind == "resistor"
              for ends in [{nets.get(f"{name}.1"), nets.get(f"{name}.2")}]
              if base in ends and not (ends - {base}) & (plus | ground | {collector})]
    if not inputs:
        return spec + values, wrong + broken + ["制御の入力からベースへ入る抵抗が無い"]
    limit = ohms(inputs[0][1])
    if not _within(limit, BASE_OHMS):
        values = [*values, f"ベースの抵抗が {limit} Ω ({BASE_OHMS[0]}〜{BASE_OHMS[1]} Ω のはず)"]
    return spec + values, wrong + broken


def _frequency(parts, nets, plus, ground, timing, discharge, output):
    """無安定の周波数 (Hz)。回路の形が違えば None、値が読めなければ 0。"""
    if timing in plus | ground or discharge in plus | ground or timing == discharge:
        return None  # コンデンサーか抵抗が短絡している
    caps = [c for g in ground for c in _between(parts, nets, ("capacitor", "ecap"), timing, g)]
    upper = [r for p in plus for r in _between(parts, nets, ("resistor",), p, discharge)]
    lower = _between(parts, nets, ("resistor",), discharge, timing)
    feedback = _between(parts, nets, ("resistor",), output, timing)
    if not caps or not ((upper and lower) or feedback):
        return None
    c = farads(caps[0][1])
    rs = [ohms(r[0][1]) for r in ((upper, lower) if upper and lower else (feedback,))]
    if c is None or None in rs:
        return 0
    return 1.44 / ((rs[0] + 2 * rs[1]) * c) if len(rs) == 2 else 0.72 / (rs[0] * c)


def _pulled_up(pin, parts, nets, plus):
    """5V に直か、抵抗 1 本でつながっている。LED と並んでも約 2V 残り、リセットの境 (最大 1V) を超える。"""
    ends = ({nets.get(f"{name}.1"), nets.get(f"{name}.2")} for name, kind, _ in parts if kind == "resistor")
    return pin is not None and (pin in plus or any(pin in pair and pair & plus for pair in ends))


def check_blinker(parts, netlist, led_ohms=LED_OHMS):
    spec, nets = _common(parts, "555", "555"), nets_of(netlist)
    plus, ground = _five_volt_nets(parts, nets)
    pins = {n: _pin(nets, n) for n in ("VCC", "GND", "RESET", "TRIG", "THRES", "DISCH", "OUT")}
    wrong = [m for ok, m in (
        (pins["VCC"] in plus, "555 の VCC が 5V につながっていない"),
        (pins["GND"] in ground, "555 の GND が GND につながっていない"),
        (_pulled_up(pins["RESET"], parts, nets, plus), "RESET が 5V につながっていない"),
        (pins["TRIG"] is not None and pins["TRIG"] == pins["THRES"], "TRIG と THRES がつながっていない"),
    ) if not ok]
    hertz = _frequency(parts, nets, plus, ground, pins["THRES"], pins["DISCH"], pins["OUT"])
    if hertz is None:
        wrong = [*wrong, "点滅の時間を決める抵抗とコンデンサーの形が違う"]
    elif not _within(hertz, BLINK_HZ):
        spec = [*spec, f"点滅が {hertz:.2f} Hz (約 1 Hz のはず)"]
    # LED は OUT から GND へ流しても、5V から OUT へ吸い込んでもよい
    source = _led_branch(parts, nets, {pins["OUT"]}, ground, led_ohms, plus | ground)
    sink = _led_branch(parts, nets, plus, {pins["OUT"]}, led_ohms, plus | ground)
    values, broken = sink if source[1] and not sink[1] else source
    return spec + values, wrong + broken


def check_kicad_blinker(parts, netlist):
    """題 46。題 5 と同じ見方に、555 を KiCad の記号で描いたかを足す。LED の抵抗の範囲は広く取る。"""
    spec, wrong = check_blinker(*plain(parts, netlist), FREE_LED_OHMS)  # 抵抗や LED も KiCad の記号で描いてよい
    drawn = any(kind == "kicad" and "NE555" in rest.upper() for _, kind, rest in parts)
    return spec if drawn else [*spec, "555 が KiCad の記号 (Timer/NE555P) でない"], wrong


ACTIVE = {4: check_transistor, 5: check_blinker}
