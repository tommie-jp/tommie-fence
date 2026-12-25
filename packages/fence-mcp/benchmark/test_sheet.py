import pathlib
import unittest

from sheet import ADVICE_NOTE, COST_NOTE, SMALL, WIDTH, advice, columns_of, comment_of, details, outside, ranking, same_version, server_of, spot_of, stamp_of, tested_days, tested_only, wrap


def found(*names):
    return {(n, "a"): {"stem": pathlib.Path(name, "1-a")} for n, name in enumerate(names)}


class StampTest(unittest.TestCase):
    def test_uses_newest_test_time(self):
        self.assertEqual(stamp_of(found("20261224-054428", "20261224-045109")), "2026-12-24_0544")

    def test_keeps_sets_of_the_same_run_apart(self):
        rows = {(41, "a"): {"stem": pathlib.Path("20261225-024352", "41-a")}}
        self.assertEqual(stamp_of(rows), "2026-12-25_0243-new")

    def test_shows_range_of_days(self):
        self.assertEqual(tested_days(found("20261224-054428", "20261226-010203")), "2026-12-24〜2026-12-26")

    def test_same_version_drops_others_and_keeps_unrecorded(self):
        old, new, dead = ({"versions": v} for v in ({"fence-mcp": "1"}, {"fence-mcp": "2"}, {}))
        self.assertEqual(same_version([old, new, dead], "1"), [old, dead])

    def test_writes_server_version_without_unrecorded(self):
        rows = {n: {"versions": v} for n, v in enumerate(({"fence-mcp": "0.16.1", "circuit-fence": "0.78.0"}, {"fence-mcp": "0.16.1"}, {}))}
        self.assertEqual(server_of(rows), "tommie-fence MCP サーバー (fence-mcp) の版: 0.16.1")
        self.assertIn("不明", server_of({0: {"versions": {}}}))

    def test_frame_shows_server_version_only_when_recorded(self):
        row = {"versions": {"fence-mcp": "0.16.1"}, "model": "g-1", "yen": 0, "stem": pathlib.Path("20261224-093709", "1-copilot")}
        self.assertEqual(details(row, "copilot", {}), "無料  g-1  MCP 0.16.1  2026-12-24")
        self.assertEqual(details({**row, "versions": {}}, "copilot", {}), "無料  g-1  2026-12-24")


class LayoutTest(unittest.TestCase):
    def test_flows_figures_of_one_ai_into_three_columns(self):
        self.assertEqual(columns_of(1, 5), 3)
        self.assertEqual([spot_of(0, i, 1, 5) for i in range(5)], [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1)])

    def test_gives_each_of_many_ais_its_own_column(self):
        self.assertEqual(columns_of(4, 5), 4)
        self.assertEqual(spot_of(3, 2, 4, 5), (3, 2))

    def test_keeps_two_columns_for_the_heading(self):
        self.assertEqual((columns_of(1, 1), columns_of(2, 5)), (2, 2))

    def test_wraps_the_note_inside_the_narrowest_sheet(self):
        for line in wrap(ADVICE_NOTE + COST_NOTE, SMALL, 2 * WIDTH):
            self.assertLessEqual(SMALL.getlength(line), 2 * WIDTH + SMALL.size)


class RankingTest(unittest.TestCase):
    def test_orders_by_mean_and_skips_partial_or_dead(self):
        marks = {"claude": (98, 90), "codex": (80, 81), "copilot": (95, 97), "grok": (100, None), "gemini": (0, 0)}
        rows = {(n, ai): {"total": t, "worked": ai != "gemini"}
                for ai, totals in marks.items() for n, t in enumerate(totals, 1) if t is not None}
        self.assertEqual(ranking(rows), [("copilot", 96.0), ("claude", 94.0), ("codex", 80.5)])

    def test_explains_ai_left_out_by_timeout(self):
        rows = {(1, "grok"): {"total": 90, "worked": True, "timed_out": False},
                (2, "grok"): {"total": 0, "worked": False, "timed_out": True, "stem": pathlib.Path("x", "2-grok")}}
        self.assertEqual(ranking(rows), [])
        self.assertEqual(outside(rows), ["Grok CLI は題 2 が時間切れ (10 分) で 0 点。平均 45.0 点"])
        self.assertIn("打ち切った", comment_of(rows[2, "grok"], {}))

    def test_splits_advice_by_plan_with_ties(self):
        rows = {(1, ai): {"total": t, "worked": True, "yen": 5, "seconds": 10}
                for ai, t in (("claude", 90), ("claude-opus", 90), ("codex", 95))}
        self.assertEqual([line[:3] for line in advice(rows, "有料")], ["1 位", "1 位"])
        self.assertIn("図 1 枚 5.0 円", advice(rows, "有料")[0])
        self.assertEqual(advice(rows, "無料"), ["1 位: Codex CLI (OpenAI) — 平均 95.0 点"])

    def test_says_when_only_one_product_was_tested(self):
        rows = {(1, ai): {} for ai in ("claude", "claude-opus", "codex", "copilot")}
        self.assertEqual(tested_only(rows, "有料"), " (Claude Code のみテスト)")
        self.assertEqual(tested_only(rows, "無料"), "")


if __name__ == "__main__":
    unittest.main()
