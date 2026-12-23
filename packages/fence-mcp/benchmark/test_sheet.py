import pathlib
import unittest

from sheet import stamp_of, tested_days


def found(*names):
    return {(n, "a"): {"stem": pathlib.Path(name, "1-a")} for n, name in enumerate(names)}


class StampTest(unittest.TestCase):
    def test_uses_newest_test_time(self):
        self.assertEqual(stamp_of(found("20261224-054428", "20261224-045109")), "2026-12-24_0544")

    def test_shows_range_of_days(self):
        self.assertEqual(tested_days(found("20261224-054428", "20261226-010203")), "2026-12-24〜2026-12-26")


if __name__ == "__main__":
    unittest.main()
