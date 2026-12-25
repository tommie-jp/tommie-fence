"""題 48 (雑音)・49 (IC の入った回路)・50 (渡されたモデル) だけの決まり。流れは simulation.py。

IC のモデルは、道具 (circuit-fence の ics.ts) と同じデータシートの数から、式を別に起こす。
"""
import math
import re
from concurrent.futures import ThreadPoolExecutor

import numpy

from ltspice import run

NOISE, CHIP, GIVEN = 48, 49, 50
# 題 50 の題文に載せた、架空の型番のモデル (test_devices.py が題文と突き合わせる)
MODEL = ".model NX50 NPN(IS=5e-15 BF=60 VAF=60 IKF=0.08 RB=20 RC=1.5 RE=0.3 CJE=20p CJC=8p TF=1n)"
TOOL_ARGUMENTS = {GIVEN: {"models": {"NX50": MODEL}}}
VOLTS = {CHIP: 5, GIVEN: 5}
FREE = {NOISE: ("R4",), CHIP: ("R2", "R3"), GIVEN: ("R1",)}
ANALYSES = {NOISE: "noise dec 20 20 20k", CHIP: "fft 2u 20m", GIVEN: "op"}
REPORTS = {
    NOISE: {"noise_in_nv": ("入口に直した雑音の密度", 0.03, True), "noise_out_uv": ("出口の雑音", 0.05, True), "out_dc_v": ("出口の直流", 0.03, True)},
    CHIP: {"out_vpp": ("出口の振れ幅", 0.03, True), "thd_percent": ("ひずみ率", 0.5, False), "out_dc_v": ("出口の直流", 0.03, True)},
    GIVEN: {"out_v": ("out の電圧", 0.03, True), "base_v": ("ベースの電圧", 0.03, True), "base_ma": ("ベースの電流", 0.03, True)},
}
# LM358: 利得・GBW・スルーレートと、出力が電源から届かない幅 (+ 側・− 側)
GAIN, GBW, SLEW, HIGH, LOW = 1e5, 0.7e6, 0.3e6, 1.5, 5e-3
# 出力が − 側の電源から 0.6 V までは、0.2 V で 30 µA しか吸えない
WEAK_BELOW, WEAK_OHMS = 0.6, 0.2 / 30e-6
SUPPLY, LOAD_OHMS = 5, 100
# 守る条件と、それを満たす最良の値。`python3 devices.py` で E24 を総当たりして求め直せる
NOISE_LIMIT, NOISE_BEST = 2.05, 4.3e3
THD_LIMIT, CHIP_BEST_DBV = 1, 1.59
OUT_LIMIT, GIVEN_BEST = 0.25, 2.7e3
STEP_COST, CHIP_COST = 10, 20  # E24 で 1 段ごと、1 dB ごと (E24 の 1 段は 0.5〜0.9 dB)
SLACK, SLACK_DB = 0.01, 0.1


def lines(name, kind, rest, node):
    """LM358 と NX50 の行。ほかの部品は None。"""
    if kind == "npn" and "NX50" in rest.upper().split():
        return [f"Q{name} {node(f'{name}.collector')} {node(f'{name}.base')} {node(f'{name}.emitter')} NX50"]
    if kind != "kicad" or "LM358" not in rest.upper():
        return None
    unit = name[-1]
    if unit not in "AB":  # 電源のユニット。電圧は固定の数で見るので、覚え書きだけ
        return [f"* {name}"]
    number = "AB".index(unit) + 1
    plus, minus, out = (node(f"{name}.{pin}{number}{sign}") for pin, sign in (("IN", "+"), ("IN", "-"), ("OUT", "")))
    pole, farads = f"p{name}", 1e-3 / (2 * math.pi * GBW)
    drive = SLEW * farads
    return [
        f"B{name}i 0 {pole} I=limit(1m*V({plus},{minus}),{-drive:.6e},{drive:.6e})",
        f"R{name}p {pole} 0 {GAIN / 1e-3:.6e}", f"C{name}p {pole} 0 {farads:.6e}",
        f"B{name}s {pole} 0 I=0.1*(uramp(V({pole})-{SUPPLY - HIGH})-uramp({LOW}-V({pole})))",
        # 出力の段: 上へは強く引き、下へは 0.6 V より上でだけ強く引く
        f"B{name}o {out} 0 I=if(V({out})<V({pole}),(V({out})-V({pole}))/10,uramp(V({out})-max(V({pole}),{WEAK_BELOW}))/10+(V({out})-V({pole}))/{WEAK_OHMS:.1f})",
        f"C{name}o {out} 0 10p"]


def noise(circuit):
    """入口に直した雑音の密度のいちばん低い所 (nV/√Hz) と、出口の雑音の実効値 (µV)、出口の直流。"""
    rows, inlet, outlet = circuit
    source = [f"VS {inlet} 0 AC 1", ".end\n"]
    found, _ = run("\n".join(["* benchmark", *rows, f".noise V({outlet}) VS dec 20 20 20k", *source]))
    still, _ = run("\n".join(["* benchmark", *rows, ".tran 1u", *source]))
    power = found["v(onoise)"].astype(float) ** 2
    total = float(numpy.sum((power[1:] + power[:-1]) / 2 * numpy.diff(found["frequency"])))
    return {"noise_in_nv": float(found["v(inoise)"].min()) * 1e9, "noise_out_uv": math.sqrt(total) * 1e6, "out_dc_v": float(still[f"V({outlet})"][0])}


def swing(circuit):
    """出口の振れ幅・ひずみ率・直流と、基本波 (実効値の dBV)。入口は振幅 100 mV の 1 kHz。"""
    rows, inlet, outlet = circuit
    found, log = run("\n".join(["* benchmark", *rows, f"VS {inlet} 0 SIN(0 100m 1k)", ".options plotwinsize=0", ".tran 0 20m 0 1u", f".four 1k V({outlet})", ".end\n"]))
    out, late = found[f"V({outlet})"].astype(float), found["time"] >= 10e-3
    peak, thd = fourier(log)
    return {"out_vpp": float(numpy.ptp(out[late])), "thd_percent": thd, "out_dc_v": float(out[0]), "h1_dbv": 20 * math.log10(peak / math.sqrt(2))}


def saturated(circuit):
    """out とベースの電圧、ベースの電流 (mA)。"""
    rows, _, outlet = circuit
    base = next(row.split()[2] for row in rows if row.startswith("Q"))
    found, _ = run("\n".join(["* benchmark", *rows, ".tran 1u", ".end\n"]))
    current = next(values[0] for name, values in found.items() if name.startswith("Ib("))
    return {"out_v": float(found[f"V({outlet})"][0]), "base_v": float(found[f"V({base})"][0]), "base_ma": float(current) * 1e3}


def fourier(log):
    """(基本波の振幅, 9 次までのひずみ率 %)。"""
    return (float(re.search(r"^\s*1\s+[\d.e+-]+\s+([\d.e+-]+)\s", log, re.M)[1]), float(re.search(r"Partial Harmonic Distortion:\s*([\d.]+)", log)[1]))


MEASURES = {NOISE: noise, CHIP: swing, GIVEN: saturated}


def _largest(chosen, best, over, name):
    """条件の中でいちばん大きい値を選ぶ題。条件を破れば 0 点、最良から E24 で 1 段小さいごとに 10 点引く。"""
    if over:
        return 0, [over]
    steps = max(0, round(24 * math.log10(best / chosen)))
    return max(0, 30 - STEP_COST * steps), [f"{name} がいちばん大きい値より {steps} 段小さい"] if steps else []


def performance(number, found, chosen):
    """(性能の点, 引いた理由)。chosen は題 48 の R4・題 50 の R1。"""
    if number == NOISE:
        density = found["noise_in_nv"]
        return _largest(chosen, NOISE_BEST, density > NOISE_LIMIT and f"入口に直した雑音が {density:.2f} nV/√Hz ({NOISE_LIMIT} 以下のはず)", "R4")
    if number == GIVEN:
        volts = found["out_v"]
        return _largest(chosen, GIVEN_BEST, volts > OUT_LIMIT and f"out が {volts:.3f} V ({OUT_LIMIT} V 以下のはず)", "R1")
    if found["thd_percent"] > THD_LIMIT:
        return 0, [f"ひずみ率が {found['thd_percent']:.1f} % ({THD_LIMIT} % 以下のはず)"]
    short = max(0, CHIP_BEST_DBV - found["h1_dbv"])
    return (30, []) if short < 0.05 else (max(0, round(30 - CHIP_COST * short)), [f"出口の振れ幅が最良より {short:.1f} dB 小さい"])


def tool_gap(number, found, values):
    """道具の値が LTspice と食い違えば、その文。"""
    key, want = {NOISE: ("inoise.min", found.get("noise_in_nv", 0) * 1e-9), CHIP: ("out.h1", found.get("h1_dbv")), GIVEN: ("v.out", found.get("out_v"))}[number]
    seen = values.get(key)
    near = seen is not None and (abs(seen - want) <= SLACK_DB if number == CHIP else abs(seen / want - 1) <= SLACK)
    return None if near else f"道具の {key} が {seen}、LTspice が {want:.4g}"


def scan():
    """E24 を総当たりして、条件と一緒に並べる。NOISE_BEST・CHIP_BEST_DBV・GIVEN_BEST を求め直すときに使う。"""
    q1815 = ".model Q2SC1815 NPN(IS=2e-14 BF=250 VAF=100 IKF=0.15 RB=30 RE=1 RC=5 CJE=8p CJC=2p TF=2n TR=50n)"
    at = {"in": 1, "bias": 2, "minus": 3, "out": 4, "rg": 5}
    chip = lines("U1A", "kicad", "LM358", lambda ref: at[{"U1A.IN1+": "bias", "U1A.IN1-": "minus", "U1A.OUT1": "out"}[ref]])
    e24 = (10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91)
    jobs = [
        *((NOISE, f"R4={r * 100}", (("R1 1 2 470k", "R2 2 0 100k", "R3 1 3 2.2k", f"R4 4 0 {r * 100}", "R5 5 6 150", "Q1 3 2 4 Q2SC1815", "C1 2 6 100u", "C2 4 0 1000u", "V1 1 0 9", q1815), 5, 3)) for r in e24),
        *((GIVEN, f"R1={r * 100}", (("R1 1 2 " + str(r * 100), f"R2 1 3 {LOAD_OHMS}", "Q1 3 2 0 NX50", "V1 1 0 5", MODEL), None, 3)) for r in e24),
        *((CHIP, f"R2={a}k R3={b}k", (("R1 9 2 100k", f"R2 2 0 {a}k", f"R3 3 4 {b}k", "R4 3 5 10k", "C1 1 2 1u", "C2 5 0 10u", "V1 9 0 5", *chip), 1, 4))
          for a in (47, 51, 56, 62, 68) for b in (130, 150, 160, 180, 200)),
    ]
    with ThreadPoolExecutor(6) as pool:
        for (number, label, _), found in zip(jobs, pool.map(lambda job: MEASURES[job[0]](job[2]), jobs)):
            print(f"題 {number}  {label:18s}", "  ".join(f"{key} {value:.4g}" for key, value in found.items()))


if __name__ == "__main__":
    scan()
