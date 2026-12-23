import unittest

from compare import compare, table


def row(ai, number, total, version):
    points = {"図": 10, "部品と値": 25, "つなぎ方": 25, "見やすさ": 15}
    return {"ai": ai, "number": number, "total": total, "worked": True, "versions": {"fence-mcp": version} if version else {},
            "result": {"points": points}}


def full(ai, total, version):
    return [row(ai, n, total, version) for n in (1, 2, 3, 4, 5)]


class CompareTest(unittest.TestCase):
    def test_averages_complete_rounds_and_treats_unrecorded_as_before(self):
        rows = full("codex", 80, None) + full("codex", 90, "2") + full("codex", 94, "2") + [row("codex", 1, 10, "2")]
        [stat] = compare(rows, "1", "2")
        self.assertEqual((stat["before"]["score"], stat["after"]["score"], stat["after"]["times"]), (80, 92, 2))
        self.assertEqual(stat["after"]["work"], 75)
        self.assertIn("+12.0", table([stat], "1", "2"))

    def test_skips_ai_tested_on_one_version_only(self):
        self.assertEqual(compare(full("codex", 80, "1"), "1", "2"), [])


if __name__ == "__main__":
    unittest.main()
