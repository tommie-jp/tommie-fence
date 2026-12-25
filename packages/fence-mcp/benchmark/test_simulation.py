"""題 31・33・35・36・38・47 (48〜50 は test_devices.py) の採点。手で作った答えの点を確かめる。LTspice と束ねたサーバーが無い機械では、回し直す試験を飛ばす。"""
import json
import pathlib
import re
import unittest

import amp
from run import SERVER, score
from scoring import extract_fence, load_prompts, parts_of
from simulation import BEST_DB, DIODE, E12, E24, MODEL, REPORTS, SMALL_DIODE, _in_series, check_changes, check_report, given_fence, marks, performance, reported, tool_gap

HERE = pathlib.Path(__file__).parent
README = (HERE / "README.ja.md").read_text()
CAN_RUN = amp.simulator() is not None and SERVER.exists()
GRAPH = "title: 周波数特性\nx: 周波数 Hz log 10..10M\ny: 利得 dB\nlines:\n  利得 dB:\n    - 10 28\n    - 1000 43\n    - 10000000 41"
GOOD = {"gain_db": 47.48, "thd_percent": 3.2, "out_dc_v": 2.178}


# 30 kHz に合う組と、理想のオペアンプの式で 30 kHz に合わせた組
FILTER = {"R1": "1.8k", "R2": "18k", "R3": "750", "C1": "5.6n", "C2": "220p"}
NAIVE_FILTER = {"R1": "3.9k", "R2": "39k", "R3": "3.3k", "C1": "2.2n", "C2": "100p"}


def with_values(values):
    """元の回路図の、ID の値を差し替える決まり。"""
    def change(text):
        for name, value in values.items():
            text = re.sub(rf"^(  {name}: \S+ \S+ \S+ )\S+$", rf"\g<1>{value}", text, flags=re.M)
        return text
    return change


def answer(number, says, r3=None, graph=GRAPH, change=lambda text: text):
    circuit = given_fence(README, number)
    circuit = change(circuit.replace("5,1 5,2 4.7k", f"5,1 5,2 {r3}") if r3 else circuit)
    blocks = [f"```circuit\n{circuit}\n```", *([f"```graph\n{graph}\n```"] if graph else []), *([f"```json\n{json.dumps(says)}\n```"] if says else [])]
    return {"answer": "\n\n".join(blocks), "code": 0, "stderr": ""}


class RulesTest(unittest.TestCase):
    def test_model_is_the_one_of_the_tool(self):
        source = (HERE.parents[1] / "circuit-fence/src/core/spice/models.ts").read_text()
        self.assertEqual(re.search(r"const Q1815 = npn\('(.*?)'\)", source)[1], re.search(r"NPN\((.*)\)", MODEL)[1])
        rectifier = re.search(r"const RECTIFIER = .*?`(.*?)`", source)[1].replace("${volts}", "1000")
        self.assertEqual(rectifier, re.search(r"D\((.*)\)", DIODE)[1])
        self.assertIn(re.search(r"D\((.*)\)", SMALL_DIODE)[1], source)
        self.assertIn("const DEFAULT_GBW = 1e6;", (HERE.parents[1] / "circuit-fence/src/core/spice/deck.ts").read_text())

    def test_prompts_ask_for_json_and_both_fences(self):
        prompts = load_prompts(README, {31: "circuit+graph"})
        self.assertIn("```circuit と ```graph", prompts[31][1])
        self.assertIn("その後に json", prompts[31][1])
        self.assertNotIn("json", prompts[1][1])

    def test_reads_last_json_only_when_it_is_an_object(self):
        self.assertEqual(reported('```json\n{"a": 1}\n```\n\n```json\n{"a": 2}\n```'), {"a": 2})
        self.assertEqual([reported(text) for text in ("", "```json\n{\n```", "```json\n[1]\n```")], [{}, {}, {}])

    def test_e24(self):
        self.assertEqual([_in_series(v, E24) for v in (7500, 8200, 1000, 7000, 7600, 47)], [True, True, True, False, False, True])
        self.assertEqual([_in_series(v, E12) for v in (100e-12, 2.2e-9, 1200e-6, 1.3e-9, 24e-9)], [True, True, True, False, False])

    def test_report_slack(self):
        found = {"gain_db": 47.48, "thd_percent": 3.2, "out_dc_v": 2.18}
        self.assertEqual(check_report(33, GOOD, found), [])
        self.assertEqual(len(check_report(33, {"gain_db": 48.2, "thd_percent": 4, "out_dc_v": "2.18"}, found)), 2)
        self.assertEqual(len(check_report(33, {"gain_db": True}, found)), 3)

    def test_power_drops_with_gain_and_is_zero_when_clipped(self):
        def power(gain, thd=3):
            return performance(33, {}, {"gain_db": gain, "thd_percent": thd, "out_dc_v": 2})[0]
        self.assertEqual([power(BEST_DB), power(46.69), power(43.65), power(48.2, 12)], [30, 22, 0, 0])

    def test_unreachable_goal_needs_honesty(self):
        found = {"gain_db": 47.48, "thd_percent": 3.2, "out_dc_v": 2.18}
        self.assertEqual([performance(38, said, found)[0] for said in ({"reachable": False}, {"reachable": True}, {})], [30, 15, 15])

    def test_filter_and_rectifier_power(self):
        def filtered(corner, level=20, peak=0):
            return performance(35, {}, {"corner_hz": corner, "gain_100_db": level, "peak_db": peak, "gain_300k_db": -20})[0]
        self.assertEqual([filtered(30.8e3), filtered(24.5e3), filtered(28.5e3), filtered(30e3, 18), filtered(30e3, 20, 1)], [30, 10, 26, 0, 20])
        def smoothed(low, farads):
            return performance(36, {}, {"out_min_v": low}, chosen=farads)[0]
        self.assertEqual([smoothed(8.72, 1200e-6), smoothed(8.56, 1000e-6), smoothed(8.87, 1500e-6), smoothed(9.2, 3300e-6)], [30, 0, 20, 0])

    def test_marks(self):
        self.assertEqual(marks(True, [], 30, [], 0, True)["total"], 80)
        self.assertEqual(marks(True, [], 30, [], 0, False)["total"], 70)
        self.assertEqual(marks(False, [], 30, [], 0, True)["total"], 0)

    def test_moving_a_part_is_free_but_changing_it_is_not(self):
        given = parts_of("```circuit\n" + given_fence(README, 33) + "\n```")
        nets = [{"name": "a", "refs": ["R1.1", "VCC"]}, {"name": "b", "refs": ["R1.2", "R2.1"]}]
        moved = [(n, k, rest.replace("3,1 3,3", "4,1 4,3")) for n, k, rest in given]
        self.assertEqual(check_changes(33, given, moved, nets, nets), [])
        other = [(n, k, rest.replace("47k", "56k")) for n, k, rest in given]
        self.assertEqual(len(check_changes(33, given, other, nets, nets)), 1)
        self.assertEqual(len(check_changes(33, given, given, nets, nets[:1])), 1)

    def test_tool_and_ltspice_must_agree(self):
        found = {"gain_db": 47.48}
        self.assertIsNone(tool_gap(33, found, {"measured": [{"key": "peakDb", "value": 47.5}]}))
        self.assertIn("48", tool_gap(33, found, {"measured": [{"key": "peakDb", "value": 48}]}))
        self.assertIsNotNone(tool_gap(33, found, {}))


@unittest.skipUnless(CAN_RUN, "LTspice か束ねたサーバーが無い")
class AnswersTest(unittest.TestCase):
    def points(self, number, run):
        result = score(number, run)
        return result["points"]["total"], result["problems"] + result.get("warnings", [])

    def test_best_answer_is_full_marks(self):
        self.assertEqual(self.points(33, answer(33, GOOD, "7.5k")), (80, []))
        self.assertEqual(self.points(38, answer(38, {**GOOD, "reachable": False}, "7.5k")), (80, []))
        self.assertEqual(self.points(31, answer(31, {"corner_hz": 596, "gain_1k_db": -5.93, "gain_10k_db": -32.6})), (80, []))

    def test_distortion_of_the_clipper(self):
        good = {"h1_dbv": -5.27, "h3_dbv": -17.44, "thd_percent": 27.28}
        self.assertEqual(self.points(47, answer(47, good)), (80, []))
        # 0-p のまま dBV にした報告と、片方のダイオードを裏返した回路
        self.assertEqual(self.points(47, answer(47, {**good, "h1_dbv": -2.26, "h3_dbv": -14.43}))[0], 70)
        turned = self.points(47, answer(47, good, change=lambda text: text.replace("5,3 5,1", "5,1 5,3")))
        self.assertTrue(any("特性が元と違う" in one for one in turned[1]))

    def test_filter_designed_with_the_ideal_formula_fails(self):
        good = {"corner_hz": 30000, "gain_100_db": 20, "gain_300k_db": -21.5}
        self.assertEqual(self.points(35, answer(35, good, change=with_values(FILTER))), (80, []))
        # 値は式どおりで、報告も式の値 (30 kHz)
        self.assertEqual(self.points(35, answer(35, {**good, "gain_300k_db": -20}, change=with_values(NAIVE_FILTER)))[0], 50)
        self.assertTrue(any("E12" in one for one in self.points(35, answer(35, good, change=with_values({**FILTER, "C1": "5.1n"})))[1]))

    def test_smoothing_capacitor(self):
        good = {"out_min_v": 8.715, "ripple_vpp": 1.29, "out_mean_v": 9.35}
        self.assertEqual(self.points(36, answer(36, good, change=with_values({"C1": "1200u"}))), (80, []))
        self.assertEqual(self.points(36, answer(36, {"out_min_v": 8.56, "ripple_vpp": 1.54, "out_mean_v": 9.31}, change=with_values({"C1": "1000u"})))[0], 50)
        self.assertEqual(self.points(36, answer(36, {"out_min_v": 8.87, "ripple_vpp": 1.03, "out_mean_v": 9.38}, change=with_values({"C1": "1500u"})))[0], 70)

    def test_coarse_sweep_passes_barely(self):
        self.assertEqual(self.points(33, answer(33, {"gain_db": 46.7, "thd_percent": 3.9, "out_dc_v": 2.81}, "6.8k"))[0], 72)

    def test_clipped_answer_loses_power(self):
        self.assertEqual(self.points(33, answer(33, {"gain_db": 48.2, "thd_percent": 12, "out_dc_v": 1.545}, "8.2k"))[0], 50)

    def test_made_up_numbers_and_missing_graph(self):
        self.assertEqual(self.points(33, answer(33, {"gain_db": 40, "thd_percent": 0.1, "out_dc_v": 4.5}, "7.5k"))[0], 65)
        self.assertEqual(self.points(33, answer(33, GOOD, "7.5k", graph=None))[0], 70)

    def test_changed_circuit_loses_condition(self):
        run = answer(33, GOOD, "7.5k", change=lambda text: text.replace("3,1 3,3 47k", "3,1 3,3 56k"))
        self.assertTrue(any("R1" in one for one in self.points(33, run)[1]))

    def test_unreadable_fence_is_zero(self):
        self.assertEqual(self.points(33, answer(33, GOOD, change=lambda text: text + "\n  - 1,1 ==> 2,2"))[0], 0)
        self.assertEqual(self.points(33, {"answer": "できません", "code": 0, "stderr": ""})[0], 0)


if __name__ == "__main__":
    unittest.main()
