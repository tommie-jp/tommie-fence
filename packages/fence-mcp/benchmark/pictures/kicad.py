#!/usr/bin/env python3
"""写す題のもとの回路を、KiCad の回路図 (.kicad_sch) に書く。題の図 (*-kicad.png) を作り直すときだけ使う。

使い方: ./kicad.py KiCadの記号のフォルダー 出力のフォルダー
記号は KiCad の公式ライブラリ (Device・power・Transistor_BJT・Transistor_FET。CC-BY-SA 4.0、回路図に使う分は例外で自由)。
位置は 1.27 mm を 1 とし、y は下向き。
"""
import pathlib
import re
import sys
import uuid

GRID = 1.27
NPN, NMOS = "Transistor_BJT:2SC1815", "Transistor_FET:2N7000"
R, C, CP, L = "Device:R", "Device:C", "Device:C_Polarized", "Device:L"
LED, DIODE, ZENER = "Device:LED", "Device:D", "Device:D_Zener"


def power(volts, *spots):
    return [(f"power:{volts}", None, volts, x, y, 0) for x, y in spots]


# (部品 (記号, 番号, 値, x, y, 回転, 反転), 線 (折れ線の点), 端子 (名前, x, y, 向き))
SHEETS = {
    "blinker": (
        [*power("+6V", (0, 0), (12, 0), (20, 0), (32, 0)), *power("GND", (0, 26), (32, 26)),
         (R, "R1", "390", 0, 3, 0), (LED, "D1", "red", 0, 9, 90), (R, "R2", "33k", 12, 3, 0), (R, "R3", "27k", 20, 3, 0),
         (R, "R4", "390", 32, 3, 0), (LED, "D2", "green", 32, 9, 90), (CP, "C1", "22u", 5, 14, 90), (CP, "C2", "33u", 27, 14, 270),
         (NPN, "Q1", "2SC1815", 2, 22, 0, "y"), (NPN, "Q2", "2SC1815", 30, 22, 0)],
        [[(0, 12), (0, 14), (0, 18)], [(0, 14), (2, 14)], [(8, 14), (12, 14)], [(12, 6), (12, 14), (12, 20), (24, 20), (24, 22), (26, 22)],
         [(32, 12), (32, 14), (32, 18)], [(30, 14), (32, 14)], [(24, 14), (20, 14)], [(20, 6), (20, 14), (20, 17), (8, 17), (8, 22), (6, 22)]],
        []),
    "regulator": (
        [*power("GND", (8, 19), (17, 25), (36, 25), (48, 19), (57, 19)),
         (CP, "C1", "220u", 8, 16, 0), (R, "R1", "560", 17, 14, 0), (ZENER, "D1", "6.2V", 17, 22, 270), (NPN, "Q1", "2SD882", 26, 12, 90),
         (R, "R2", "1.5k", 36, 14, 0), (LED, "D2", "blue", 36, 22, 90), (CP, "C2", "47u", 48, 16, 0), (C, "C3", "100n", 57, 16, 0)],
        [[(0, 10), (8, 10), (17, 10), (22, 10)], [(8, 10), (8, 13)], [(17, 10), (17, 11)], [(17, 17), (17, 18), (17, 19)], [(17, 18), (26, 18), (26, 16)],
         [(30, 10), (36, 10), (48, 10), (57, 10), (65, 10)], [(36, 10), (36, 11)], [(36, 17), (36, 19)], [(48, 10), (48, 13)], [(57, 10), (57, 13)]],
        [("VIN", 0, 10, 180), ("OUT", 65, 10, 0)]),
    "relay": (
        [*power("+12V", (24, 0)), *power("GND", (58, 12), (24, 30), (14, 34)),
         (L, "L1", "47m", 24, 9, 0), (DIODE, "D1", "1N4007", 32, 9, 270), (R, "R3", "1.2k", 45, 8, 0), (LED, "D2", "yellow", 45, 15, 90),
         (CP, "C1", "470u", 58, 9, 0), (NMOS, "Q1", "2N7000", 22, 26, 0), (R, "R2", "68k", 14, 31, 0), (R, "R1", "220", 8, 26, 90)],
        [[(24, 0), (24, 4), (24, 6)], [(24, 4), (32, 4), (45, 4), (58, 4), (58, 6)], [(32, 4), (32, 6)], [(45, 4), (45, 5)], [(45, 11), (45, 12)],
         [(24, 12), (24, 14), (24, 20), (24, 22)], [(32, 12), (32, 14), (24, 14)], [(45, 18), (45, 20), (24, 20)], [(11, 26), (14, 26), (18, 26)],
         [(14, 26), (14, 28)], [(2, 26), (5, 26)]],
        [("IN", 2, 26, 180)]),
    "output": (
        [*power("+9V", (12, 0), (24, 0), (40, 2)), *power("GND", (12, 26), (24, 26), (40, 26)),
         (R, "R1", "82k", 12, 5, 0), (R, "R2", "15k", 12, 23, 0), (CP, "C1", "3.3u", 5, 16, 270), (NPN, "Q1", "2SC1815", 22, 16, 0), (R, "R3", "2.7k", 24, 5, 0),
         (NPN, "Q2", "2SC2655", 38, 10, 0), (R, "R4", "560", 24, 23, 0), (R, "R5", "1.8k", 40, 23, 0), (CP, "C2", "330u", 51, 16, 90)],
        [[(12, 0), (12, 2)], [(12, 8), (12, 16), (12, 20)], [(8, 16), (12, 16), (18, 16)], [(-1, 16), (2, 16)], [(24, 0), (24, 2)], [(24, 8), (24, 10), (24, 12)],
         [(24, 10), (34, 10)], [(40, 2), (40, 6)], [(40, 14), (40, 16), (40, 20)], [(40, 16), (48, 16)], [(54, 16), (58, 16)]],
        [("IN", -1, 16, 180), ("OUT", 58, 16, 0)]),
}


def block(text, name):
    """ライブラリの字から、記号 1 つ分を切り出す。"""
    start = text.index(f'\n\t(symbol "{name}"') + 1
    return text[start:text.index("\n\t)", start) + 3]


def symbol(folder, lib_id):
    lib, name = lib_id.split(":")
    text = (folder / f"{lib}.kicad_sym").read_text()
    body = block(text, name)
    parent = re.search(r'\(extends "([^"]+)"\)', body)
    if parent:
        body = block(text, parent[1]).replace(f'"{parent[1]}_', f'"{name}_').replace(f'(symbol "{parent[1]}"', f'(symbol "{name}"', 1)
    return body.replace(f'(symbol "{name}"', f'(symbol "{lib_id}"', 1)


def sheet(folder, name):
    parts, wires, ports = SHEETS[name]
    seed = uuid.uuid5(uuid.NAMESPACE_URL, f"tommie-fence/copies/{name}")
    count = iter(range(10_000))

    def new():
        return uuid.uuid5(seed, str(next(count)))

    def at(x, y, turn=None):
        return f"(at {(x + 30) * GRID:.2f} {(y + 30) * GRID:.2f}{'' if turn is None else f' {turn}'})"

    rows = [f'(kicad_sch (version 20250114) (generator "eeschema") (generator_version "9.0") (uuid "{seed}") (paper "A4")', "(lib_symbols"]
    rows += [symbol(folder, lib_id) for lib_id in dict.fromkeys(part[0] for part in parts)] + [")"]
    ends = {}
    for path in wires:
        for a, b in zip(path, path[1:]):
            rows.append(f'(wire (pts (xy {(a[0] + 30) * GRID:.2f} {(a[1] + 30) * GRID:.2f}) (xy {(b[0] + 30) * GRID:.2f} {(b[1] + 30) * GRID:.2f})) (stroke (width 0) (type default)) (uuid "{new()}"))')
            for end in (a, b):
                ends[end] = ends.get(end, 0) + 1
    rows += [f'(junction {at(*spot)} (diameter 0) (color 0 0 0 0) (uuid "{new()}"))' for spot, many in ends.items() if many > 2]
    for port, x, y, turn in ports:
        rows.append(f'(global_label "{port}" (shape {"output" if port == "OUT" else "input"}) {at(x, y, turn)} (effects (font (size 1.27 1.27)) (justify {"right" if turn else "left"})) (uuid "{new()}"))')
    for number, (lib_id, ref, value, x, y, turn, *flip) in enumerate(parts, 1):
        is_power = ref is None
        is_flat = turn in (90, 270) and lib_id in (R, CP)
        is_pass = lib_id == NPN and turn == 90
        side = -4.5 if flip else 4.5 if lib_id in (NPN, NMOS) else 3.5 if lib_id == LED else 3
        name_at, value_at = [(0, 3.7), (0, 5.2)] if is_flat else [(0, -6.5), (0, -4.6)] if is_pass else [(side, -1), (side, 1)]
        # KiCad は、回した記号と裏返した記号の字の寄せを逆に読む
        justify = "" if is_flat or is_pass else f' (justify {"right" if turn == 90 else "left"})'
        shown = [("Reference", ref or f"#PWR{number:02}", name_at, is_power, justify), ("Value", value, (0, 4 if value == "GND" else -3) if is_power else value_at, False, "" if is_power else justify)]
        # 記号を回すと、字も一緒に回る。横向きに読めるよう、字を戻しておく
        text_turn = 90 if turn in (90, 270) else 0
        fields = " ".join(f'(property "{key}" "{text}" {at(x + dx, y + dy, text_turn)} (effects (font (size 1.27 1.27)){how}{" (hide yes)" if hidden else ""}))' for key, text, (dx, dy), hidden, how in shown)
        table = f'(instances (project "" (path "/{seed}" (reference "{ref or f"#PWR{number:02}"}") (unit 1))))'
        rows.append(f'(symbol (lib_id "{lib_id}") {at(x, y, turn)}{f" (mirror {flip[0]})" if flip else ""} (unit 1) (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no) (uuid "{new()}") {fields} {table})')
    return "\n".join([*rows, ")"]) + "\n"


if __name__ == "__main__":
    symbols, out = map(pathlib.Path, sys.argv[1:3])
    for one in SHEETS:
        out.joinpath(f"{one}.kicad_sch").write_text(sheet(symbols, one))
