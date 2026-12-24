import unittest

from figures import FENCES, check_figure, figure_flaws, z0_ohms

BREAD = """```bread
parts:
  R1: resistor a5 a10 330
  D1: led b12(A) b13(K) red
  V1:
    type: device
    at: top
    label: 電源 5V
    pins: ["+", "-"]
wires:
  - V1.+ -- +t2 red
  - V1.- -- -t3 black
  - a10 -- b12 green
```"""
NETS = [{"name": "+t", "refs": ["R1.1", "V1.+"]}, {"name": "N1", "refs": ["R1.2", "D1.A"]}, {"name": "-t", "refs": ["D1.K", "V1.-"]}]
COPPER = """```copper
board:
  size: 40x20mm
  h: 1.6mm
  er: 4.4
copper:
  L1: line 0,10 40,10 3.06mm
parts:
  J1: sma left 10
  J2: sma right 10
```"""
COPPER_NETS = [{"name": "L1", "refs": ["J1.1", "J2.1"]}, {"name": "GND", "refs": ["J1.2", "J2.2"]}]
VNA = """```vna
sweep: 1M-500M 201
dut: shunt C 100p
traces:
  - S21 logmag 3dB
markers: [63.7M]
```"""
READ = ["M  周波数       S21 LOGMAG", "1  63.700 MHz   −3.01 dB"]


def figure(nets=(), readings=()):
    return {"netlist": list(nets), "readings": list(readings)}


class LampTest(unittest.TestCase):
    def test_accepts_lamp_on_both_boards(self):
        self.assertEqual(check_figure(11, BREAD, figure(NETS)), ([], []))
        perf = BREAD.replace("```bread", "```perf\nboard: 5x7cm")
        nets = [{"name": n["name"], "refs": [r.replace(".A", ".1").replace(".K", ".2") for r in n["refs"]]} for n in NETS]
        self.assertEqual(check_figure(12, perf, figure(nets)), ([], []))

    def test_reads_parts_written_as_map(self):
        mapped = BREAD.replace("  R1: resistor a5 a10 330", "  R1:\n    type: resistor\n    at: a5 a10\n    value: 330")
        self.assertEqual(check_figure(11, mapped, figure(NETS)), ([], []))

    def test_finds_reversed_led_and_open_circuit(self):
        turned = [{"name": n["name"], "refs": [{"D1.A": "D1.K", "D1.K": "D1.A"}.get(r, r) for r in n["refs"]]} for n in NETS]
        self.assertIn("向き", check_figure(11, BREAD, figure(turned))[1][0])
        self.assertIn("電源", check_figure(11, BREAD, figure(NETS[1:]))[1][0])

    def test_finds_led_without_resistor(self):
        nets = [{"name": "+t", "refs": ["R1.1", "V1.+", "D1.A"]}, {"name": "-t", "refs": ["D1.K", "R1.2", "V1.-"]}]
        self.assertEqual(check_figure(11, BREAD, figure(nets))[1], ["LED に直列の抵抗が無い"])

    def test_finds_wrong_value_voltage_and_board(self):
        spec, _ = check_figure(12, BREAD.replace("330", "1k").replace("電源 5V", "電源"), figure(NETS))
        self.assertEqual(len(spec), 3)

    def test_does_not_take_title_for_voltage(self):
        fence = BREAD.replace("parts:", "title: 5V の LED\nparts:", 1).replace("電源 5V", "電源")
        self.assertEqual(check_figure(11, fence, figure(NETS))[0], ["電源に 5V と書いていない"])

    def test_counts_crowded_notes_and_leftover_source(self):
        noted = BREAD.replace("\n```", "\nnotes:\n  - text a1: 部品面から見る\n  - text a2: 配線は半田面\n  - source blue\n```")
        self.assertEqual(len(figure_flaws(12, noted, figure())), 2)
        self.assertEqual(figure_flaws(12, noted.replace("text a2", "text a9").replace("  - source blue\n", ""), figure()), [])

    def test_counts_wire_colors(self):
        self.assertEqual(figure_flaws(11, BREAD, figure()), [])
        self.assertEqual(len(figure_flaws(11, BREAD.replace("+t2 red", "+t2 blue").replace("-t3 black", "-t3"), figure())), 2)


class CopperTest(unittest.TestCase):
    def test_impedance_matches_the_fence(self):
        self.assertAlmostEqual(z0_ohms(3.06, 1.6, 4.4), 50, delta=0.3)
        self.assertAlmostEqual(z0_ohms(1.58, 0.8, 4.2), 50, delta=0.5)

    def test_accepts_fifty_ohm_line(self):
        self.assertEqual(check_figure(13, COPPER, figure(COPPER_NETS)), ([], []))
        scalar = COPPER.replace("board:\n  size: 40x20mm\n  h: 1.6mm\n  er: 4.4", "board: 4x2cm")
        self.assertEqual(check_figure(13, scalar, figure(COPPER_NETS)), ([], []))

    def test_counts_dimension_over_connector(self):
        for note, count in (("dim -2,0 -2,20", 1), ("dim 0,-2 40,-2", 0), ("dim 10,0 10,8.47", 0)):
            noted = COPPER.replace("\n```", f"\nnotes:\n  - {note}\n```")
            self.assertEqual(len(figure_flaws(13, noted, figure())), count, note)

    def test_finds_wrong_width_size_and_gap(self):
        bad = COPPER.replace("3.06mm", "1.6mm").replace("40x20mm", "50x20mm")
        spec, wiring = check_figure(13, bad, figure([{"name": "L1", "refs": ["J1.1"]}, {"name": "GND", "refs": ["J1.2", "J2.2"]}]))
        self.assertEqual((len(spec), len(wiring)), (2, 1))


class VnaTest(unittest.TestCase):
    def test_accepts_shunt_capacitor(self):
        self.assertEqual(check_figure(14, VNA, figure(readings=READ)), ([], []))
        listed = VNA.replace("dut: shunt C 100p", "dut:\n  - shunt C 0.1n   # 測る物")
        self.assertEqual(check_figure(14, listed, figure(readings=READ)), ([], []))

    def test_finds_series_part_and_marker_off_the_corner(self):
        spec, wiring = check_figure(14, VNA.replace("shunt C 100p", "series C 47p"), figure(readings=[READ[0], "1  100.000 MHz  −5.40 dB"]))
        self.assertEqual((len(spec), len(wiring)), (1, 2))

    def test_finds_wrong_sweep_and_trace(self):
        spec, _ = check_figure(14, VNA.replace("1M-500M", "1M-200M").replace("S21 logmag", "S11 logmag"), figure(readings=READ))
        self.assertEqual(len(spec), 2)

    def test_counts_trace_squeezed_to_the_top(self):
        self.assertEqual(len(figure_flaws(14, VNA.replace(" 3dB", ""), figure())), 1)

    def test_notices_count_as_flaws(self):
        self.assertEqual(figure_flaws(14, VNA, {**figure(), "notices": ["点数が少ない"]}), ["お知らせ: 点数が少ない"])


class FenceTest(unittest.TestCase):
    def test_every_figure_has_a_fence(self):
        self.assertEqual([FENCES[n] for n in (11, 12, 13, 14)], ["bread", "perf", "copper", "vna"])


if __name__ == "__main__":
    unittest.main()
