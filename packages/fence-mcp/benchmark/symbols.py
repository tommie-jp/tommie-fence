"""KiCad の記号 (`kicad 番地 Device/R 10k`) で描いた部品を、フェンスのふつうの種類とピンの名前に読みかえる。"""
import re

KINDS = (
    (r"Device/R(_US|_Small.*)?", "resistor"), (r"Device/C(_Small)?", "capacitor"), (r"Device/C_Polarized.*", "ecap"), (r"Device/L", "inductor"),
    (r"Device/LED", "led"), (r"Device/D_Zener", "zener"), (r"Device/D|Diode/1N4\d+", "diode"), (r"Device/R_Potentiometer(_US)?", "potentiometer"),
    (r"Device/Speaker", "speaker"), (r"Device/Microphone.*", "mic"),
    (r"Device/Q_NPN.*|Transistor_BJT/(2S[CD].*|2N3904|2N2222.*|BC54\d.*)", "npn"), (r"Device/Q_PNP.*|Transistor_BJT/(2S[AB].*|2N3906|BC55\d.*)", "pnp"),
    (r"Device/Q_NMOS.*|Transistor_FET/(2N7000|2N7002|BS170.*)", "nmos"), (r"power/GND", "ground"), (r"power/(\+.*|VCC|VDD)", "vcc"),
)
DIODE, BJT = {"A": "1", "K": "2"}, {"B": "BASE", "C": "COLLECTOR", "E": "EMITTER"}
PINS = {"led": DIODE, "zener": DIODE, "diode": DIODE, "npn": BJT, "pnp": BJT, "nmos": {"G": "GATE", "D": "DRAIN", "S": "SOURCE"},
        "potentiometer": {"1": "1", "2": "WIPER", "3": "2"}}


def native(kind, rest):
    """(種類, 値の字, ピンの名前の読みかえ)。知らない記号と、もとからふつうの種類の部品は、そのまま。"""
    if kind != "kicad":
        return kind, rest, {}
    words = rest.split()
    at = next((i for i, word in enumerate(words) if "/" in word), None)
    known = None if at is None else next((name for shape, name in KINDS if re.fullmatch(shape, words[at])), None)
    if known is None:
        return kind, rest, {}
    library, _, name = words[at].partition("/")
    value = " ".join(words[at + 1:]) or ("" if library == "Device" else name)  # 値を書かなければ、記号の名前が型番になる
    return known, value, PINS.get(known, {})


def plain(parts, netlist):
    """部品の並びとネットリストを、ふつうの種類とピンの名前に読みかえる。知らない記号 (IC など) は `kicad` のまま。"""
    read = {name: native(kind, rest) for name, kind, rest in parts}

    def pin(ref):
        name, dot, leg = ref.partition(".")
        kind, _, legs = read.get(name, ("", "", {}))
        if kind in ("ground", "vcc"):  # 電源の記号は、ピンを書かずに名前だけで指す
            return name
        return f"{name}{dot}{legs.get(leg, leg)}"

    return ([(name, *read[name][:2]) for name, _, _ in parts],
            [{**net, "refs": [pin(ref) for ref in net["refs"]]} for net in netlist])
