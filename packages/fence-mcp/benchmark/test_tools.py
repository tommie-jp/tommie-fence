import contextlib
import io
import json
import pathlib
import tempfile
import unittest

from many import commands, server_of_tag
from rank import GROUPS, load
from run import FENCES, PROMPTS
from scoring import load_prompts
from snapshot import copy_with_tag, tag_problem
from why import lines_of, wanted


class SnapshotTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = pathlib.Path(folder.name)
        (self.root / "dist").mkdir()
        (self.root / "package.json").write_text('{"name": "fence-mcp", "version": "1.2.3"}')
        (self.root / "dist/server.cjs").write_text('var VERSION = "1.2.3"; var other = "11.2.3";')

    def test_copies_the_build_and_rewrites_only_its_own_version(self):
        server = copy_with_tag(self.root, self.root / "bench", "1.2.4-r1")
        self.assertEqual(server.read_text(), 'var VERSION = "1.2.4-r1"; var other = "11.2.3";')
        self.assertEqual(json.loads((server.parent.parent / "package.json").read_text())["version"], "1.2.4-r1")
        self.assertIn('"1.2.3"', (self.root / "dist/server.cjs").read_text())

    def test_refuses_to_overwrite_a_tag(self):
        # 同じ札に別の中身が入ると、前の結果と版で見分けられなくなる
        copy_with_tag(self.root, self.root / "bench", "r1")
        with self.assertRaises(SystemExit):
            copy_with_tag(self.root, self.root / "bench", "r1")

    def test_stops_when_the_version_is_not_in_the_build(self):
        (self.root / "dist/server.cjs").write_text("var VERSION;")
        with self.assertRaises(SystemExit):
            copy_with_tag(self.root, self.root / "bench", "r1")
        self.assertFalse((self.root / "bench/r1").exists())

    def test_tag_is_a_plain_name(self):
        self.assertIsNone(tag_problem("0.18.2-r1"))
        for tag in ("", "..", "../x", "a/b", 'a"b', "-r1"):
            self.assertIsNotNone(tag_problem(tag), tag)


class ManyTest(unittest.TestCase):
    def test_makes_one_command_per_set_and_ai(self):
        found = commands(["codex", "copilot"], "11,15", 2)
        self.assertEqual([(name, command[-4:]) for name, command in found], [
            ("codex 1 組目", ["--ai", "codex", "--prompts", "11,15"]), ("copilot 1 組目", ["--ai", "copilot", "--prompts", "11,15"]),
            ("codex 2 組目", ["--ai", "codex", "--prompts", "11,15"]), ("copilot 2 組目", ["--ai", "copilot", "--prompts", "11,15"])])

    def test_the_set_of_all_covers_every_prompt_once(self):
        # ここから漏れた題は、--set では流せない
        prompts = load_prompts(PROMPTS.read_text(), FENCES)
        self.assertEqual(list(GROUPS["all"]), sorted(prompts))

    def test_unknown_tag_stops_before_calling_any_ai(self):
        with tempfile.TemporaryDirectory() as folder, self.assertRaises(SystemExit):
            server_of_tag("no-such-tag", pathlib.Path(folder))


class WhyTest(unittest.TestCase):
    def row(self, total, problems=(), warnings=()):
        return {"number": 16, "ai": "codex", "seconds": 85, "total": total, "worked": True, "stem": pathlib.Path("20261224-140356/16-codex"),
                "result": {"problems": list(problems), "warnings": list(warnings), "points": {"図": 10, "見やすさ": 16, "total": total}}}

    def test_says_the_reasons_and_marks_scores_below_the_goal(self):
        good, bad = lines_of([self.row(76, warnings=["線の十字"]), self.row(35, problems=["短絡"])], 72)
        self.assertIn("線の十字", good)
        self.assertNotIn("未満", good)
        self.assertIn("72 点未満", bad)
        self.assertIn("短絡", bad)

    def test_a_reply_without_a_fence_counts_as_zero(self):
        [line] = lines_of([self.row(0, problems=["返事にフェンスが無い"])], 72)
        self.assertIn("0 点", line)
        self.assertIn("72 点未満", line)

    def test_picks_version_ai_and_prompt(self):
        keep = wanted("r1", {"codex"}, {16})
        row = {"ai": "codex", "number": 16, "versions": {"fence-mcp": "r1"}}
        self.assertTrue(keep(row))
        for other in ({"ai": "grok"}, {"number": 1}, {"versions": {"fence-mcp": "r2"}}, {"versions": None}):
            self.assertFalse(keep({**row, **other}))

    def test_load_skips_rows_before_scoring(self):
        with tempfile.TemporaryDirectory() as folder:
            one = pathlib.Path(folder, "20260101-000000")
            one.mkdir()
            (one / "summary.json").write_text('[{"number": 1, "ai": "codex"}]')  # 記録のファイルが無いので、採点すると落ちる
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(load(pathlib.Path(folder), lambda row: False), [])


if __name__ == "__main__":
    unittest.main()
