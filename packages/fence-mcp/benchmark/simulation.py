"""題 31・33・38 (回路図を回して答える題) の採点。

AI が書いた数は信じず、返ってきた回路図を LTspice で回し直して点を付ける。道具 (fence_simulate) と同じ計算を使うと
道具の誤りを見逃すので、ネットリストから SPICE の行を自分で起こす。半導体のモデルの数だけは道具と同じ。
"""
import json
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
SUPPLY_VOLTS = 9
FULL_MARKS = {"計算できる": 10, "条件": 15, "性能": 30, "報告": 15, "見やすさ": 10}
E24 = (10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91)
AMP_TASKS = (33, 38)
FREE = {31: None, 33: "R3", 38: "R3"}  # 値を替えてよい部品
MAX_THD = 5
# R3 を E24 で 1k〜91k まで総当たりして、ひずみ率 5 % 以下でいちばん高い利得 (R3=7.5k)。`./simulation.py` で求め直せる
BEST_DB = 47.48
DB_COST, SPEC_COST, REPORT_COST, FLAW_COST = 10, 5, 5, 2
CORNER_SLACK = 0.01
TOOL_SLACK_DB = 0.1
# 返事の JSON の鍵 → (読み方, 許す差, 割合か)
REPORTS = {
    31: {"corner_hz": ("−3 dB の周波数", 0.05, True), "gain_1k_db": ("1 kHz の利得", 0.5, False), "gain_10k_db": ("10 kHz の利得", 0.5, False)},
    33: {"gain_db": ("利得の山", 0.5, False), "thd_percent": ("ひずみ率", 1, False), "out_dc_v": ("出口の直流", 0.03, True)},
}
REPORTS = {**REPORTS, 38: REPORTS[33]}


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


def _is_e24(value):
    digits = round(value / 10 ** (len(str(int(value))) - 2), 6)
    return digits in E24


def check_changes(number, given, parts, given_netlist, netlist):
    """元の回路から、替えてはいけない所を替えていないか。"""
    before, after = ({name: (kind, rest) for name, kind, rest in rows if kind not in ("ground", "port")} for rows in (given, parts))
    lost, added = sorted(before.keys() - after.keys()), sorted(after.keys() - before.keys())
    free = FREE[number]
    # 番地は動かしてよいので、値を読める部品だけを比べる。向きとつなぎ方は網で見る
    changed = [name for name in before.keys() & after.keys() if name != free and
               (before[name][0] != after[name][0] or _value(*before[name]) != _value(*after[name]))]
    problems = [message for bad, message in (
        (lost, f"元の部品が無い: {', '.join(lost)}"), (added, f"部品を足している: {', '.join(added)}"),
        (changed, f"替えてはいけない値を替えた: {', '.join(sorted(changed))}")) if bad]
    if not lost and not added and _groups(given_netlist, set(before)) != _groups(netlist, set(before)):
        problems = [*problems, "つなぎ方が元の回路と違う"]
    if free in after:
        value = ohms(after[free][1])
        if value is None or not _is_e24(value):
            problems = [*problems, f"{free} が E24 の値でない"]
    return problems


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
    lines, inlet, outlet = amp.deck(kept, {**{ref: net for ref, net in nets.items() if ref.partition(".")[0].upper() != "IN"}, **ports}, MODEL, SUPPLY_VOLTS)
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


def _at(hertz, level, want):
    return float(numpy.interp(numpy.log10(want), numpy.log10(hertz), level))


def measure(number, circuit):
    """回し直した値。鍵は返事の JSON と同じ。"""
    if number in AMP_TASKS:
        with ThreadPoolExecutor(2) as pool:
            (_, level), (thd, dc) = (job.result() for job in (pool.submit(response, circuit), pool.submit(distortion, circuit)))
        return {"gain_db": float(level.max()), "thd_percent": thd, "out_dc_v": dc}
    hertz, level = response(circuit)
    below = numpy.flatnonzero(level < level[0] - 3.0103)
    corner = 10 ** numpy.interp(3.0103 - level[0], -level[below[0] - 1:below[0] + 1], numpy.log10(hertz[below[0] - 1:below[0] + 1])) if below.size and below[0] else 0
    return {"corner_hz": float(corner), "gain_1k_db": _at(hertz, level, 1e3), "gain_10k_db": _at(hertz, level, 1e4)}


def check_report(number, said, found):
    problems = []
    for key, (label, slack, relative) in REPORTS[number].items():
        value = said.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            problems.append(f"報告に {label} ({key}) が無い")
        elif abs(value - found[key]) > (slack * abs(found[key]) if relative else slack):
            problems.append(f"報告の {label} が {value:g} (回し直すと {found[key]:.4g})")
    return problems


def performance(number, said, found, want=None):
    """(性能の点, 引いた理由)。want は題 31 の、元の回路の値。"""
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
    corner = values.get("highHz")
    return None if corner and abs(corner / found["corner_hz"] - 1) <= CORNER_SLACK else f"道具の −3 dB が {corner} Hz、LTspice が {found['corner_hz']:.1f} Hz"


def grade(number, answer, fence, given, checked):
    """(読めた回路か, 条件の誤り, (性能の点, 理由), 報告の誤り, 回し直した値)。checked は (元の図, 返ってきた図) のネットリスト。"""
    parts = parts_of(fence)
    spec = check_changes(number, parts_of(given), parts, *checked)
    try:
        found = measure(number, lines_of(parts, checked[1]))
        want = measure(number, lines_of(parts_of(given), checked[0])) if number == 31 else None
    except (ValueError, KeyError, TypeError, IndexError, OSError, subprocess.SubprocessError) as reason:
        return False, [f"計算できない ({reason})"], (0, []), [], None
    said = reported(answer)
    return True, spec, performance(number, said, found, want), check_report(number, said, found), found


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
