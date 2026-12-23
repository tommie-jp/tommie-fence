import pathlib
import unittest

from sheet import ranking, same_version, stamp_of, tested_days


def found(*names):
    return {(n, "a"): {"stem": pathlib.Path(name, "1-a")} for n, name in enumerate(names)}


class StampTest(unittest.TestCase):
    def test_uses_newest_test_time(self):
        self.assertEqual(stamp_of(found("20261224-054428", "20261224-045109")), "2026-12-24_0544")

    def test_shows_range_of_days(self):
        self.assertEqual(tested_days(found("20261224-054428", "20261226-010203")), "2026-12-24〜2026-12-26")

    def test_same_version_drops_others_and_keeps_unrecorded(self):
        old, new, dead = ({"versions": v} for v in ({"fence-mcp": "1"}, {"fence-mcp": "2"}, {}))
        self.assertEqual(same_version([old, new, dead], "1"), [old, dead])


class RankingTest(unittest.TestCase):
    def test_orders_by_mean_and_skips_partial_or_dead(self):
        marks = {"claude": (98, 90), "codex": (80, 81), "copilot": (95, 97), "grok": (100, None), "gemini": (0, 0)}
        rows = {(n, ai): {"total": t, "worked": ai != "gemini"}
                for ai, totals in marks.items() for n, t in enumerate(totals, 1) if t is not None}
        self.assertEqual(ranking(rows), [("copilot", 96.0), ("claude", 94.0), ("codex", 80.5)])


if __name__ == "__main__":
    unittest.main()
