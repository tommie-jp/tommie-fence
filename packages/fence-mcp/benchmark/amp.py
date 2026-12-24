"""題 7 (中波の RF アンプ) の採点。ネットリストから回路を起こし、LTspice で利得と入出力の整合を計算する。

LTspice の場所は環境変数 LTSPICE。無ければ、WSL から見える Windows の入れ場所を探す。
"""
import functools
import glob
import os
import pathlib
import re
import shutil
import subprocess
import tempfile

import numpy

from scoring import SUPPLIES, has_five_volts, ohms
from wiring import nets_of, supply_and_ground

MODEL = ".model Q2SC1815 NPN(IS=10f BF=400 VAF=100 BR=4 CJC=3p CJE=10p TF=0.5n TR=400n RB=10 RC=1)"
BAND_HZ = (531e3, 1000e3, 1602e3)
GAIN_DB, MATCH_DB = 10, -10
SCALE = {"p": 1e-12, "n": 1e-9, "u": 1e-6, "µ": 1e-6, "μ": 1e-6, "m": 1e-3, "": 1}
PLACES = "/mnt/c/Users/*/AppData/Local/Programs/ADI/LTspice/LTspice.exe", "/mnt/c/Program Files/ADI/LTspice/LTspice.exe"
QUIET = ("ground", "port", "sma", *SUPPLIES)


def simulator():
    found = [os.environ.get("LTSPICE"), *(path for place in PLACES for path in glob.glob(place))]
    return next((path for path in found if path), None)


def _quantity(rest, unit):
    for word in rest.split():
        found = re.fullmatch(rf"(\d+(?:\.\d+)?)([pnuµμm]){unit}?", word)
        if found:
            return float(found[1]) * SCALE[found[2]]
    return None


def deck(parts, nets, model=MODEL, volts=5, others=None):
    """部品ごとの行。計算に入れられない部品があれば ValueError。others は、ここに無い部品の行を返す決まり (無ければ None)。"""
    plus, ground = supply_and_ground(parts, nets)
    numbers = {net: 0 if net in ground else i for i, net in enumerate(sorted(set(nets.values())), 1)}
    lines, loose = [], iter(range(9000, 9999))

    def node(ref):
        return numbers[nets[ref]] if ref in nets else next(loose)

    for name, kind, rest in parts:
        ends = f"{node(f'{name}.1')} {node(f'{name}.2')}" if f"{name}.1" in nets else ""
        if kind in ("npn", "kicad") and "2SC1815" in rest.upper():
            pins = {ref.partition(".")[2][:1].upper(): number for ref, net in nets.items() if ref.startswith(f"{name}.") for number in [numbers[net]]}
            lines.append(f"Q{name} {pins.get('C', next(loose))} {pins.get('B', next(loose))} {pins.get('E', next(loose))} Q2SC1815")
        elif kind == "resistor" and ohms(rest) and ends:
            lines.append(f"R{name} {ends} {ohms(rest)}")
        elif kind in ("capacitor", "ecap") and _quantity(rest, "F") and ends:
            lines.append(f"C{name} {ends} {_quantity(rest, 'F')}")
        elif kind == "inductor" and _quantity(rest, "H") and ends:
            lines.append(f"L{name} {ends} {_quantity(rest, 'H')} Rser=1")
        elif others and (found := others(name, kind, rest, node)):
            lines += found
        elif not kind.startswith(QUIET):
            raise ValueError(f"{name} ({kind} {rest}) を計算に入れられない")
    supplies = [f"V{i} {numbers[net]} 0 {volts}" for i, net in enumerate(sorted(plus - ground))]
    ports = {name.partition(".")[0].upper(): numbers[net] for name, net in nets.items() if name.partition(".")[2] in ("", "1")}
    return [*lines, *supplies, model], ports.get("IN"), ports.get("OUT")


def read_raw(path):
    """LTspice の .raw (交流解析) から、名前 → 複素数の並び。"""
    data = pathlib.Path(path).read_bytes()
    mark = "Binary:\n".encode("utf-16-le")
    at = data.index(mark) + len(mark)
    head = data[:at].decode("utf-16-le")
    names = re.findall(r"^\t\d+\t(\S+)\t", head, re.M)
    return dict(zip(names, numpy.frombuffer(data[at:], dtype=complex).reshape(-1, len(names)).T))


@functools.lru_cache(maxsize=None)
def voltage(lines, drive, load, probe):
    """drive に 50Ω の信号源 (開放で 2V)、load に 50Ω をつないだときの、probe の電圧 (周波数の順)。"""
    text = "\n".join(["* benchmark", *lines, f"VS src 0 AC 2\nRS src {drive} 50\nRL {load} 0 50",
                      ".ac list " + " ".join(f"{f:.0f}" for f in BAND_HZ), ".end\n"])
    with tempfile.TemporaryDirectory(prefix="fence-mcp-spice-") as work:
        path = pathlib.Path(work, "amp.cir")
        path.write_text(text)
        shown = subprocess.run(["wslpath", "-w", path], capture_output=True, text=True, check=True).stdout.strip() if shutil.which("wslpath") else str(path)
        subprocess.run([simulator(), "-b", shown], capture_output=True, timeout=60)
        return read_raw(path.with_suffix(".raw"))[f"V({probe})"]


def decibels(values):
    return 20 * numpy.log10(numpy.maximum(abs(values), 1e-9))


def check_amp(parts, netlist):
    """(値の誤り, つなぎ方の誤り)。LTspice が無ければ、つなぎ方は None (人が見る)。"""
    nets = nets_of(netlist)
    chips = [rest for _, kind, rest in parts if kind in ("npn", "kicad", "pnp") or kind.startswith(("nmos", "njfet"))]
    spec = [m for ok, m in (
        (len(chips) == 1 and "2SC1815" in chips[0].upper(), "トランジスターが 2SC1815 の 1 個でない"),
        (has_five_volts(parts), "電源に 5V と書いていない"),
    ) if not ok]
    if simulator() is None:
        return spec, None
    try:
        lines, inlet, outlet = deck(parts, nets)
    except ValueError as reason:
        return spec, [str(reason)] * 3
    if not inlet or not outlet or inlet == outlet:
        return spec, ["IN と OUT の端子が、別々の網につながっていない"] * 3
    try:
        forward = [voltage(tuple(lines), inlet, outlet, probe) for probe in (outlet, inlet)]
        back = voltage(tuple(lines), outlet, inlet, outlet)
    except (OSError, KeyError, ValueError, subprocess.SubprocessError) as reason:
        return spec, [f"LTspice で計算できない ({type(reason).__name__})"] * 3
    gain, s11, s22 = decibels(forward[0]).min(), decibels(forward[1] - 1).max(), decibels(back - 1).max()
    return spec, [m for ok, m in (
        (gain >= GAIN_DB, f"利得が {gain:.1f}dB (531〜1602kHz で {GAIN_DB}dB 以上のはず)"),
        (s11 <= MATCH_DB, f"入力が 50Ω に合っていない (S11 が {s11:.1f}dB。{MATCH_DB}dB 以下のはず)"),
        (s22 <= MATCH_DB, f"出力が 50Ω に合っていない (S22 が {s22:.1f}dB。{MATCH_DB}dB 以下のはず)"),
    ) if not ok]
