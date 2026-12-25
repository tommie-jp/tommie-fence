"""題 41〜45 (オシロ・スペアナ・ロジアナの画面と、グラフ) の採点。(値の誤り, つなぎ方の誤り) を返す。

式や波形の書き方はいくつもあるので、フェンスの字でなく、道具が返す読み値で見る。AI が置かなかった所の値も要るときは、
測定やマーカーの行だけを差し替えたフェンスを read (フェンス → 図の検査結果) に渡して読み直す。
"""
import math
import re

SCREENS = {41: "scope", 42: "spectrum", 43: "logic", 44: "graph", 45: "graph"}
UNITS = {"p": 1e-12, "n": 1e-9, "µ": 1e-6, "u": 1e-6, "m": 1e-3, "": 1, "k": 1e3, "M": 1e6, "G": 1e9}
QUANTITY = re.compile(r"([-−]?\d+(?:\.\d+)?)\s*([pnµumkMG]?)(dBm|dBV|dB|V|Hz|s)?")
VOLT_SLACK, HERTZ_SLACK, DB_SLACK = 0.05, 0.02, 0.5
CHARGED = 2 * (1 - math.exp(-1))  # 2 V へ向かう充電の、時定数 1 つぶん後の電圧
HARMONICS_DBM = {10e6: -7.90, 30e6: -17.44, 50e6: -21.88}  # 振幅 0.1 V の方形波。奇数次は 4/(πn) 倍で、50 Ω の実効値から
QS = (0.5, 0.7, 1, 1.5, 2, 3, 5, 7, 10, 20)
BIT_SEC = 1 / 9600


def quantity(cell):
    """`−7.90 dBm` や `1.00 kHz` の値 (単位の接頭辞を掛けた数)。読めなければ None。"""
    found = QUANTITY.fullmatch(cell.strip())
    return float(found[1].replace("−", "-")) * UNITS[found[2]] if found else None


def cells(line):
    return re.split(r"\s{2,}", line.strip())


def with_section(fence, name, lines):
    """最上位の `name:` を lines に差し替えたフェンス。無ければ最後に足す。"""
    kept = re.sub(rf"^{name}:.*\n(?:(?:[ \t-].*)?\n)*?(?=^\S)", "", fence, flags=re.M)
    return re.sub(r"\n```\s*$", "\n" + "\n".join((f"{name}:", *(f"  - {line}" for line in lines))) + "\n```", kept)


def _missing(checks):
    return [message for passed, message in checks if not passed]


def _near(value, want, slack):
    return value is not None and abs(value - want) <= slack


def _columns(readings, first):
    """見出しの 1 つ目が first の表。(列の名前, 行の並び)。表の続きは、次の見出しか注記まで。"""
    rows = [cells(line) for line in readings]
    at = next((i for i, row in enumerate(rows) if row[0] == first), None)
    if at is None:
        return [], []
    body = []
    for row in rows[at + 1:]:
        if len(row) not in (len(rows[at]), len(rows[at]) + 1):  # カーソルの表は、行の名前の列に見出しが無い
            break
        body.append(row)
    return rows[at][1:], body


def _scope(fence, figure, read):
    """CH1 が 0〜2 V・100 Hz の方形波、CH2 がその時定数 1 ms の充放電。"""
    names, rows = _columns(read(with_section(fence, "measure", ("vmax", "vmin", "freq")))["readings"], "CH")
    found = {row[0]: dict(zip(names, map(quantity, row[1:]))) for row in rows}
    one, two = (found.get(name, {}) for name in ("CH1", "CH2"))
    times, volts = _columns(figure["readings"], "t")
    cursors = {row[0]: dict(zip(("t", *times[-2:]), map(quantity, row[1:]))) for row in volts}
    spec = _missing([
        (_near(one.get("Vmax"), 2, VOLT_SLACK) and _near(one.get("Vmin"), 0, VOLT_SLACK), "CH1 が 0〜2 V の波でない"),
        (_near(one.get("Freq"), 100, 100 * HERTZ_SLACK), "CH1 が 100 Hz でない"),
        (_near(two.get("Vmax"), 1.987, VOLT_SLACK) and _near(two.get("Vmin"), 0.013, VOLT_SLACK), "CH2 がコンデンサーの電圧 (0.01〜1.99 V) でない"),
        (re.search(r"^measure:", fence, re.M), "測定値を出していない"),
    ])
    start, end = (cursors.get(name, {}) for name in ("X1", "X2"))
    gap = None if None in (start.get("t"), end.get("t")) else end["t"] - start["t"]
    return spec, _missing([
        (_near(gap, 1e-3, 2e-5), "カーソルの間が 1 ms でない"),
        (gap is None or _near(end.get("CH2"), CHARGED, 0.04), f"2 本目のカーソルの CH2 が {CHARGED:.2f} V でない (充電の始まりから 1 ms の所でない)"),
    ])


HERTZ = {"k": 1e3, "M": 1e6, "G": 1e9, "": 1}


def _sweep(fence):
    found = re.search(r"^sweep:\s*([\d.]+)\s*([kMG]?)(?:Hz)?\s*-\s*([\d.]+)\s*([kMG]?)", fence, re.M)
    return (float(found[1]) * HERTZ[found[2]], float(found[3]) * HERTZ[found[4]]) if found else None


def _spectrum(fence, _, read):
    """読み値は、題の 3 つの周波数にマーカーを置き直して読む。"""
    _, rows = _columns(read(with_section(fence, "markers", ("10M", "30M", "50M")))["readings"], "M")
    levels = [quantity(row[-1]) for row in rows]
    spec = _missing([
        (all(math.isclose(a, b) for a, b in zip(_sweep(fence) or (0, 0), (100e3, 100e6))), "掃引が 100 kHz〜100 MHz でない"),
        (re.search(r"^device:\s*[\"']?tinysa", fence, re.M), "tinySA の画面でない"),
        *((_near(level, want, DB_SLACK), f"{hertz / 1e6:.0f} MHz のレベルが {want} dBm でない")
          for (hertz, want), level in zip(HARMONICS_DBM.items(), levels or (None,) * 3)),
    ])
    return spec, []


def _spectrum_marks(figure):
    _, rows = _columns(figure["readings"], "M")
    seen = [quantity(row[1]) for row in rows]
    return _missing([(any(one is not None and abs(one / hertz - 1) < 0.01 for one in seen), f"{hertz / 1e6:.0f} MHz にマーカーが無い") for hertz in HARMONICS_DBM])


def _logic(fence, figure, _):
    text = " ".join(figure["readings"])
    decoded = re.search(r"\(uart (\S+) (\S+)\):(.*)", text)
    letters = re.findall(r"('.'|0x[0-9A-Fa-f]{2})@", decoded[3]) if decoded else []
    said = "".join(chr(int(one, 16)) if one.startswith("0x") else one[1] for one in letters)
    spec = _missing([
        (decoded and decoded[1] == "9600", "読み下しが 9600 bps でない"),
        (decoded and decoded[2] == "8N1", "読み下しが 8N1 でない"),
        (not letters or not any(one.startswith("0x") for one in letters), "読み下しが文字でなく 16 進のまま"),
        (re.search(r"^trigger:.*\bfalling\b", fence, re.M), "トリガーがスタートビットの立ち下がりでない"),
    ])
    return spec, [] if said == "OK" else [f"読み下しが OK でない ({said or '何も読めていない'})"]


def _values(row):
    """読み値の 1 行の値を全部。戻りのある曲線は 1 つの欄に `5.00 V / 0 V` と並ぶ。"""
    return [value for cell in row[1:] for value in map(quantity, cell.split(" / ")) if value is not None]


def _table(readings):
    """横軸の値が縦に並ぶ表 (行ごとに値の並び)。"""
    rows = [cells(line) for line in readings[1:]]
    return {quantity(row[0]): _values(row) for row in rows if quantity(row[0]) is not None}


def _hysteresis(fence, figure, read):
    found = _table(read(with_section(fence, "notes", ("mark 1.8", "mark 2.2", "mark 2.8", "mark 3.2")))["readings"])

    def levels(volts):
        return {round(value) for value in found.get(volts, []) if min(abs(value), abs(value - 5)) <= VOLT_SLACK}
    spec = _missing([
        (levels(1.8) == {5}, "入力が 2 V より低い所で、出力が 5 V だけでない"),
        (levels(3.2) == {0}, "入力が 3 V より高い所で、出力が 0 V だけでない"),
    ])
    both = levels(2.2) == levels(2.8) == {0, 5}
    marked = any(set(map(round, values)) == {0, 5} for values in _table(figure["readings"]).values())
    return spec, _missing([(both, "入力 2〜3 V の間で、出力が 5 V と 0 V の 2 通りになっていない"),
                           (marked, "2 つのしきい値の間に、読み値の印が無い")])


def _gain_db(ratio, q):
    """共振の周波数の ratio 倍での、2 次ローパスの利得。"""
    return -10 * math.log10((1 - ratio ** 2) ** 2 + (ratio / q) ** 2)


def _family(readings):
    """曲線群の表。周波数 → その列の dB の並び。"""
    head = next((row for row in map(cells, readings) if len(row) > 1 and all(quantity(cell) is not None for cell in row[1:])
                 and "Hz" in row[1]), None)
    if head is None:
        return {}
    body = [row for row in map(cells, readings) if len(row) == len(head) and row is not head and row != head]
    return {quantity(hertz): sorted(value for value in (quantity(row[at]) for row in body) if value is not None) for at, hertz in enumerate(head) if at}


def _curves(fence, figure, read):
    found = _family(read(with_section(fence, "notes", ("mark 500", "mark 1k", "mark 2k")))["readings"])

    def matches(hertz):
        want = sorted(_gain_db(hertz / 1e3, q) for q in QS)
        seen = found.get(hertz, [])
        return len(seen) == len(want) and all(abs(a - b) <= DB_SLACK for a, b in zip(seen, want))
    count = len(found.get(1e3, []))
    spec = _missing([
        (count == len(QS), f"曲線が {count} 本 ({len(QS)} 本のはず)"),
        (matches(1e3), "1 kHz の利得が 20log10(Q) になっていない"),
        (matches(500) and matches(2e3), "500 Hz か 2 kHz の利得が、2 次ローパスの式と合わない"),
        (re.search(r"^x:.*\blog\b", fence, re.M), "横軸が対数でない"),
    ])
    return spec, [] if any(abs(hertz - 1e3) < 1 for hertz in _family(figure["readings"])) else ["1 kHz に読み値の印が無い"]


CHECKS = {41: _scope, 42: _spectrum, 43: _logic, 44: _hysteresis, 45: _curves}


def check_screen(number, fence, figure, read):
    """read は、フェンスを道具に渡して、1 枚目の図の検査結果を返す関数。"""
    if not figure.get("readings"):
        return [], ["読み値が無い"]
    spec, wiring = CHECKS[number](fence, figure, read)
    return spec, wiring + (_spectrum_marks(figure) if number == 42 else [])


CHAR_WIDTH, CHAR_HEIGHT = 0.016, 0.05  # グラフの中の字 1 つの大きさ (枠の幅と高さに対する割合)


def _place(text, axis):
    """軸の値の、枠の中の位置 (0〜1)。範囲を書いていない軸か、読めない値なら None。"""
    log, low, high = axis
    value = quantity(text)
    if value is None or (log and value <= 0):
        return None
    scale = math.log10 if log else float
    return (scale(value) - scale(low)) / (scale(high) - scale(low))


def _axis(fence, name):
    found = re.search(rf"^{name}:.*?(\blog\b)?\s*([-−]?[\d.]+[a-zµ]?)\.\.([-−]?[\d.]+[a-zMGµ]?)\s*$", fence, re.M)
    return (bool(found[1]), quantity(found[2]), quantity(found[3])) if found else None


def _texts_overlap(fence):
    """グラフの中に置いた字 (`text x y: …`) どうしが重なるか。"""
    axes = _axis(fence, "x"), _axis(fence, "y")
    if None in axes:
        return False
    rows = [(*(_place(at, axis) for at, axis in zip((x, y), axes)), len(words.strip(" \"'")))
            for x, y, words in re.findall(r"^\s*-\s+text\s+(\S+)\s+([^\s:]+)[^:\n]*:\s*(.+)$", fence, re.M)]
    rows = [row for row in rows if None not in row]
    return any(abs(a[0] - b[0]) < CHAR_WIDTH * (a[2] + b[2]) / 2 and abs(a[1] - b[1]) < CHAR_HEIGHT for i, a in enumerate(rows) for b in rows[i + 1:])


def screen_flaws(fence, figure):
    """見やすさの減点。この図には崩れの検査が無いので、道具のお知らせと、グラフの中の字の重なりを数える。
    字の重なりは、graph-fence 0.14.0 からお知らせも言う。同じ崩れを 2 回は引かない。"""
    notices = [" ".join(notice.split()) for notice in figure.get("notices", [])]
    is_told = any("字が重なって読めない" in notice for notice in notices)
    return [*(f"お知らせ: {notice}" for notice in notices),
            *(["グラフの中の字どうしが重なる"] if not is_told and _texts_overlap(fence) else [])]
