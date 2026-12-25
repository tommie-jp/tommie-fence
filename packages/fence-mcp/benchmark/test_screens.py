"""題 41〜46 の採点。正しい答えが満点になり、よくある間違いが引かれるかを、組み立てたサーバーで読んで確かめる。"""
import unittest

from active import check_kicad_blinker
from run import SERVER, score
from screens import quantity, screen_flaws, with_section
from test_active import BLINK, BLINK_NETS, nets, swap

GOOD = {
    41: """```scope
title: RC の充電
time: 1ms/div
ch1: square 100Hz 1V offset 1V
ch2: ch1 | rc 1ms
trigger: ch1 rising 1V
cursors: [0, 1ms]
measure: [vmax, vmin, freq]
```""",
    42: """```spectrum
device: tinysa-ultra
sweep: 100k-100M 450
rbw: 300kHz
ref: 0dBm
signal: square 10MHz 0.1V
markers: [10M, 30M, 50M]
```""",
    43: """```logic
device: ad3
time: 250us/div
signals:
  TXD: dio0 pattern 101111001010110100101 bit 104.17us
decode:
  Serial: uart TXD baud 9600 8N1 ascii
trigger: TXD falling at 104.17us
```""",
    44: """```graph
x: 入力 V 0..5
y: 出力 V 0..6
lines:
  出力 V:
    path:
      - 0 5
      - 3 5
      - 3 0
      - 5 0
      - 2 0
      - 2 5
      - 0 5
notes:
  - mark 2.5
```""",
    45: "```graph\nx: 周波数 Hz log 100..10k\ny: 利得 dB -40..30\nlines:\n" + "\n".join(
        f"  Q={q} dB: 20*log10(1/sqrt((1-(x/1k)^2)^2+(x/1k/{q})^2))" for q in (0.5, 0.7, 1, 1.5, 2, 3, 5, 7, 10, 20)) + "\nnotes:\n  - mark 1k\n```",
}


class RulesTest(unittest.TestCase):
    def test_reads_quantities(self):
        self.assertEqual([quantity(text) for text in ("−7.90 dBm", "1.00 kHz", "13.4 mV", "0 V", "—")], [-7.9, 1000, 0.0134, 0, None])

    def test_replaces_a_section_written_in_either_way(self):
        for before in ("```graph\nx: a\nnotes: [mark 1]\ny: b\n```", "```graph\nx: a\nnotes:\n  - mark 1\n\n  - mark 2\ny: b\n```", "```graph\nx: a\ny: b\n```"):
            self.assertEqual(with_section(before, "notes", ("mark 3",)), "```graph\nx: a\ny: b\nnotes:\n  - mark 3\n```")
        self.assertEqual(with_section("```graph\ny: b\nnotes:\n  - mark 1\n```", "notes", ("mark 3",)), "```graph\ny: b\nnotes:\n  - mark 3\n```")

    def test_kicad_blinker_needs_the_kicad_symbol(self):
        drawn = [(n, "kicad", "5,4 Timer/NE555P") if n == "U1" else (n, k, r) for n, k, r in BLINK]
        self.assertEqual(check_kicad_blinker(drawn, nets(*BLINK_NETS)), ([], []))
        self.assertEqual(len(check_kicad_blinker(BLINK, nets(*BLINK_NETS))[0]), 1)
        # 電流を頼んでいないので 680 Ω は正しい。10 kΩ では点かない
        self.assertEqual([len(check_kicad_blinker(swap(drawn, "R3", f"6,4 8,4 {value}"), nets(*BLINK_NETS))[0]) for value in ("680", "10k")], [0, 1])


@unittest.skipUnless(SERVER.exists(), "束ねたサーバーが無い")
class AnswersTest(unittest.TestCase):
    def marks(self, number, *change):
        fence = GOOD[number].replace(*change) if change else GOOD[number]
        self.assertTrue(not change or fence != GOOD[number])
        result = score(number, {"answer": fence, "code": 0, "stderr": ""})
        return result["points"]["total"], [*result["problems"], *result["warnings"]]

    def test_good_answers_are_full_marks(self):
        for number in GOOD:
            with self.subTest(number):
                self.assertEqual(self.marks(number), (80, []))

    def test_scope_mistakes(self):
        self.assertEqual(self.marks(41, "ch1 | rc 1ms", "ch1 | rc 2ms")[0], 45)
        self.assertEqual(self.marks(41, "[0, 1ms]", "[0, 2ms]")[0], 55)
        self.assertEqual(self.marks(41, "1V offset 1V", "1V offset 0V")[0], 30)

    def test_spectrum_mistakes(self):
        self.assertEqual(self.marks(42, "10M, 30M, 50M", "10M, 20M, 30M")[0], 55)
        self.assertEqual(self.marks(42, "square", "sine")[0], 55)

    def test_logic_mistakes(self):
        self.assertEqual(self.marks(43, "0110100101", "0110100111")[0], 45)
        self.assertEqual(self.marks(43, "8N1 ascii", "8N1 hex")[0], 70)

    def test_graph_mistakes(self):
        self.assertEqual(self.marks(44, "  - mark 2.5", "  - mark 1")[0], 55)
        self.assertEqual(self.marks(44, "- 2 0\n      - 2 5", "- 3 0\n      - 3 5")[0], 55)
        self.assertEqual(self.marks(45, "(x/1k/10)", "(x/1k*10)")[0], 60)
        self.assertEqual(self.marks(45, "mark 1k", "mark 2k")[0], 55)

    def test_labels_that_hide_each_other(self):
        near = "  - mark 1k\n  - text 1k 16.9dB: Q=7\n  - text 1kHz 14dB: Q=5"
        score, flaws = self.marks(45, "  - mark 1k", near)
        self.assertEqual((score, len(flaws)), (75, 1))
        self.assertIn("重な", flaws[0])
        self.assertEqual(self.marks(45, "  - mark 1k", near.replace("text 1kHz", "text 5k"))[0], 80)

    def test_the_same_overlap_is_not_counted_twice(self):
        fence = "x: f Hz log 100..10k\ny: gain dB 0..20\nmarks:\n  - text 1k 16.9dB: Q=7\n  - text 1kHz 16.8dB: Q=5"
        self.assertEqual(screen_flaws(fence, {"notices": []}), ["グラフの中の字どうしが重なる"])
        self.assertEqual(len(screen_flaws(fence, {"notices": ["graph: 4 行目: 枠の中の字が重なって読めない所が 1 組あります"]})), 1)


if __name__ == "__main__":
    unittest.main()
