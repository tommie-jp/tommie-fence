import pathlib
import unittest

from figures import FENCES
from scoring import check_spec, extract_fence, load_prompts, ohms

PROMPTS = pathlib.Path(__file__).parent / "README.ja.md"
GOOD = "```circuit\nparts:\n  VCC: vcc 1,1 5V\n  R1: resistor 1,1 4,1 300\n  D1: led 4,1 4,4 red\nwires:\n  - 1,1 -- 4,4\n```"


class ScoringTest(unittest.TestCase):
    def test_reads_prompts_without_svg_dump(self):
        prompts = load_prompts(PROMPTS.read_text(), FENCES)
        self.assertEqual(list(prompts), [*range(1, 9), *range(11, 17), 21, 22, 23, 31, 33, 35, 36, 38, *range(41, 48)])
        self.assertIn("```perf の", prompts[12][1])
        self.assertIn("```circuit の", prompts[1][1])
        self.assertIn("```circuit と ```bread の", prompts[22][1])
        for _, body in prompts.values():
            self.assertNotIn("SVG の全文", body)

    def test_takes_last_fence(self):
        answer = f"```circuit\nold: 1\n```\n直しました\n{GOOD}\n以上"
        self.assertEqual(extract_fence(answer), GOOD)

    def test_takes_fence_of_asked_kind(self):
        board = "```breadboard\nparts:\n```"
        self.assertEqual(extract_fence(f"{board}\n{GOOD}", "bread"), board)
        self.assertIsNone(extract_fence(GOOD, "bread"))

    def test_joins_two_kinds_in_asked_order(self):
        board = "```bread\nparts:\n```"
        self.assertEqual(extract_fence(f"{board}\n{GOOD}", "circuit+bread"), f"{GOOD}\n\n{board}")
        self.assertEqual(extract_fence(GOOD, "circuit+bread"), GOOD)

    def test_returns_none_without_fence(self):
        self.assertIsNone(extract_fence("描けませんでした"))

    def test_parses_resistor_values(self):
        cases = {"1,1 4,1 300": 300, "1,1 4,1 1.6k": 1600, "1,1 4,1 1k6": 1600, "1,1 4,1 330Ω": 330, "1,1 4,1": None}
        for rest, want in cases.items():
            self.assertEqual(ohms(rest), want, rest)

    def test_accepts_good_led_circuit(self):
        self.assertEqual(check_spec(1, GOOD), [])

    def test_reports_wrong_resistor_and_missing_led(self):
        bad = GOOD.replace("300", "10k").replace("  D1: led 4,1 4,4 red\n", "")
        self.assertEqual(len(check_spec(1, bad)), 2)

    def test_reports_supply_without_voltage(self):
        self.assertEqual(len(check_spec(1, GOOD.replace("vcc 1,1 5V", "vcc 1,1"))), 1)
        for source in ("battery 1,1 1,5 5", "vsource 1,1 1,3 5V", "vcc 1,1 +5V", "vcc 1,1 5.0V"):
            self.assertEqual(check_spec(1, GOOD.replace("vcc 1,1 5V", source)), [], source)

    def test_has_no_rule_for_later_prompts(self):
        self.assertIsNone(check_spec(7, GOOD))


if __name__ == "__main__":
    unittest.main()
