import unittest

from drawing import drawing_flaws
from scoring import cost_points, parts_of, points, time_points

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

    def test_cost_points_fall_and_unknown_is_zero(self):
        self.assertEqual([cost_points(yen) for yen in (0, 1.5, 15, 150, None)], [10, 10, 5, 0, 0])
        self.assertEqual(cost_points(30, level=2), 5)

    def test_time_points_fall_from_full_to_zero(self):
        self.assertEqual([time_points(s) for s in (10, 20, 300, 600)], [10, 10, 0, 0])
        self.assertGreater(time_points(30), time_points(60))

    def test_points_add_up(self):
        self.assertEqual(points(True, [], [], 0, 20)["total"], 100)
        self.assertEqual(points(True, ["x"], [], 1, 20)["total"], 85)
        self.assertEqual(points(True, [], ["x"], 0, 20)["total"], 75)
        self.assertEqual(points(True, [], [], 0, 300)["total"], 90)
        self.assertEqual(points(True, [], [], 0, 20, yen=150)["total"], 90)
        self.assertEqual(points(False, [], [], 0, 20)["total"], 0)
        self.assertIsNone(points(True, None, None, 0, 20)["total"])


if __name__ == "__main__":
    unittest.main()
