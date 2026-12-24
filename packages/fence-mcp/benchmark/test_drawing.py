import unittest

from drawing import drawing_flaws
from scoring import parts_of, points

GOOD = "```circuit\n# 説明 1,1 9,9\nparts:\n  VCC: vcc 1,1 5V\n  R1: resistor 1,1 3,1 300\nwires:\n  - 3,1 -- 5,1  # 9,1\n```"


def flaws(fence):
    return drawing_flaws(fence, parts_of(fence))


class DrawingTest(unittest.TestCase):
    def test_accepts_compact_figure(self):
        self.assertEqual(flaws(GOOD), [])

    def test_reports_battery_sprawl_and_grid(self):
        self.assertEqual(len(flaws(GOOD.replace("vcc 1,1 5V", "battery 1,1 1,2 5"))), 1)
        self.assertEqual(len(flaws(GOOD.replace("3,1 -- 5,1", "3,1 -- 7,1"))), 1)
        self.assertEqual(len(flaws(GOOD.replace("\n```", "\nstyle:\n  grid: on\n```"))), 1)

    def test_counts_very_sparse_figure_twice(self):
        self.assertEqual(len(flaws(GOOD.replace("3,1 -- 5,1", "3,1 -- 9,3"))), 2)

    def test_small_pitch_allows_more_cells(self):
        small = GOOD.replace("3,1 -- 5,1", "3,1 -- 7,1").replace("\n```", "\nstyle:\n  pitch: 1\n```")
        self.assertEqual(flaws(small), [])

    def test_points_add_up(self):
        self.assertEqual(points(True, [], [], 0)["total"], 80)
        self.assertEqual(points(True, ["x"], [], 1)["total"], 65)
        self.assertEqual(points(True, [], ["x"], 0)["total"], 55)
        self.assertEqual(points(False, [], [], 0)["total"], 0)
        self.assertIsNone(points(True, None, None, 0)["total"])

    def test_big_figures_lose_less_per_mistake(self):
        self.assertEqual(points(True, [], ["x", "x"], 3, 23)["total"], 67)
        self.assertEqual(points(True, [], ["x"] * 9, 99, 23)["total"], 35)


if __name__ == "__main__":
    unittest.main()
