import unittest

from wiring import check_wiring


def nets(*groups):
    return [{"name": f"N{i}", "refs": g.split()} for i, g in enumerate(groups)]


LED = [("VCC", "vcc", ""), ("R1", "resistor", ""), ("D1", "led", ""), ("G1", "ground", "")]
TWO = [("B1", "battery", ""), ("S1", "switch", ""), ("R1", "resistor", ""), ("D1", "led", ""),
       ("R2", "resistor", ""), ("D2", "led", "")]
RC = [("IN", "port", ""), ("R1", "resistor", ""), ("C1", "capacitor", ""), ("OUT", "port", ""), ("G1", "ground", "")]


class WiringTest(unittest.TestCase):
    def test_accepts_resistor_on_either_side_of_led(self):
        self.assertEqual(check_wiring(1, LED, nets("VCC R1.1", "R1.2 D1.1", "D1.2 G1")), [])
        self.assertEqual(check_wiring(1, LED, nets("VCC D1.1", "D1.2 R1.1", "R1.2 G1")), [])

    def test_rejects_reversed_led(self):
        self.assertTrue(check_wiring(1, LED, nets("VCC R1.1", "R1.2 D1.2", "D1.1 G1")))

    def test_accepts_two_leds_behind_switch(self):
        good = nets("B1.1 S1.1", "S1.2 R1.1 R2.1", "R1.2 D1.1", "R2.2 D2.1", "D1.2 D2.2 B1.2")
        self.assertEqual(check_wiring(2, TWO, good), [])

    def test_rejects_led_bypassing_switch_and_shared_resistor(self):
        bypass = nets("B1.1 S1.1 R2.1", "S1.2 R1.1", "R1.2 D1.1", "R2.2 D2.1", "D1.2 D2.2 B1.2")
        self.assertTrue(check_wiring(2, TWO, bypass))
        shared = nets("B1.1 S1.1", "S1.2 R1.1", "R1.2 D1.1 D2.1", "D1.2 D2.2 B1.2")
        self.assertTrue(check_wiring(2, TWO, shared))

    def test_tells_low_pass_from_high_pass(self):
        self.assertEqual(check_wiring(3, RC, nets("IN R1.1", "R1.2 C1.1 OUT", "C1.2 G1")), [])
        self.assertTrue(check_wiring(3, RC, nets("IN C1.1", "C1.2 R1.1 OUT", "R1.2 G1")))


if __name__ == "__main__":
    unittest.main()
