"""題 11〜14 (回路図のほかの図) の採点。(値の誤り, つなぎ方の誤り) を返す。

回路図の題と同じく、番地や見た目は見ずに、fence_check のネットリストと読み値から確かめる。
"""
import math
import re

from scoring import ohms
from wiring import led_paths, nets_of

# 番号 → フェンスの綴り。+ でつないだ題は、2 枚を 1 つずつ描かせる
FENCES = {11: "bread", 12: "perf", 13: "copper", 14: "vna", 15: "bread", 16: "perf", 22: "circuit+bread"}

LED_OHMS = (270, 330)
Z0_LIMITS = (48, 52)
CORNER_DB, DB_SLACK = -3.01, 0.2
PLUS = re.compile(r"\+|\+?5V|V\+|VCC|VDD|VBUS|OUT\+", re.I)
MINUS = re.compile(r"[-−]|GND|G|0V|V-|VSS|OUT-", re.I)


def _plain(fence):
    """コメントと題を除いた行。"""
    return "\n".join(re.sub(r"(^|\s)#.*", "", row) for row in fence.splitlines() if not row.startswith("title"))


def _section(fence, name):
    """`name:` の中身 (同じ行に書いた分も含む)。"""
    found = re.search(rf"^{name}:(.*(?:\n[ \t].*|\n(?=\n))*)", _plain(fence), re.M)
    return found[1] if found else ""


def placed_parts(fence):
    """(ID, 種類, 残り) の並び。1 行で書いた部品も、`type:` のマップで書いた部品も読む。"""
    blocks = re.findall(r"^  ([\w-]+):[ \t]*(.*(?:\n {3,}.*)*)", _section(fence, "parts"), re.M)
    rows = []
    for name, body in blocks:
        typed = re.search(r"\btype:\s*[\"']?([\w-]+)", body)
        kind = typed[1] if typed else (re.match(r"[\"']?([\w-]+)", body) or [None, ""])[1]
        rows.append((name, kind, re.sub(r"[\"',{}\[\]]", " ", body)))
    return rows


def _missing(checks):
    return [message for passed, message in checks if not passed]


def _pins(nets, pattern, skip):
    """ピンの名前が pattern に合う、電源の側の網。"""
    return {net for ref, net in nets.items()
            if pattern.fullmatch(ref.partition(".")[2]) and ref.partition(".")[0] not in skip}


def _lamp(number, fence, figure):
    parts = placed_parts(fence)
    lamps = [name for name, kind, _ in parts if kind == "led"]
    resistors = [(name, ohms(rest)) for name, kind, rest in parts if kind == "resistor"]
    low, high = LED_OHMS
    spec = _missing([
        (len(lamps) == 1, f"LED が {len(lamps)} 個 (正しくは 1 個)"),
        (len(resistors) == 1, f"抵抗が {len(resistors)} 本 (正しくは 1 本)"),
        *((v is not None and low <= v <= high, f"{name} の値が {v} Ω ({low}〜{high} Ω のはず)") for name, v in resistors),
        (re.search(r"(?<![\d.])5(\.0)?\s?V", _plain(fence)), "電源に 5V と書いていない"),
        (number != 12 or re.search(r"5\s*x\s*7\s*cm|50\s*x\s*70\s*mm", _section(fence, "board"), re.I), "基板が 5x7cm でない"),
    ])
    # LED のピンは A・K と書く図と、1・2 と書く図がある
    nets = {re.sub(r"\.A$", ".1", re.sub(r"\.K$", ".2", ref)): net for ref, net in nets_of(figure["netlist"]).items()}
    own = {*lamps, *(name for name, _ in resistors)}
    plus, minus = _pins(nets, PLUS, own), _pins(nets, MINUS, own)
    if not plus or not minus:
        return spec, ["電源の + か − が、どこにもつながっていない"]
    if plus & minus:
        return spec, ["電源の + と − が短絡している"]
    paths = [p for start in plus for p in led_paths(parts, nets, start, minus) if set(p) & set(lamps)]
    if not paths:
        return spec, ["LED に電流が流れる道が無い (向きか配線の誤り)"]
    names = {name for name, _ in resistors}
    return spec, [] if all(names & set(p) for p in paths) else ["LED に直列の抵抗が無い"]


def z0_ohms(width, height, er):
    """マイクロストリップの特性インピーダンス (Hammerstad の近似。銅の厚みは見ない)。"""
    u = width / height
    even = (er + 1) / 2 + (er - 1) / 2 * ((1 + 12 / u) ** -0.5 + (0.04 * (1 - u) ** 2 if u < 1 else 0))
    if u < 1:
        return 60 / math.sqrt(even) * math.log(8 / u + u / 4)
    return 120 * math.pi / (math.sqrt(even) * (u + 1.393 + 0.667 * math.log(u + 1.444)))


def _number(text, key, default):
    found = re.search(rf"\b{key}:\s*([\d.]+)", text)
    return float(found[1]) if found else default


def _size_mm(text):
    found = re.search(r"([\d.]+)\s*x\s*([\d.]+)\s*(mm|cm)", text, re.I)
    scale = 10 if found and found[3].lower() == "cm" else 1
    return tuple(float(v) * scale for v in found.group(1, 2)) if found else None


def _strip(_, fence, figure):
    board = _section(fence, "board")
    height, er = _number(board, "h", 1.6), _number(board, "er", 4.4)
    lines = re.findall(r"\bline\s+(.*)", _section(fence, "copper"))
    widths = [float(w[-1]) for w in (re.findall(r"([\d.]+)\s*mm", re.split(r"\bgap\b", row)[0]) for row in lines) if w]
    jacks = [name for name, kind, _ in placed_parts(fence) if kind == "sma"]
    low, high = Z0_LIMITS
    spec = _missing([
        (_size_mm(board) == (40, 20), "基板が 40x20mm でない"),
        (height == 1.6 and 4.2 <= er <= 4.7, f"基材が FR-4 の 1.6mm でない (h {height}mm・εr {er})"),
        (widths, "線路が無い"),
        *((low <= z0_ohms(w, height, er) <= high, f"線路の幅 {w}mm は {z0_ohms(w, height, er):.0f} Ω (50 Ω のはず)") for w in widths),
        (len(jacks) == 2, f"SMA が {len(jacks)} 個 (正しくは 2 個)"),
    ])
    nets = nets_of(figure["netlist"])
    hot, shell = ({nets.get(f"{name}.{pin}") for name in jacks} for pin in (1, 2))
    return spec, _missing([
        (len(hot) == 1 and None not in hot, "線路が 2 つの SMA の中心をつないでいない"),
        (len(shell) == 1 and None not in shell and hot != shell, "SMA の外皮が地につながっていない"),
    ])


HERTZ = {"k": 1e3, "M": 1e6, "G": 1e9}
FARADS = {"p": 1e-12, "n": 1e-9, "u": 1e-6, "µ": 1e-6}


def _marks_db(readings, trace):
    """読み値の表から、トレース (`S21 LOGMAG`) の列の dB。"""
    rows = [re.split(r"\s{2,}", line.strip()) for line in readings]
    head = next((row for row in rows if trace in row), None)
    if head is None:
        return []
    at = head.index(trace)
    cells = [row[at] for row in rows if len(row) == len(head) and row is not head]
    return [float(m[1].replace("−", "-")) for m in (re.match(r"([-−]?[\d.]+) dB", cell) for cell in cells) if m]


def _screen(_, fence, figure):
    sweep = re.search(r"([\d.]+)\s*([kMG])(?:Hz)?\s*-\s*([\d.]+)\s*([kMG])", _section(fence, "sweep"))
    ends = (float(sweep[1]) * HERTZ[sweep[2]], float(sweep[3]) * HERTZ[sweep[4]]) if sweep else None
    dut = [row.strip(" -") for row in _section(fence, "dut").splitlines() if row.strip(" -")]
    caps = [re.fullmatch(r"(shunt|series)\s+C\s+([\d.]+)\s*([pnuµ])F?", row) for row in dut]
    values = [float(m[2]) * FARADS[m[3]] for m in caps if m]
    marks = _marks_db(figure["readings"], "S21 LOGMAG")
    return _missing([
        (ends and all(math.isclose(a, b) for a, b in zip(ends, (1e6, 500e6))), "掃引が 1MHz〜500MHz でない"),
        (len(values) == 1 and math.isclose(values[0], 100e-12), "測る物が 100pF のコンデンサー 1 個でない"),
        (re.search(r"\bS21\s+logmag", _section(fence, "traces"), re.I), "S21 の LOGMAG を出していない"),
    ]), _missing([
        (len(dut) == 1 and caps[0] and caps[0][1] == "shunt", "コンデンサーを信号線と GND の間に入れていない"),
        (any(abs(db - CORNER_DB) <= DB_SLACK for db in marks), "−3dB の所にマーカーが無い"),
    ])


CHECKS = {11: _lamp, 12: _lamp, 13: _strip, 14: _screen}


def check_figure(number, fence, figure):
    return CHECKS[number](number, fence, figure)


def _color_flaws(number, fence):
    """電源の線の色 (赤は +、黒は −)。基板 (perf) は、色を書かない線が裸の線なので、書いた色だけを見る。"""
    seen = []
    for row in re.findall(r"^\s*-\s+(.*--.*)$", _section(fence, "wires"), re.M):
        *ends, last = re.split(r"\s+--\s+", row.strip(" \"'"))
        end, _, color = last.partition(" ")
        names = [re.sub(r"^[\w]+\.(?=.)", "", e.strip()) for e in (*ends, end)]
        for pattern, want, side in ((PLUS, "red", "+"), (MINUS, "black", "−")):
            on = any(pattern.fullmatch(n) or re.fullmatch(rf"{'[+]' if side == '+' else '-'}[tb]?\d+", n) for n in names)
            if on and color.strip() != want and (color.strip() or number in (11, 15, 22)):
                seen.append(f"電源の {side} の線が{'赤' if want == 'red' else '黒'}でない")
    return list(dict.fromkeys(seen))


CHAR_HOLES = 0.5  # 注記の 1 文字の幅 (穴の間隔を 1 とする)


def _note_flaws(fence):
    """基板の図の注記。フェンスの書き出しの消し忘れと、同じ行に並べた字の重なり。"""
    notes = _section(fence, "notes")
    texts = sorted((row.lower(), int(col), len(text.strip(" \"'")))
                   for row, col, text in re.findall(r"\btext\s+([a-z]+)(\d+)\b[^:\n]*:\s*(.+)", notes, re.I))
    return _missing([
        (not re.search(r"^\s*-\s+source\b", notes, re.M), "フェンスの中身の書き出し (source) が図に残っている"),
        (not any(a[0] == b[0] and b[1] - a[1] < a[2] * CHAR_HOLES for a, b in zip(texts, texts[1:])), "注記の字どうしが重なる"),
    ])


def _dim_flaws(fence):
    """縦の寸法線が、左右の端の外でコネクタの上を通る。"""
    size = _size_mm(_section(fence, "board")) or (40, 20)
    sides = {side: float(at) for side, at in re.findall(r"\bsma\s+(left|right)\s+([\d.]+)", _section(fence, "parts"))}
    dims = [tuple(map(float, d)) for d in re.findall(r"\bdim\s+(-?[\d.]+),(-?[\d.]+)\s+(-?[\d.]+),(-?[\d.]+)", _section(fence, "notes"))]
    hit = any(x == to_x and side in sides and min(y, to_y) < sides[side] < max(y, to_y)
              for x, y, to_x, to_y in dims for side in ("left" if x < 0 else "right" if x > size[0] else "",))
    return ["寸法線がコネクタに重なる"] if hit else []


DEEPEST_DB = 18  # 題 14 の S21 は 500MHz で約 −18dB
DIVISIONS, USED = 8, 0.5


def _scale_flaws(fence):
    """線が画面の縦の半分も使っていない (手引きの「見せたい物が画面の大半を占める尺度」)。"""
    found = re.search(r"\bS21\s+logmag\s+([\d.]+)\s*dB", _section(fence, "traces"), re.I)
    used = DEEPEST_DB / (DIVISIONS * (float(found[1]) if found else 10))
    return [f"線が画面の縦の {used * 100:.0f}% しか使っていない"] if used < USED else []


def figure_flaws(number, fence, figure):
    """見やすさの減点。崩れの検査が見ない所と、崩れの検査が無い図 (銅張り基板・VNA) での道具のお知らせ。"""
    if number in (11, 12, 15, 16, 22):
        return _color_flaws(number, fence) + _note_flaws(fence)
    return (_dim_flaws if number == 13 else _scale_flaws)(fence) + [f"お知らせ: {' '.join(notice.split())}" for notice in figure.get("notices", [])]
