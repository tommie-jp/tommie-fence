import unittest

from active import check_blinker, check_kicad_blinker, check_transistor, farads
from scoring import parts_of


def nets(*groups):
    return [{"name": f"N{i}", "refs": g.split()} for i, g in enumerate(groups)]


SWITCH = [("VCC", "vcc", "5,1 5V"), ("R2", "resistor", "5,1 5,2 300"), ("D1", "led", "5,2 5,3 red"),
          ("Q1", "npn", "5,4 2SC1815"), ("R1", "resistor", "2,4 4,4 4.7k"), ("IN", "port", "2,4"), ("G1", "ground", "5,5")]
SWITCH_NETS = ("VCC R2.1", "R2.2 D1.1", "D1.2 Q1.collector", "IN R1.1", "R1.2 Q1.base", "G1 Q1.emitter")
BLINK = [("VCC", "vcc", "2,2 5V"), ("U1", "ic", "5,4 NE555"), ("RA", "resistor", "1,1 1,2 10k"),
         ("RB", "resistor", "1,2 1,3 68k"), ("C1", "ecap", "1,3 1,4 10u"), ("R3", "resistor", "6,4 8,4 300"),
         ("D1", "led", "8,4 8,6 red"), ("G1", "ground", "5,6")]
BLINK_NETS = ("VCC RA.1 U1.VCC U1.RESET", "RA.2 RB.1 U1.DISCH", "RB.2 C1.1 U1.THRES U1.TRIG",
              "C1.2 D1.2 G1 U1.GND", "R3.1 U1.OUT", "R3.2 D1.1")


def swap(rows, name, rest):
    return [(n, k, rest if n == name else r) for n, k, r in rows]


class ActiveTest(unittest.TestCase):
    def test_accepts_good_circuits(self):
        self.assertEqual(check_transistor(SWITCH, nets(*SWITCH_NETS)), ([], []))
        self.assertEqual(check_blinker(BLINK, nets(*BLINK_NETS)), ([], []))

    def test_reads_kicad_passives_and_led(self):
        """題 46 は KiCad の記号で描けと頼む。抵抗・コンデンサー・LED を KiCad で描いても、同じ回路は同じ点。"""
        symbols = {"RA": "Device/R 10k", "RB": "Device/R 68k", "C1": "Device/C_Polarized 10u",
                   "R3": "Device/R 330", "D1": "Device/LED red", "U1": "Timer/NE555P"}
        parts = [(n, "kicad", f"5,4 {symbols[n]}") if n in symbols else (n, k, r) for n, k, r in BLINK]
        groups = [g.replace("D1.1", "D1.A").replace("D1.2", "D1.K") for g in BLINK_NETS]
        self.assertEqual(check_kicad_blinker(parts, nets(*groups)), ([], []))
        reversed_led = [g.replace("D1.A", "D1.x").replace("D1.K", "D1.A").replace("D1.x", "D1.K") for g in groups]
        self.assertTrue(check_kicad_blinker(parts, nets(*reversed_led))[1])

    def test_allows_pull_down_on_base(self):
        parts = [*SWITCH, ("R3", "resistor", "4,4 4,5 100k")]
        groups = [g + (" R3.1" if "base" in g else " R3.2" if "G1" in g else "") for g in SWITCH_NETS]
        self.assertEqual(check_transistor(parts, nets(*groups)), ([], []))

    def test_reports_transistor_mistakes(self):
        upside = [g.replace("collector", "x").replace("emitter", "collector").replace("Q1.x", "Q1.emitter") for g in SWITCH_NETS]
        self.assertTrue(check_transistor(SWITCH, nets(*upside))[1])
        self.assertTrue(check_transistor(swap(SWITCH, "R1", "2,4 4,4 1M"), nets(*SWITCH_NETS))[0])
        direct = ("VCC R2.1", "R2.2 D1.1", "D1.2 Q1.collector", "IN Q1.base R1.1", "G1 Q1.emitter R1.2")
        self.assertTrue(check_transistor(SWITCH, nets(*direct))[1])

    def test_reports_wrong_blink_rate(self):
        spec, wrong = check_blinker(swap(BLINK, "C1", "1,3 1,4 100n"), nets(*BLINK_NETS))
        self.assertEqual((len(spec), wrong), (1, []))

    def test_reports_floating_reset_and_split_trigger(self):
        groups = [g.replace(" U1.RESET", "").replace(" U1.TRIG", "") for g in BLINK_NETS]
        self.assertEqual(len(check_blinker(BLINK, nets(*groups, "U1.TRIG"))[1]), 2)

    def test_reports_shorted_timing_capacitor(self):
        groups = (BLINK_NETS[0], BLINK_NETS[1], "RB.2 C1.1 U1.THRES U1.TRIG C1.2 D1.2 G1 U1.GND", *BLINK_NETS[4:])
        self.assertTrue(check_blinker(BLINK, nets(*groups))[1])

    def test_accepts_led_sinking_into_output(self):
        groups = ("VCC RA.1 U1.VCC U1.RESET R3.1", "RA.2 RB.1 U1.DISCH", "RB.2 C1.1 U1.THRES U1.TRIG",
                  "C1.2 G1 U1.GND", "R3.2 D1.1", "D1.2 U1.OUT")
        self.assertEqual(check_blinker(BLINK, nets(*groups)), ([], []))

    def test_does_not_route_led_through_supply(self):
        # 電源と GND の間のパスコンを回り込んで、時間を決める抵抗まで LED の枝に数えない
        parts = [("C2", "capacitor", "9,2 9,6 100n"), *BLINK]
        groups = ("VCC RA.1 U1.VCC U1.RESET D1.1 C2.1", *BLINK_NETS[1:3], "C1.2 G1 U1.GND C2.2", "R3.2 U1.OUT", "D1.2 R3.1")
        self.assertEqual(check_blinker(parts, nets(*groups)), ([], []))

    def test_reads_capacitance_and_aliases(self):
        self.assertAlmostEqual(farads("1,3 1,4 4.7uF"), 4.7e-6)
        self.assertEqual(parts_of("parts:\n  R1: r 1,1 2,1 1k\n  Q1: kicad 2,2 Transistor_BJT/2SC1815\n")[0][1], "resistor")



if __name__ == "__main__":
    unittest.main()
