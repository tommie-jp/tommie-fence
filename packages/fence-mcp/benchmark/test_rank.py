import unittest

from rank import LEVELS, SETS, countable, table


def row(ai, number, total, worked=True, timed_out=False):
    return {"ai": ai, "number": number, "seconds": 30, "yen": 5, "worked": worked, "timed_out": timed_out, "total": total}


class RankTest(unittest.TestCase):
    def test_gives_zero_to_ai_that_never_worked(self):
        rows = countable([row("a", n, 90) for n in (1, 2, 3)] + [row("b", 1, 0, worked=False)])
        _, lines = table(rows)
        self.assertEqual(lines[1], ("b", [0, 0, 0, 0, None, None], 0))

    def test_ignores_failed_start_of_ai_that_worked_later(self):
        rows = countable([row("a", 1, 0, worked=False), row("a", 1, 80)])
        self.assertEqual([r["total"] for r in rows], [80])

    def test_counts_timeout_as_zero_even_if_ai_worked_elsewhere(self):
        rows = countable([row("a", 1, 80), row("a", 2, 0, worked=False, timed_out=True)])
        _, lines = table(rows)
        self.assertEqual((lines[0][1][:2], lines[0][2]), ([80, 0], 1))

    def test_hides_mean_of_unfinished_level(self):
        _, lines = table(countable([row("a", 1, 90), row("a", 4, 70)]))
        self.assertEqual(lines[0][1], [90, 70, None, None, 30, 5])

    def test_sets_do_not_share_numbers(self):
        numbers = [n for one in SETS.values() for n in one]
        self.assertEqual(sorted(numbers), sorted(set(numbers)))
        self.assertEqual(sorted(numbers), sorted(n for one in LEVELS.values() for n in one))


if __name__ == "__main__":
    unittest.main()
