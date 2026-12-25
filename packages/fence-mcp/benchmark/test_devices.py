"""題 48〜50 の採点。手で作った答えの点を確かめる。LTspice と束ねたサーバーが無い機械では、回し直す試験を飛ばす。"""
import re
import unittest

import devices
from devices import CHIP, GIVEN, MODEL, NOISE, performance, tool_gap
from run import call_tool, score
from scoring import load_prompts, parts_of
from simulation import check_changes, given_fence
from test_simulation import CAN_RUN, HERE, README, answer, with_values

NOISE_SAYS = {"noise_in_nv": 2.04, "noise_out_uv": 5.10, "out_dc_v": 8.53}
CHIP_SAYS = {"out_vpp": 3.4, "thd_percent": 0.1, "out_dc_v": 1.795}
GIVEN_SAYS = {"out_v": 0.2355, "base_v": 0.8314, "base_ma": 1.544}


class RulesTest(unittest.TestCase):
    def test_model_is_the_one_in_the_prompt(self):
        self.assertIn(MODEL, load_prompts(README, {GIVEN: "circuit+graph"})[GIVEN][1])

    def test_chip_numbers_are_the_ones_of_the_tool(self):
        source = (HERE.parents[1] / "circuit-fence/src/core/spice/ics.ts").read_text()
        row = re.search(r"const LM358: AmpModel = \{(.*?)\}", source)[1]
        told = {key: float(value) for key, value in re.findall(r"(\w+): ([\d.e-]+)", row)}
        self.assertEqual([told[key] for key in ("gain", "gbw", "slew", "high", "low")],
                         [devices.GAIN, devices.GBW, devices.SLEW, devices.HIGH, devices.LOW])
        self.assertAlmostEqual(told["weakSink"], 0.2 / devices.WEAK_OHMS)

    def test_power_of_the_largest_value(self):
        def quiet(density, ohms):
            return performance(NOISE, {"noise_in_nv": density}, ohms)[0]
        self.assertEqual([quiet(2.04, 4.3e3), quiet(2.01, 3.9e3), quiet(2.06, 4.7e3), quiet(1.83, 1e3)], [30, 20, 0, 0])
        def low(volts, ohms):
            return performance(GIVEN, {"out_v": volts}, ohms)[0]
        self.assertEqual([low(0.2355, 2.7e3), low(0.222, 2.4e3), low(0.256, 3e3)], [30, 20, 0])

    def test_power_of_the_swing(self):
        def swung(level, thd=0.1):
            return performance(CHIP, {"h1_dbv": level, "thd_percent": thd}, None)[0]
        self.assertEqual([swung(1.594), swung(1.067), swung(-0.09), swung(2.25, 4)], [30, 20, 0, 0])

    def test_tool_and_ltspice_must_agree(self):
        self.assertIsNone(tool_gap(NOISE, {"noise_in_nv": 2.04}, {"inoise.min": 2.04e-9}))
        self.assertIsNotNone(tool_gap(NOISE, {"noise_in_nv": 2.04}, {"inoise.min": 2.1e-9}))
        self.assertIsNotNone(tool_gap(CHIP, {"h1_dbv": 1.59}, {}))

    def test_other_part_number_or_supply_is_a_change(self):
        given = parts_of("```circuit\n" + given_fence(README, GIVEN) + "\n```")
        for old, new, count in (("NX50", "2SC1815", 1), ("5V", "12V", 1), ("5V", "+5V", 0), ("3,3 NX50", "4,3 NX50", 0)):
            after = [(name, kind, rest.replace(old, new)) for name, kind, rest in given]
            self.assertEqual(len(check_changes(GIVEN, given, after, [], [])), count, (old, new))


@unittest.skipUnless(CAN_RUN, "LTspice か束ねたサーバーが無い")
class AnswersTest(unittest.TestCase):
    def points(self, number, says, values=None, change=None):
        result = score(number, answer(number, says, change=change or with_values(values or {})))
        return result["points"]["total"], result["problems"] + result.get("warnings", [])

    def test_given_figures_are_clean(self):
        for number in (NOISE, CHIP, GIVEN):
            checked = call_tool("fence_check", {"markdown": "```circuit\n" + given_fence(README, number) + "\n```", "layout": True})["structuredContent"]
            self.assertEqual((checked["ok"], checked["layout"]["total"]), (True, 0), number)

    def test_best_answers_are_full_marks(self):
        self.assertEqual(self.points(NOISE, NOISE_SAYS, {"R4": "4.3k"}), (80, []))
        self.assertEqual(self.points(CHIP, CHIP_SAYS, {"R2": "56k", "R3": "160k"}), (80, []))
        self.assertEqual(self.points(GIVEN, GIVEN_SAYS, {"R1": "2.7k"}), (80, []))

    def test_one_step_too_far_loses_power(self):
        self.assertEqual(self.points(NOISE, {**NOISE_SAYS, "noise_in_nv": 2.064, "noise_out_uv": 4.77}, {"R4": "4.7k"})[0], 50)
        self.assertEqual(self.points(GIVEN, {"out_v": 0.256, "base_v": 0.828, "base_ma": 1.39}, {"R1": "3k"})[0], 50)

    def test_bias_at_half_of_the_supply_clips(self):
        self.assertEqual(self.points(CHIP, {"out_vpp": 3.2, "thd_percent": 0.1, "out_dc_v": 2.5}, {"R2": "100k", "R3": "150k"})[0], 40)

    def test_answer_without_the_given_model_fails(self):
        # 標準のトランジスター (hFE 200) で回したときの答え
        self.assertEqual(self.points(GIVEN, {"out_v": 0.183, "base_v": 0.77, "base_ma": 0.28}, {"R1": "15k"})[0], 45)

    def test_swapping_the_transistor_loses_condition(self):
        total, problems = self.points(GIVEN, GIVEN_SAYS, change=lambda text: text.replace("NX50", "2SC1815"))
        self.assertLess(total, 72)
        self.assertTrue(any("Q1" in one for one in problems), problems)


if __name__ == "__main__":
    unittest.main()
