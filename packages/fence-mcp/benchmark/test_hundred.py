"""100 点満点の題 (頼み方・続けて直す・写す) の採点の決まり。AI も MCP も呼ばない。"""
import json
import unittest

import asks
import copies
import edits
from chips import leveled
from hundred import Case, fence_in_log, mark, marked, new_flaws, play, table
from run import can_see, with_picture, AIS, PICTURE
from same import Drawing, amount, placed, same_nets, same_parts

LAMP = edits.FIGURES["lamp"]
LAMP_NETS = [["VCC", "R1.1"], ["R1.2", "D1.1"], ["D1.2", "Q1.collector"], ["IN", "R2.1"], ["R2.2", "Q1.base"], ["Q1.emitter", "G1"]]


def nets(rows):
    return [{"name": str(at), "refs": refs} for at, refs in enumerate(rows)]


def turn(at, fence, rows, before=LAMP, was=LAMP_NETS, flaws=()):
    return edits.marks_of(edits.ROUNDS["lamp"][at][1], Drawing(before, nets(was)), Drawing(fence, nets(rows)), placed(before), placed(fence), list(flaws))


class SameTest(unittest.TestCase):
    def test_resistor_may_be_written_backwards(self):
        turned = [["VCC", "R1.2"], ["R1.1", "D1.1"], *LAMP_NETS[2:]]
        self.assertEqual(same_nets(Drawing(LAMP, nets(LAMP_NETS)), Drawing(LAMP, nets(turned))), 1)

    def test_led_may_not(self):
        turned = [LAMP_NETS[0], ["R1.2", "D1.2"], ["D1.1", "Q1.collector"], *LAMP_NETS[3:]]
        self.assertLess(same_nets(Drawing(LAMP, nets(LAMP_NETS)), Drawing(LAMP, nets(turned))), 1)

    def test_plain_capacitor_for_electrolytic_costs_only_the_part(self):
        ecap = "parts:\n  C1: ecap 1,1 2,1 1u\n  A: port 1,1\n  B: port 2,1\n"
        a, b = (Drawing(fence, nets(rows)) for fence, rows in ((ecap, [["A", "C1.2"], ["B", "C1.1"]]), (ecap.replace("ecap", "capacitor"), [["A", "C1.1"], ["B", "C1.2"]])))
        self.assertEqual(same_nets(a, b), 1)
        self.assertLess(same_parts(a, b)[0], 1)
        self.assertLess(same_nets(a, Drawing(ecap, nets([["A", "C1.1"], ["B", "C1.2"]]))), 1)

    def test_same_value_in_other_words(self):
        self.assertEqual(amount("resistor", "1,1 3,1 4k7"), amount("resistor", "1,1 3,1 4.7k"))
        self.assertEqual(amount("capacitor", "1,1 3,1 0.1u"), amount("capacitor", "1,1 3,1 100nF"))

    def test_turn_words_are_not_the_value(self):
        self.assertEqual(amount("opamp", "4,2 +up LM358"), "LM358")
        self.assertEqual(amount("opamp", "4,2 LM358"), "LM358")
        self.assertEqual(amount("npn", "6,7 r90 mirror 2N3904"), "2N3904")

    def test_comments_hide_no_part(self):
        for noted in (LAMP.replace("  R2:", "# base side\n  R2:"), LAMP.replace("parts:", "parts:  # list")):
            self.assertEqual(same_parts(Drawing(LAMP, []), Drawing(noted, [])), (1.0, []))

    def test_supply_voltage_counts_but_its_name_does_not(self):
        want = Drawing(LAMP, [])
        self.assertEqual(same_parts(want, Drawing(LAMP.replace("VCC: vcc 5,1 5V", "V5: vcc 5,1 +5V"), []))[0], 1)
        self.assertLess(same_parts(want, Drawing(LAMP.replace("5,1 5V", "5,1 9V"), []))[0], 1)

    def test_names_what_differs(self):
        self.assertEqual(same_parts(Drawing(LAMP, []), Drawing(LAMP.replace("300", "330"), []))[1], ["R1 が ('resistor', 330.0) (正しくは ('resistor', 300.0))"])


class EditTest(unittest.TestCase):
    def test_perfect_change_of_a_value(self):
        self.assertEqual(turn(0, LAMP.replace("300", "470"), LAMP_NETS)["total"], 100)

    def test_untouched_figure_loses_the_asked_part(self):
        self.assertEqual(turn(0, LAMP, LAMP_NETS)["total"], 60)

    def test_breaking_another_place_costs(self):
        broken = turn(0, LAMP.replace("300", "470").replace("4.7k", "1k"), [*LAMP_NETS[:5], ["Q1.emitter"], ["G1"]])
        self.assertLess(broken["total"], 90)
        self.assertIn("ほかのつながりが変わった", broken["problems"])

    def test_switch_goes_anywhere_beside_the_led(self):
        with_switch = LAMP.replace("  Q1:", "  SW1: switch 5,5 5,6\n  Q1:")
        good = [*LAMP_NETS[:2], ["D1.2", "SW1.1"], ["SW1.2", "Q1.collector"], *LAMP_NETS[3:]]
        self.assertEqual(turn(1, with_switch, good)["total"], 100)
        # ベースの側に入れたら、頼んだ所ではない
        wrong = [*LAMP_NETS[:4], ["R2.2", "SW1.1"], ["SW1.2", "Q1.base"], LAMP_NETS[5]]
        self.assertEqual(turn(1, with_switch, wrong)["parts"]["頼んだ所"], 0)

    def test_switch_across_the_led_is_not_series(self):
        with_switch = LAMP.replace("  Q1:", "  SW1: switch 5,3 5,5\n  Q1:")
        across = [LAMP_NETS[0], ["R1.2", "D1.1", "SW1.1"], ["D1.2", "Q1.collector", "SW1.2"], *LAMP_NETS[3:]]
        self.assertEqual(turn(1, with_switch, across)["parts"]["頼んだ所"], 0)

    def test_switch_with_a_loose_end_is_not_series(self):
        with_switch = LAMP.replace("  Q1:", "  SW1: switch 5,5 7,5\n  Q1:")
        loose = [*LAMP_NETS[:2], ["D1.2", "Q1.collector", "SW1.1"], ["SW1.2"], *LAMP_NETS[3:]]
        self.assertEqual(turn(1, with_switch, loose)["parts"]["頼んだ所"], 0)

    def test_switch_between_supply_and_resistor_is_series_too(self):
        with_switch = LAMP.replace("  Q1:", "  SW1: switch 5,1 6,1\n  Q1:")
        self.assertEqual(turn(1, with_switch, [["VCC", "SW1.1"], ["SW1.2", "R1.1"], *LAMP_NETS[1:]])["total"], 100)

    def test_renamed_part_only_loses_the_asked_part(self):
        renamed = LAMP.replace("R2:", "R9:")
        rows = [[ref.replace("R2", "R9") for ref in net] for net in LAMP_NETS]
        self.assertEqual(turn(2, renamed, rows, before=renamed, was=rows)["parts"]["頼んだ所"], 0)

    def test_parallel_capacitor(self):
        amp = edits.FIGURES["amp"]
        was = [["IN", "C1.1"], ["C1.2", "R1.1", "U1.+"], ["R1.2", "G1", "R2.2", "G2"], ["R2.1", "R3.1", "U1.-"], ["R3.2", "OUT", "U1.out"]]
        now = [*was[:3], [*was[3], "C2.1"], [*was[4], "C2.2"]]
        fence = amp.replace("  OUT:", "  C2: capacitor 3,4 5,4 100p\n  OUT:")
        got = edits.marks_of(edits.ROUNDS["amp"][1][1], Drawing(amp, nets(was)), Drawing(fence, nets(now)), placed(amp), placed(fence), [])
        self.assertEqual(got["total"], 100)


class CopyTest(unittest.TestCase):
    def test_exact_copy_is_full(self):
        want = Drawing(LAMP, nets(LAMP_NETS))
        self.assertEqual(copies.marks_of(want, want, [])["total"], 100)

    def test_crossing_in_the_picture_may_be_copied_once(self):
        old = ["図の崩れ 線の十字: wire(1,1-2,2) と R1", "図の崩れ 名札の衝突: R1 と R2"]
        self.assertEqual(copies.beyond_picture(["図の崩れ 線の十字: wire(3,3-U1.+) と wire(4,4-5,5)", "図の崩れ 名札の衝突: R1 と R2"], old), [])
        extra = "図の崩れ 線の十字: R5 と R6"
        self.assertEqual(copies.beyond_picture([old[0], extra, "図の崩れ 名札の衝突: C1 と C2"], old), [extra, "図の崩れ 名札の衝突: C1 と C2"])

    def test_wrong_value_and_lost_wire(self):
        want, got = Drawing(LAMP, nets(LAMP_NETS)), Drawing(LAMP.replace("300", "30"), nets(LAMP_NETS[:5]))
        total = copies.marks_of(want, got, [])["total"]
        self.assertTrue(70 < total < 95, total)

    def test_unit_in_place_of_the_point(self):
        for kind, short, plain in (("zener", "6V2", "6.2V"), ("capacitor", "4u7", "4.7u"), ("speaker", "8Ω", "8"), ("resistor", "4k7", "4.7k")):
            self.assertEqual(amount(kind, f"1,1 1,3 {short}"), amount(kind, f"1,1 1,3 {plain}"), short)

    def test_ic_scores_the_same_in_any_symbol(self):
        ways = [("  U1: ic 5,5 NE555\n", ["U1.DISCH", "R1.1"], ["U1.GND", "R2.2"]),
                ("  U1: dip8 5,5 NE555P\n", ["U1.7", "R1.1"], ["U1.1", "R2.2"]),
                ("  U1: kicad 5,5 Timer/NE555P\n", ["U1.DISCH", "R1.1"], ["U1.GND", "R2.2"]),
                ("  U1:\n    type: device\n    at: 5,5\n    label: NE555\n    pins: [DIS, GND]\n", ["U1.DIS", "R1.1"], ["U1.GND", "R2.2"])]
        want, *others = [leveled(Drawing(f"```circuit\nparts:\n{part}  R1: resistor 1,1 1,3 1k\n  R2: resistor 2,1 2,3 1k\n```", nets(rows))) for part, *rows in ways]
        for got in others:
            self.assertEqual(copies.marks_of(want, got, [])["total"], 100)

    def test_kicad_symbols_of_plain_parts(self):
        ways = [(["R1: resistor 1,1 1,3 4.7k", "C1: ecap 2,1 2,3 10u", "D1: led 3,1 3,3 red", "Q1: npn 5,5 2SC1815", "VR1: potentiometer 7,1 7,3 10k", "MIC1: mic 9,1 9,3", "G1: ground 9,9"],
                 [["R1.2", "C1.1", "D1.1"], ["D1.2", "Q1.collector", "VR1.wiper"], ["Q1.base", "VR1.1", "MIC1.1"], ["Q1.emitter", "G1"]]),
                (["R1: kicad 1,1 Device/R 4.7k", "C1: kicad 2,1 Device/C_Polarized 10u", "D1: kicad 3,1 r90 Device/LED red", "Q1: kicad 5,5 Transistor_BJT/2SC1815",
                  "VR1: kicad 7,1 Device/R_Potentiometer 10k", "MIC1: kicad 9,1 Device/Microphone", "G1: kicad 9,9 power/GND"],
                 [["R1.2", "C1.1", "D1.A"], ["D1.K", "Q1.C", "VR1.2"], ["Q1.B", "VR1.3", "MIC1.+"], ["Q1.E", "G1.1"]])]
        want, got = (leveled(Drawing("```circuit\nparts:\n" + "".join(f"  {part}\n" for part in parts) + "```", nets(rows))) for parts, rows in ways)
        self.assertEqual(copies.marks_of(want, got, []), {**copies.marks_of(want, want, [])})
        self.assertEqual(Drawing("```circuit\nparts:\n  Q1: kicad 5,5 Transistor_BJT/2SC1815 2SC2655\n```", []).parts["Q1"], ("npn", "2SC2655"))

    def test_two_triangles_are_one_dual_op_amp(self):
        def one(parts, *rows):
            return leveled(Drawing(f"```circuit\nparts:\n{parts}  V1: vcc 1,1 5V\n  R1: resistor 1,1 1,3 1k\n  R2: resistor 2,1 2,3 1k\n```", nets(rows)))
        both = "  U1A: opamp 5,5 LM358\n  U1B: opamp 9,5 LM358\n"
        want = one(both, ["U1A.out", "U1B.+", "R1.1"], ["U1B.-", "R2.1"], ["V1", "R2.2"])
        dip = one("  U1: dip8 5,5 LM358\n", ["U1.OUT1", "U1.IN2+", "R1.1"], ["U1.6", "R2.1"], ["V1", "R2.2", "U1.V+"])  # 電源のピンは比べない
        symbols = one("  U1A: kicad 5,5 Amplifier_Operational/LM358\n  U1B: kicad 9,5 Amplifier_Operational/LM358\n  U1C: kicad 12,5 Amplifier_Operational/LM358\n",
                      ["U1A.OUT1", "U1B.IN2+", "R1.1"], ["U1B.IN2-", "R2.1"], ["V1", "R2.2", "U1C.V+"])
        self.assertEqual(copies.marks_of(want, symbols, [])["total"], 100)
        swapped = one(both, ["U1A.out", "U1B.-", "R1.1"], ["U1B.+", "R2.1"], ["V1", "R2.2"])
        alone = one("  U1A: opamp 5,5 LM358\n", ["U1A.out", "R1.1"], ["V1", "R2.2"])
        self.assertEqual(copies.marks_of(want, dip, [])["total"], 100)
        self.assertLess(copies.marks_of(want, swapped, [])["total"], 75)
        self.assertIn("A だけ", " ".join(copies.marks_of(want, alone, [])["problems"]))

    def test_potentiometer_ends_may_turn_but_not_the_wiper(self):
        def pot(*rows):
            return leveled(Drawing("```circuit\nparts:\n  VR1: potentiometer 1,1 1,3 10k\n  R1: resistor 2,1 2,3 1k\n  R2: resistor 3,1 3,3 1k\n```", nets(rows)))
        want = pot(["VR1.1", "R1.1"], ["VR1.wiper", "R2.1"])
        self.assertEqual(copies.marks_of(want, pot(["VR1.2", "R1.1"], ["VR1.wiper", "R2.1"]), [])["total"], 100)
        self.assertLess(copies.marks_of(want, pot(["VR1.wiper", "R1.1"], ["VR1.1", "R2.1"]), [])["total"], 100)

    def test_every_picture_has_an_answer_and_opens_as_png(self):
        files = [case.image for case in copies.CASES if not isinstance(case.image, str)]
        self.assertEqual(len(files), len(copies.LOOKS) * len(copies.WORN + copies.CHIPS))
        self.assertEqual({path.name for path in files}, {path.name for path in files[0].parent.iterdir() if path.suffix in (".png", ".jpg")})
        for path in files:
            self.assertTrue(copies.picture(path).startswith(b"\x89PNG"), path)


class FlowTest(unittest.TestCase):
    def test_each_ask_gets_the_last_answer(self):
        seen = []
        case = Case("x", "", ("a", "b"), (), start="```circuit\n0\n```", prompt_of=lambda fence, text: f"{fence}{text}")

        def ask(text, image):
            seen.append(text)
            return {"answer": "```circuit\n1\n```", "code": 0}
        play(case, ask)
        self.assertEqual(seen, ["```circuit\n0\n```a", "```circuit\n1\n```b"])

    def test_rounds_that_never_came_are_zero(self):
        grades = (lambda run, before: {"total": 90, "problems": [], "fence": "f"}, lambda run, before: {"total": 0, "problems": ["x"], "fence": None}, None)
        case = Case("x", "", ("a", "b", "c"), grades, start="s", prompt_of=str)
        self.assertEqual(mark(case, [{"code": 0}, {"code": 0}])["total"], 30)

    def test_time_out_is_zero_and_stays_in_the_mean(self):
        late = {"code": -1, "answer": "", "stderr": "600 秒で打ち切り"}
        self.assertEqual(mark(Case("x", "", ("a",), None), [late])["total"], 0)
        good = lambda run, before: {"total": 90, "problems": [], "fence": "f"}
        self.assertEqual(mark(Case("x", "", ("a", "b", "c"), (good,) * 3, start="s", prompt_of=str), [{"code": 0}, {"code": 0}, late])["total"], 60)

    def test_crash_in_marking_is_told_not_raised(self):
        def crash(run):
            raise KeyError("R2")
        got = marked(Case("x", "", ("a",), crash), [{"code": 0}])
        self.assertIsNone(got["total"])
        self.assertIn("採点できなかった", got["problems"][0])

    def test_table_tells_what_was_left_out(self):
        rows = [{"ai": "a", "case": "x", "title": "", "problems": [], "total": total} for total in (80, None)]
        self.assertIn("点に入れなかった題 1", table(rows))

    def test_flaws_of_the_original_are_free(self):
        old = ["R1 と R2 の間が 5.2 空きすぎ"]
        self.assertEqual(new_flaws(["R1 と R2 の間が 6 空きすぎ"], old), [])
        self.assertEqual(len(new_flaws(["R1 と R3 の間が 5.2 空きすぎ", *old, *old], old)), 2)

    def test_blind_ai(self):
        self.assertEqual([can_see(ai) for ai in ("copilot", "claude-haiku", "gemini", "grok")], [True, True, False, False])

    def test_cli_failure_has_no_score(self):
        self.assertIsNone(mark(Case("x", "", ("a",), None), [{"code": 1}])["total"])

    def test_fence_given_to_the_tool(self):
        log = json.dumps({"data": {"arguments": {"kind": "circuit", "source": "parts:"}}}) + "\n" + json.dumps({"x": json.dumps({"markdown": "```circuit\nnew\n```"})})
        self.assertEqual(fence_in_log(log, "circuit"), "```circuit\nnew\n```")
        self.assertIsNone(fence_in_log(log, "bread"))

    def test_every_ask_has_every_way(self):
        self.assertEqual(len(asks.CASES), len(asks.ASKS) * len(asks.WAYS))
        self.assertTrue(all("tommie-fence" not in texts[1] for texts in asks.ASKS.values()))

    def test_picture_reaches_the_cli(self):
        for ai in ("claude", "copilot", "codex"):
            self.assertIn(PICTURE, " ".join(with_picture(ai, AIS[ai][0]("p"))))
