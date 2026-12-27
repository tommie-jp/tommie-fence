import unittest

from compare import compare, table, draw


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
        self.assertIn("+12.0", table([stat], "1", "2"))

    def test_compares_the_chosen_prompts(self):
        rows = [row("codex", n, total, version) for version, total in (("1", 35), ("2", 80)) for n in (11, 15, 22)]
        [stat] = compare(rows, "1", "2", (11, 15, 22))
        self.assertEqual((stat["before"]["score"], stat["after"]["score"]), (35, 80))
        self.assertIn("| 題 15 |", table([stat], "1", "2", (11, 15, 22)))
        self.assertEqual(compare(rows, "1", "2"), [])

    def test_skips_ai_tested_on_one_version_only(self):
        self.assertEqual(compare(full("codex", 80, "1"), "1", "2"), [])



class OrderTest(unittest.TestCase):
    def test_puts_the_higher_score_above(self):
        def side(score):
            return {"times": 1, "each": [score], "score": score, "numbers": [score]}
        stats = [{"ai": "codex", "before": side(50), "after": side(70)}, {"ai": "claude", "before": side(78), "after": side(80)}]
        labels = [label.get_text().split()[0] for label in draw(stats, "1", "2").axes[0].get_yticklabels()]
        self.assertEqual(labels, ["Codex", "Claude"])  # 後ろほど上

if __name__ == "__main__":
    unittest.main()
