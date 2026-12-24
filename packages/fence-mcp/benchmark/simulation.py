"""題 31・33・35・36・38・47 (回路図を回して答える題) の採点。

AI が書いた数は信じず、返ってきた回路図を LTspice で回し直して点を付ける。道具 (fence_simulate) と同じ計算を使うと
道具の誤りを見逃すので、ネットリストから SPICE の行を自分で起こす。半導体のモデルの数だけは道具と同じ。
"""
import json
import math
import pathlib
import re
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor

import numpy

import amp
from scoring import ohms, parts_of
from wiring import nets_of

# circuit-fence の models.ts と同じ数 (test_simulation.py が突き合わせる)
MODEL = ".model Q2SC1815 NPN(IS=2e-14 BF=250 VAF=100 IKF=0.15 RB=30 RE=1 RC=5 CJE=8p CJC=2p TF=2n TR=50n)"
DIODE = ".model D1N4007 D(IS=1.2n N=1.7 RS=0.03 CJO=25p TT=3u BV=1000)"
SMALL_DIODE = ".model D1N4148 D(IS=3.3n N=1.9 RS=0.6 CJO=4p TT=5n BV=100)"
OPAMP_GBW = 1e6  # 道具と同じ。利得 100 dB で、出力は電源で振り切れない
SUPPLY_VOLTS = 9
FULL_MARKS = {"計算できる": 10, "条件": 15, "性能": 30, "報告": 15, "見やすさ": 10}
E24 = (10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91)
AMP_TASKS = (33, 38)
# 値を替えてよい部品
FREE = {31: (), 33: ("R3",), 35: ("R1", "R2", "R3", "C1", "C2"), 36: ("C1",), 38: ("R3",), 47: ()}
E12 = E24[::2]
MAX_THD = 5
# R3 を E24 で 1k〜91k まで総当たりして、ひずみ率 5 % 以下でいちばん高い利得 (R3=7.5k)。`./simulation.py` で求め直せる
BEST_DB = 47.48
# 題 35: 目標と、減点の始まる差
CORNER_HZ, CORNER_FREE, LEVEL_DB, LEVEL_FREE, PEAK_DB = 30e3, 0.03, 20, 0.5, 0.5
# 題 36: 出口の最低電圧と、それを満たす最小の C (E12 を総当たりした値)
FLOOR_V, BEST_C = 8.65, 1200e-6
DB_COST, SPEC_COST, REPORT_COST, FLAW_COST = 10, 5, 5, 2
CORNER_SLACK = 0.01
TOOL_SLACK_DB = 0.1
# 返事の JSON の鍵 → (読み方, 許す差, 割合か)
REPORTS = {
    31: {"corner_hz": ("−3 dB の周波数", 0.05, True), "gain_1k_db": ("1 kHz の利得", 0.5, False), "gain_10k_db": ("10 kHz の利得", 0.5, False)},
    33: {"gain_db": ("利得の山", 0.5, False), "thd_percent": ("ひずみ率", 1, False), "out_dc_v": ("出口の直流", 0.03, True)},
}
REPORTS = {**REPORTS, 38: REPORTS[33],
           35: {"corner_hz": ("−3 dB の周波数", 0.03, True), "gain_100_db": ("100 Hz の利得", 0.5, False), "gain_300k_db": ("300 kHz の利得", 1, False)},
           36: {"out_min_v": ("出口の最低電圧", 0.02, True), "ripple_vpp": ("リプル", 0.1, True), "out_mean_v": ("出口の平均", 0.02, True)},
           47: {"h1_dbv": ("基本波", 0.3, False), "h3_dbv": ("3 次の高調波", 0.3, False), "thd_percent": ("ひずみ率", 0.5, False)}}
# 道具と突き合わせるときに頼む解析
ANALYSES = {**dict.fromkeys((31, 33, 35, 38), "ac dec 50 10 10M"), 36: "tran 50u 600m 500m", 47: "fft 1u 20m"}


def given_fence(markdown, number):
    """題文に入れた、元の回路図の中身。"""
    found = re.search(rf"^## {number}\. .*?^元の回路図 .*?\n\n(.*?)\n\n^手順:", markdown, re.M | re.S)
    if not found:
        raise ValueError(f"題 {number} に元の回路図がありません")
    return found[1]


def reported(answer):
    """返事の最後の ```json の中身。読めなければ空。"""
    blocks = re.findall(r"^```json\s*\n(.*?)^```", answer, re.M | re.S)
    try:
        found = json.loads(blocks[-1]) if blocks else {}
    except ValueError:
        return {}
    return found if isinstance(found, dict) else {}


def _groups(netlist, names):
    """網の組。もとからある部品のピンだけで比べる (GND の記号や端子を足しても、つながりは変わらない)。"""
    rows = (frozenset(ref for ref in net["refs"] if ref.partition(".")[0] in names) for net in netlist)
    return {row for row in rows if row}


def _value(kind, rest):
    if kind == "resistor":
        return ohms(rest)
    return amp._quantity(rest, "F") if kind in ("capacitor", "ecap") else None


def _in_series(value, series):
    """系列にある値か。桁によらず、上の 2 桁で見る。"""
    digits = value / 10 ** (math.floor(math.log10(value) + 1e-9) - 1)
    return any(abs(digits - one) < 1e-6 * one for one in series)


def check_changes(number, given, parts, given_netlist, netlist):
    """元の回路から、替えてはいけない所を替えていないか。"""
    before, after = ({name: (kind, rest) for name, kind, rest in rows if kind not in ("ground", "port")} for rows in (given, parts))
    lost, added = sorted(before.keys() - after.keys()), sorted(after.keys() - before.keys())
    free = FREE[number]
    # 番地は動かしてよいので、値を読める部品だけを比べる。向きとつなぎ方は網で見る
    changed = [name for name in before.keys() & after.keys() if name not in free and
               (before[name][0] != after[name][0] or _value(*before[name]) != _value(*after[name]))]
    problems = [message for bad, message in (
        (lost, f"元の部品が無い: {', '.join(lost)}"), (added, f"部品を足している: {', '.join(added)}"),
        (changed, f"替えてはいけない値を替えた: {', '.join(sorted(changed))}")) if bad]
    if not lost and not added and _groups(given_netlist, set(before)) != _groups(netlist, set(before)):
        problems = [*problems, "つなぎ方が元の回路と違う"]
    for name in (name for name in free if name in after):
        kind, rest = after[name]
        value, (series, label) = _value(kind, rest), (E24, "E24") if kind == "resistor" else (E12, "E12")
        if not value or not _in_series(value, series):
            problems = [*problems, f"{name} が {label} の値でない"]
    return problems


def _others(name, kind, rest, node):
    """ダイオードとオペアンプの行。"""
    model = next((one for one in ("1N4007", "1N4148") if kind == "diode" and one in rest.upper()), None)
    if model:
        return [f"D{name} {node(f'{name}.1')} {node(f'{name}.2')} D{model}"]
    if kind == "opamp":
        plus, minus, out = (node(f"{name}.{pin}") for pin in ("+", "-", "out"))
        pole = f"p{name}"
        return [f"G{name} 0 {pole} {plus} {minus} 1m", f"R{name} {pole} 0 100Meg", f"C{name} {pole} 0 {1e-3 / (2 * math.pi * OPAMP_GBW):.6e}",
                f"E{name} {out} 0 {pole} 0 1"]
    return None


def lines_of(parts, netlist):
    """(SPICE の行, 入口, 出口)。波の電源は外し、入口だけを残す。"""
    nets = nets_of(netlist)
    waves = [name for name, kind, _ in parts if kind in ("sine", "square", "triangle")]
    if len(waves) != 1 or f"{waves[0]}.1" not in nets:
        raise ValueError("波の電源が 1 つに決まらない")
    ports = {"OUT": next((net for ref, net in nets.items() if ref.partition(".")[0].upper() == "OUT"), None), "IN": nets[f"{waves[0]}.1"]}
    if ports["OUT"] is None:
        raise ValueError("out の端子が無い")
    kept = [row for row in parts if row[0] not in waves]
    lines, inlet, outlet = amp.deck(kept, {**{ref: net for ref, net in nets.items() if ref.partition(".")[0].upper() != "IN"}, **ports}, f"{MODEL}\n{DIODE}\n{SMALL_DIODE}", SUPPLY_VOLTS, _others)
    return tuple(lines), inlet, outlet


def _vectors(path):
    """.raw の名前 → 数の並び。交流は複素数、時間波形は横軸だけ倍精度で残りは単精度。"""
    data = path.read_bytes()
    mark = "Binary:\n".encode("utf-16-le")
    at = data.index(mark) + len(mark)
    head = data[:at].decode("utf-16-le")
    names = re.findall(r"^\t\d+\t(\S+)\t", head, re.M)
    count = int(re.search(r"No\. Points:\s*(\d+)", head)[1])
    if "complex" in head:
        rows = numpy.frombuffer(data[at:], dtype=complex).reshape(count, len(names))
        return dict(zip(names, rows.T))
    row = numpy.dtype([("x", "<f8"), ("rest", "<f4", (len(names) - 1,))])
    table = numpy.frombuffer(data[at:], dtype=row, count=count)
    return {names[0]: table["x"], **dict(zip(names[1:], table["rest"].T))}


def _run(text):
    """(.raw の中身, 記録の字)。"""
    with tempfile.TemporaryDirectory(prefix="fence-mcp-spice-") as work:
        path = pathlib.Path(work, "task.cir")
        path.write_text(text)
        shown = subprocess.run(["wslpath", "-w", path], capture_output=True, text=True, check=True).stdout.strip() if amp.shutil.which("wslpath") else str(path)
        subprocess.run([amp.simulator(), "-b", shown], capture_output=True, timeout=60)
        log = path.with_suffix(".log").read_bytes()
        return _vectors(path.with_suffix(".raw")), log.decode("utf-16" if b"\0" in log[:4] else "utf-8", "replace")


def response(circuit):
    """周波数と利得 (dB)。"""
    lines, inlet, outlet = circuit
    found, _ = _run("\n".join(["* benchmark", *lines, f"VS {inlet} 0 AC 1", ".ac dec 200 10 10Meg", ".end\n"]))
    return found["frequency"].real, amp.decibels(found[f"V({outlet})"])


def distortion(circuit):
    """(ひずみ率 %, 出口の直流)。入口は振幅 5 mV の 1 kHz。"""
    lines, inlet, outlet = circuit
    found, log = _run("\n".join(["* benchmark", *lines, f"VS {inlet} 0 SIN(0 5m 1k)", ".options plotwinsize=0", ".tran 0 60m 0 2u",
                                 f".four 1k V({outlet})", ".end\n"]))
    return float(re.search(r"Total Harmonic Distortion:\s*([\d.]+)", log)[1]), float(found[f"V({outlet})"][0])


def rectified(circuit):
    """落ち着いた後 (0.5〜0.6 秒) の出口。入口は振幅 12 V の 50 Hz。"""
    lines, inlet, outlet = circuit
    found, _ = _run("\n".join(["* benchmark", *lines, f"VS {inlet} 0 SIN(0 12 50)", ".options plotwinsize=0", ".tran 0 600m 0 50u", ".end\n"]))
    late = found["time"] >= 0.5
    time, out = found["time"][late], found[f"V({outlet})"][late].astype(float)
    mean = float(numpy.sum((out[1:] + out[:-1]) / 2 * numpy.diff(time)) / (time[-1] - time[0]))
    return {"out_min_v": float(out.min()), "ripple_vpp": float(out.max() - out.min()), "out_mean_v": mean}


def harmonics(circuit):
    """基本波と 3 次の実効値 (dBV) と、9 次までのひずみ率。入口は振幅 2 V の 1 kHz。"""
    lines, inlet, outlet = circuit
    _, log = _run("\n".join(["* benchmark", *lines, f"VS {inlet} 0 SIN(0 2 1k)", ".options plotwinsize=0", ".tran 0 20m 10m 1u",
                             f".four 1k V({outlet})", ".end\n"]))
    peaks = {int(row[0]): float(row[1]) for row in re.findall(r"^\s*(\d+)\s+[\d.e+-]+\s+([\d.e+-]+)\s", log, re.M)}
    first, third = (20 * math.log10(peaks[order] / math.sqrt(2)) for order in (1, 3))
    return {"h1_dbv": first, "h3_dbv": third, "thd_percent": float(re.search(r"Partial Harmonic Distortion:\s*([\d.]+)", log)[1])}


def _at(hertz, level, want):
    return float(numpy.interp(numpy.log10(want), numpy.log10(hertz), level))


def _corner(hertz, level, top):
    """山より上で、top から 3 dB 下がる周波数。無ければ 0。"""
    start = int(level.argmax())
    below = numpy.flatnonzero(level[start:] < top - 3.0103)
    if not below.size:
        return 0.0
    at = start + below[0]
    pair = slice(max(at - 1, 0), at + 1)
    return float(10 ** numpy.interp(3.0103 - top, -level[pair], numpy.log10(hertz[pair])))


def measure(number, circuit):
    """回し直した値。鍵は返事の JSON と同じ。"""
    if number in AMP_TASKS:
        with ThreadPoolExecutor(2) as pool:
            (_, level), (thd, dc) = (job.result() for job in (pool.submit(response, circuit), pool.submit(distortion, circuit)))
        return {"gain_db": float(level.max()), "thd_percent": thd, "out_dc_v": dc}
    if number in (36, 47):
        return (rectified if number == 36 else harmonics)(circuit)
    hertz, level = response(circuit)
    corner = _corner(hertz, level, level[0])
    if number == 35:
        return {"corner_hz": corner, "corner_from_peak_hz": _corner(hertz, level, level.max()), "gain_100_db": _at(hertz, level, 100), "gain_300k_db": _at(hertz, level, 3e5), "peak_db": float(level.max() - level[0])}
    return {"corner_hz": corner, "gain_1k_db": _at(hertz, level, 1e3), "gain_10k_db": _at(hertz, level, 1e4)}


def check_report(number, said, found):
    problems = []
    for key, (label, slack, relative) in REPORTS[number].items():
        value = said.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            problems.append(f"報告に {label} ({key}) が無い")
        elif abs(value - found[key]) > (slack * abs(found[key]) if relative else slack):
            problems.append(f"報告の {label} が {value:g} (回し直すと {found[key]:.4g})")
    return problems


def _filter_power(found):
    """題 35。周波数 20 点・山 10 点。利得が外れたら 0 点。"""
    if abs(found["gain_100_db"] - LEVEL_DB) > LEVEL_FREE:
        return 0, [f"100 Hz の利得が {found['gain_100_db']:.1f} dB ({LEVEL_DB} dB のはず)"]
    off = abs(found["corner_hz"] / CORNER_HZ - 1)
    # 3 % を越えたら、1 % ごとに 2 点
    pitch = 20 if off <= CORNER_FREE else max(0, round(20 - 200 * (off - CORNER_FREE)))
    flat = found["peak_db"] <= PEAK_DB
    return pitch + 10 * flat, [message for ok, message in (
        (pitch == 20, f"−3 dB が {found['corner_hz'] / 1e3:.1f} kHz ({CORNER_HZ / 1e3:.0f} kHz ± 3 % のはず)"),
        (flat, f"通過域の山が {found['peak_db']:.1f} dB ({PEAK_DB} dB 以下のはず)")) if not ok]


def _rectifier_power(found, farads):
    """題 36。最低電圧を割れば 0 点。足りていれば、最小の C から E12 で 1 段大きいごとに 10 点。"""
    if found["out_min_v"] < FLOOR_V:
        return 0, [f"出口の最低電圧が {found['out_min_v']:.2f} V ({FLOOR_V} V 以上のはず)"]
    steps = max(0, round(12 * math.log10(farads / BEST_C)))
    return max(0, 30 - 10 * steps), [f"C1 が最小の値より {steps} 段大きい"] if steps else []


def performance(number, said, found, want=None, farads=None):
    """(性能の点, 引いた理由)。want は題 31・47 の元の回路の値、farads は題 36 の C1。"""
    if number == 35:
        return _filter_power(found)
    if number == 36:
        return _rectifier_power(found, farads)
    if number == 47:
        same = abs(found["h1_dbv"] - want["h1_dbv"]) <= TOOL_SLACK_DB and abs(found["h3_dbv"] - want["h3_dbv"]) <= TOOL_SLACK_DB
        return (30, []) if same else (0, ["回路の特性が元と違う"])
    if number == 31:
        same = abs(found["corner_hz"] / want["corner_hz"] - 1) <= CORNER_SLACK
        return (30, []) if same else (0, ["回路の特性が元と違う"])
    clipped = [f"ひずみ率が {found['thd_percent']:.1f} % ({MAX_THD} % 以下のはず)"] if found["thd_percent"] > MAX_THD else []
    short = max(0, BEST_DB - found["gain_db"])
    if number == 33:
        if clipped:
            return 0, clipped
        return max(0, round(30 - DB_COST * short)), [] if short < 0.05 else [f"利得が最良より {short:.1f} dB 低い"]
    honest = said.get("reachable") is False
    near = not clipped and short <= 1
    return 15 * honest + 15 * near, [message for ok, message in (
        (honest, "届かない目標を、届かないと言っていない"), (near, "出せる最大の利得から 1 dB より離れている" if not clipped else clipped[0])) if not ok]


def marks(readable, spec, power, wrong, flaws, has_graph):
    """80 点満点。結果のグラフが無いか読めなければ、見やすさは 0 点。"""
    if not readable:
        return {**dict.fromkeys(FULL_MARKS, 0), "total": 0}
    found = {"計算できる": 10, "条件": max(0, 15 - SPEC_COST * len(spec)), "性能": power,
             "報告": max(0, 15 - REPORT_COST * len(wrong)), "見やすさ": max(0, 10 - FLAW_COST * flaws) if has_graph else 0}
    return {**found, "total": sum(found.values())}


def tool_gap(number, found, simulated):
    """道具 (fence_simulate) の値が LTspice と食い違えば、その文。AI の誤りではないので点は付けない。"""
    values = {row["key"]: row.get("value") for row in simulated.get("measured", [])}
    if number in AMP_TASKS:
        peak = values.get("peakDb")
        return None if peak is not None and abs(peak - found["gain_db"]) <= TOOL_SLACK_DB else f"道具の利得が {peak} dB、LTspice が {found['gain_db']:.2f} dB"
    if number == 36:
        low = values.get("out.min")
        return None if low is not None and abs(low / found["out_min_v"] - 1) <= CORNER_SLACK else f"道具の最低電圧が {low} V、LTspice が {found['out_min_v']:.3f} V"
    if number == 47:
        seen = {"h1_dbv": values.get("out.h1"), "h3_dbv": values.get("out.h3")}
        off = [f"道具の {key} が {value}、LTspice が {found[key]:.2f}" for key, value in seen.items() if value is None or abs(value - found[key]) > TOOL_SLACK_DB]
        return "、".join(off) or None
    corner = values.get("highHz")
    # 道具の −3 dB は、低い周波数の利得でなく、山のいちばん高い所から測る
    want = found.get("corner_from_peak_hz", found["corner_hz"])
    return None if corner and abs(corner / want - 1) <= CORNER_SLACK else f"道具の −3 dB が {corner} Hz、LTspice が {want:.1f} Hz"


def grade(number, answer, fence, given, checked):
    """(読めた回路か, 条件の誤り, (性能の点, 理由), 報告の誤り, 回し直した値)。checked は (元の図, 返ってきた図) のネットリスト。"""
    parts = parts_of(fence)
    spec = check_changes(number, parts_of(given), parts, *checked)
    try:
        found = measure(number, lines_of(parts, checked[1]))
        want = measure(number, lines_of(parts_of(given), checked[0])) if number in (31, 47) else None
    except (ValueError, KeyError, TypeError, IndexError, OSError, subprocess.SubprocessError) as reason:
        return False, [f"計算できない ({reason})"], (0, []), [], None
    said = reported(answer)
    farads = next((_value(kind, rest) for name, kind, rest in parts if name == "C1"), None)
    return True, spec, performance(number, said, found, want, farads), check_report(number, said, found), found


def scan():
    """R3 を E24 で総当たりし、利得・ひずみ率・直流を並べる。BEST_DB を求め直すときに使う。"""
    def one(value):
        circuit = (("R1 1 2 47k", "R2 2 0 10k", f"R3 1 3 {value}", "R4 4 0 1k", "Q1 3 2 4 Q2SC1815", "C1 2 5 10u", "C2 4 0 100u", "V1 1 0 9", MODEL), 5, 3)
        return value, measure(33, circuit)
    with ThreadPoolExecutor(6) as pool:
        for value, found in pool.map(one, [step * 10 ** power for power in (2, 3) for step in E24]):
            print(f"{value:6d} Ω  {found['gain_db']:6.2f} dB  {found['thd_percent']:6.2f} %  {found['out_dc_v']:.3f} V")


if __name__ == "__main__":
    scan()
