import pathlib
import unittest

from hard import BIG_VALUES, big_nets, check_big, check_board_blinker, check_pair

README = (pathlib.Path(__file__).parent / "README.ja.md").read_text()
WANT = big_nets(README)
KINDS = {"Q": "npn", "R": "resistor", "C": "capacitor", "V": "capacitor-var", "D": "diode", "S": "speaker", "T": "transformer"}
PARTS = [(name, KINDS[name[0]], f"1,1 {value}") for name, value in BIG_VALUES.items()] + [("G", "ground", "1,1")]
SPELL = {"B": "base", "C": "collector", "E": "emitter", "w": "wiper", "K": "2", "A": "1"}


def drawn(want):
    def spell(ref):
        name, _, pin = ref.partition(".")
        return f"{name}.{SPELL.get(pin, pin)}" if name[0] in "QVD" else ref
    return [{"name": n, "refs": [*map(spell, refs), *(["G"] if n == "GND" else [])]} for n, refs in want.items()]


class BigTest(unittest.TestCase):
    def test_table_uses_every_part_and_no_pin_twice(self):
        refs = [ref for refs in WANT.values() for ref in refs]
        self.assertEqual(len(refs), len(set(refs)))
        self.assertEqual({ref.partition(".")[0] for ref in refs}, set(BIG_VALUES))
        for name in BIG_VALUES:
            count = {"Q": 3, "T": 5 if name in ("T6", "T7") else 4}.get(name[0], 3 if name == "VR1" else 2)
            self.assertEqual(sum(ref.startswith(f"{name}.") for ref in refs), count, name)

    def test_accepts_table_and_flipped_resistor(self):
        self.assertEqual(check_big(PARTS, drawn(WANT), WANT), ([], []))
        flipped = drawn({n: [{"R1.1": "R1.2", "R1.2": "R1.1"}.get(r, r) for r in refs] for n, refs in WANT.items()})
        self.assertEqual(check_big(PARTS, flipped, WANT), ([], []))

    def test_joins_supply_symbols_of_same_voltage(self):
        nets = [n for n in drawn(WANT) if n["name"] != "VCC"]
        nets += [{"name": f"V{i}", "refs": [ref, f"V_{i}"]} for i, ref in enumerate(WANT["VCC"])]
        symbols = [(f"V_{i}", "vcc", "1,1 9V") for i in range(len(WANT["VCC"]))]
        self.assertEqual(check_big([*PARTS, *symbols], nets, WANT), ([], []))
        self.assertEqual(len(check_big([*PARTS, *symbols[1:], ("V_0", "vcc", "1,1 5V")], nets, WANT)[1]), 1)

    def test_counts_each_wrong_net_and_groups_values(self):
        swapped = drawn({n: [{"C11.1": "C11.2", "C11.2": "C11.1"}.get(r, r) for r in refs] for n, refs in WANT.items()})
        parts = [(n, k, "1,1 1k" if n in ("R1", "R2") else r) for n, k, r in PARTS if n != "R3"]
        spec, wrong = check_big(parts, swapped, WANT)
        self.assertEqual((spec, len(wrong)), (["部品が足りない: R3", "値が違う: R1, R2"], 2))


BOARD = """```bread
parts:
  U1: dip8 @ e10 NE555
  RA: resistor a1 a5 10k
  RB: resistor a1 a5 68k
  C1: capacitor/electrolytic a1 a2 10u
  R3: resistor a1 a5 200
  D1: led a1(A) a2(K) red
  V1:
    type: device
    label: 電源 5V
    pins: ["+", "-"]
```"""
NETS = [{"name": f"N{i}", "refs": g.split()} for i, g in enumerate((
    "V1.+ RA.1 U1.VCC U1.RESET", "RA.2 RB.1 U1.DISCH", "RB.2 C1.+ U1.TRIG U1.THRES", "V1.- C1.- U1.GND D1.K", "U1.OUT R3.1", "R3.2 D1.A"))]


class BoardTest(unittest.TestCase):
    def test_accepts_blinker_on_boards(self):
        self.assertEqual(check_board_blinker(BOARD, {"netlist": NETS}, 15), ([], []))
        for board in ("board: 5x7cm", "board:\n  size: 5x7cm\n  slots: on"):
            self.assertEqual(check_board_blinker(BOARD.replace("parts:", f"{board}\nparts:", 1), {"netlist": NETS}, 16), ([], []))
        self.assertEqual(len(check_board_blinker(BOARD, {"netlist": NETS}, 16)[0]), 1)

    def test_accepts_reset_pulled_up_through_led_resistor(self):
        groups = ("V1.+ RA.1 U1.VCC R3.1", "RA.2 RB.1 U1.DISCH", "RB.2 C1.+ U1.TRIG U1.THRES", "V1.- C1.- U1.GND", "U1.OUT D1.K", "R3.2 D1.A U1.RESET")
        nets = [{"name": f"N{i}", "refs": g.split()} for i, g in enumerate(groups)]
        self.assertEqual(check_board_blinker(BOARD.replace("200", "300"), {"netlist": nets}, 15), ([], []))
        apart = [{**n, "refs": [r for r in n["refs"] if r != "U1.RESET"]} for n in nets]
        self.assertEqual(check_board_blinker(BOARD.replace("200", "300"), {"netlist": apart}, 15)[1], ["RESET が 5V につながっていない"])

    def test_finds_unpowered_chip(self):
        nets = [{**n, "refs": [r for r in n["refs"] if r != "U1.VCC"]} for n in NETS]
        self.assertEqual(len(check_board_blinker(BOARD, {"netlist": nets}, 15)[1]), 1)


class PairTest(unittest.TestCase):
    def test_needs_both_figures(self):
        self.assertEqual(len(check_pair(["x"], [{}], {})[1]), 1)


if __name__ == "__main__":
    unittest.main()
