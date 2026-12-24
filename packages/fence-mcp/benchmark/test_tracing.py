import unittest

from scoring import parts_of
from tracing import bread_tracing, circuit_tracing, perf_tracing


def circuit(parts, wires, pins=()):
    fence = "```circuit\nparts:\n" + "".join(f"  {p}\n" for p in parts) + "wires:\n" + "".join(f"  - {w}\n" for w in wires) + "```"
    q1 = {"part": "Q1", "at": "7,4", "pins": [{"name": "B", "number": None, "at": "6.4,4"}, {"name": "C", "number": None, "at": "7,3.45"}]}
    return circuit_tracing(fence, parts_of(fence), {"pins": [q1, *pins]})


class CircuitTest(unittest.TestCase):
    def test_accepts_left_to_right(self):
        self.assertEqual(circuit(["IN: port 1,4 in", "R1: resistor 2,4 4,4 1k", "G1: ground 7,6"], ["1,4 -- 2,4", "4,4 -- Q1.B"]), [])

    def test_finds_input_on_the_right(self):
        self.assertEqual(circuit(["IN: port 9,4 in"], ["9,4 -- Q1.B"]), ["入力 IN が右から入る"])
        self.assertEqual(circuit(["OUT: port 9,4 out"], ["9,4 -- Q1.C"]), [])

    def test_finds_wire_that_turns_back(self):
        self.assertEqual(circuit(["R1: resistor 2,4 4,4 1k"], ["4,4 -| 4,8 -- 6.4,8 |- 6.4,4 -- Q1.B"]), ["行って戻る線が 1 本"])

    def test_follows_wire_through_the_part_at_its_end(self):
        self.assertEqual(circuit(["D1: led 9,2 9,6 red"], ["Q1.C |- 9,6"]), ["行って戻る線が 1 本"])
        self.assertEqual(circuit(["C1: capacitor 9,2 9,6 1n", "G1: ground 7,6"], ["7,3.45 -- 7,6 -- 9,6"]), [])

    def test_finds_wire_through_ground_symbol(self):
        self.assertEqual(circuit(["G1: ground 9,3"], ["9,5 |- 9,3"]), ["線が GND の記号を突き抜ける"])
        self.assertEqual(circuit(["G1: ground 9,3"], ["8,3 -- 9,3", "9,1 -- 9,3"]), [])


class BoardTest(unittest.TestCase):
    NET = {"netlist": [{"name": "N1", "refs": ["R1.2", "D1.A"]}]}

    def test_breadboard(self):
        good = "```bread\nparts:\n  R1: resistor b5 b10 300\n  D1: led d10(A) d12(K) red\nwires:\n  - V1.+ -- +t2 red\n  - +t5 -- a5 red\n```"
        self.assertEqual(bread_tracing(good, self.NET), [])
        bad = good.replace("d10(A) d12(K)", "d12(A) d14(K)").replace("+t2 red", "a5 red\n  - a10 -- b12")
        self.assertEqual(len(bread_tracing(bad, self.NET)), 3)

    def test_perfboard_detour(self):
        fence = "```perf\nparts:\n  D1: led c11 c13 red\nwires:\n  - c13 -- %s\n  - a6 -- V1.- black\n```"
        self.assertEqual(perf_tracing(fence % "a13 -- a6"), [])
        self.assertEqual(perf_tracing(fence % "e13 -- e18 -- a18 -- a6"), ["遠回りしている線が 1 組"])


if __name__ == "__main__":
    unittest.main()
