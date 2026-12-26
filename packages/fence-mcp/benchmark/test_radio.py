import unittest

from amp import check_amp, simulator
from radio import check_crystal_set, check_speaker_radio, with_notes


def nets(*groups):
    return [{"name": f"N{i}", "refs": group.split()} for i, group in enumerate(groups)]


SET = [("ANT", "antenna", "1,1"), ("L1", "inductor", "2,1 2,3 330u"), ("VC1", "capacitor-var", "3,1 3,3 260p"),
       ("D1", "diode", "3,1 5,1 1N60"), ("EP1", "earphone", "5,1 5,3"), ("G1", "ground", "2,3")]
SET_NETS = ("ANT L1.1 VC1.1 D1.1", "D1.2 EP1.1", "G1 L1.2 VC1.2 EP1.2")
LOUD = [*SET[:4], SET[5], ("VR1", "potentiometer", "10k"), ("C1", "capacitor", "0.1u"), ("U1", "ic", "9,3 LM386"), ("C2", "ecap", "220u"),
        ("SP1", "speaker", "1,1 1,2 8"), ("VCC", "vcc", "9,1 9V"), ("C3", "ecap", "100u")]
LOUD_NETS = ("ANT L1.1 VC1.1 D1.1", "D1.2 VR1.1", "G1 L1.2 VC1.2 VR1.2 U1.GND U1.-INPUT SP1.2 C3.2", "VR1.wiper C1.1", "C1.2 U1.+INPUT",
             "U1.VOUT C2.1", "C2.2 SP1.1", "VCC U1.VS C3.1")
AMP = [("Q1", "npn", "2SC1815"), ("VCC", "vcc", "1,1 5V"), ("G1", "ground", "1,1"), ("IN", "port", "1,1"), ("OUT", "port", "1,1"),
       ("C1", "capacitor", "100n"), ("C2", "capacitor", "100n"), ("C3", "capacitor", "100n"), ("R1", "resistor", "4.7k"), ("R2", "resistor", "2.7k"),
       ("R3", "resistor", "100"), ("R4", "resistor", "56"), ("R5", "resistor", "62"), ("R6", "resistor", "5.6")]
AMP_NETS = ("IN C1.1 R5.1", "C1.2 R1.2 R2.1 Q1.base", "VCC R1.1 R4.1", "R4.2 Q1.collector C2.1", "C2.2 OUT", "Q1.emitter R6.1", "R6.2 R3.1 C3.1",
            "G1 R2.2 R3.2 C3.2 R5.2")


class CrystalSetTest(unittest.TestCase):
    def test_accepts_plain_set_and_antenna_through_transformer(self):
        self.assertEqual(check_crystal_set(SET, nets(*SET_NETS)), ([], []))
        coil = [("T1", "transformer", "2,2") if p[0] == "L1" else p for p in SET]
        self.assertEqual(check_crystal_set(coil, nets("ANT T1.A1", "T1.B1 VC1.1 D1.1", "D1.2 EP1.1", "G1 T1.A2 T1.B2 VC1.2 EP1.2")), ([], []))

    def test_accepts_diode_on_a_tap(self):
        tapped = [*SET, ("L2", "inductor", "100u")]
        self.assertEqual(check_crystal_set(tapped, nets("ANT L1.1 VC1.1", "L1.2 L2.1 D1.1", "D1.2 EP1.1", "G1 L2.2 VC1.2 EP1.2")), ([], []))

    def test_finds_open_tank_and_wrong_diode(self):
        spec, wrong = check_crystal_set([p if p[0] != "D1" else ("D1", "diode", "1N4148") for p in SET],
                                        nets("ANT L1.1 VC1.1 D1.1", "D1.2 EP1.1", "G1 L1.2 EP1.2", "VC1.2"))
        self.assertEqual((len(spec), len(wrong)), (1, 2))

    def test_accepts_named_port_as_antenna(self):
        self.assertEqual(check_crystal_set([("ANT", "port", "1,1 in"), *SET[1:]], nets(*SET_NETS)), ([], []))

    def test_tells_earphone_from_speaker_by_value(self):
        for rest, lost in (("5,1 5,3", 0), ("5,1 5,3 2k", 0), ("5,1 5,3 イヤホン", 0), ("5,1 5,3 8", 1), ("5,1 5,3 l=8Ω", 1)):
            parts = [("EP1", "speaker", rest) if p[0] == "EP1" else p for p in SET]
            self.assertEqual(len(check_crystal_set(parts, nets(*SET_NETS))[0]), lost, rest)

    def test_accepts_the_crystal_earphone_kind(self):
        for kind in ("earphone-crystal", "speaker-piezo"):
            parts = [("EP1", kind, "5,1 5,3 20n") if p[0] == "EP1" else p for p in SET]
            self.assertEqual(check_crystal_set(parts, nets(*SET_NETS)), ([], []), kind)

    def test_missing_part_is_counted_once(self):
        fixed = [("VC1", "capacitor", "365p") if p[0] == "VC1" else p for p in SET]
        self.assertEqual(check_crystal_set(fixed, nets(*SET_NETS)), (["可変コンデンサーが無い"], []))
        self.assertEqual(check_crystal_set(SET[1:], nets("L1.1 VC1.1 D1.1", *SET_NETS[1:])), (["アンテナが無い"], []))

    def test_finds_power_supply(self):
        self.assertEqual(len(check_crystal_set([*SET, ("V1", "battery", "9V")], nets(*SET_NETS))[0]), 1)


class SpeakerRadioTest(unittest.TestCase):
    def test_accepts_reference(self):
        self.assertEqual(check_speaker_radio(LOUD, nets(*LOUD_NETS)), ([], []))

    def test_reads_speaker_ohms_before_label(self):
        labelled = [("SP1", "speaker", r"21,6 21,8 8 l=$\mathrm{LS}_1$") if p[0] == "SP1" else p for p in LOUD]
        self.assertEqual(check_speaker_radio(labelled, nets(*LOUD_NETS)), ([], []))
        wrong = [("SP1", "speaker", r"21,6 21,8 32 l=$\mathrm{LS}_1$") if p[0] == "SP1" else p for p in LOUD]
        self.assertEqual(check_speaker_radio(wrong, nets(*LOUD_NETS))[0], ["8Ω のスピーカーが無い"])

    def test_accepts_bar_antenna(self):
        bar = [("L1", "inductor", "2,1 2,3 330u l=バーアンテナ") if p[0] == "L1" else p for p in LOUD if p[0] != "ANT"]
        self.assertEqual(check_speaker_radio(bar, nets("L1.1 VC1.1 D1.1", *LOUD_NETS[1:])), ([], []))

    def test_reads_bar_antenna_from_note(self):
        bar = [p for p in LOUD if p[0] != "ANT"]
        groups = nets("L1.1 VC1.1 D1.1", *LOUD_NETS[1:])
        self.assertEqual(check_speaker_radio(with_notes(bar, 'notes:\n  - text 1,1 blue: "L1 バーアンテナ"\n'), groups), ([], []))
        self.assertEqual(check_speaker_radio(with_notes(bar, 'notes:\n  - text 1,1: "L10 バーアンテナ"\n'), groups)[0], ["アンテナが無い"])

    def test_finds_reversed_output_capacitor_and_unpowered_chip(self):
        groups = [g.replace("C2.1", "C2.x").replace("C2.2", "C2.1").replace("C2.x", "C2.2").replace(" U1.VS", "") for g in LOUD_NETS]
        self.assertEqual(len(check_speaker_radio(LOUD, nets(*groups))[1]), 2)


@unittest.skipIf(simulator() is None, "LTspice が無い")
class AmpTest(unittest.TestCase):
    def test_accepts_matched_amplifier(self):
        self.assertEqual(check_amp(AMP, nets(*AMP_NETS)), ([], []))

    def test_finds_unmatched_ends(self):
        parts = [(n, k, {"R5": "1k", "R4": "330"}.get(n, r)) for n, k, r in AMP]
        wrong = check_amp(parts, nets(*AMP_NETS))[1]
        self.assertTrue(any("S11" in m for m in wrong) and any("S22" in m for m in wrong))

    def test_part_that_cannot_be_simulated_loses_everything(self):
        self.assertEqual(len(check_amp([*AMP, ("T1", "transformer", "1:4")], nets(*AMP_NETS))[1]), 3)


if __name__ == "__main__":
    unittest.main()
