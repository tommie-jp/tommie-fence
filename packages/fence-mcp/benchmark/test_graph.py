import pathlib
import tempfile
import unittest

from graph import FILES, averages, draw_graphs


def row(total, yen, seconds):
    points = {"図": 10, "部品と値": 25, "つなぎ方": 25, "見やすさ": 15, "時間": 8, "費用": total - 83, "total": total}
    return {"total": total, "yen": yen, "seconds": seconds, "worked": True, "result": {"points": points}}


FOUND = {(1, "a"): row(88, 10, 30), (2, "a"): row(86, 30, 50), (1, "b"): row(93, 0, 40), (2, "b"): row(93, 0, 40)}
NAMES, PLANS = {"a": "Claude Code (A)", "b": "B CLI (OpenAI)"}, {"a": "有料", "b": "無料"}


class GraphTest(unittest.TestCase):
    def test_averages_work_without_time_and_cost(self):
        first, second = averages(FOUND, ["a", "b"], NAMES, PLANS)
        self.assertEqual((first["name"], first["score"], first["work"], first["yen"], first["seconds"]), ("A", 87, 75, 20, 40))
        self.assertEqual((first["loss"]["見やすさ"], first["loss"]["費用"]), (5, 6))
        self.assertEqual((second["name"], second["yen"]), ("B", 0))

    def test_unknown_cost_stays_unknown(self):
        self.assertIsNone(averages({(1, "a"): row(88, None, 30)}, ["a"], NAMES, PLANS)[0]["yen"])

    def test_draws_all_files(self):
        with tempfile.TemporaryDirectory() as folder:
            draw_graphs(pathlib.Path(folder), FOUND, ["a", "b"], NAMES, PLANS)
            self.assertEqual({p.name for p in pathlib.Path(folder).iterdir()}, set(FILES))


if __name__ == "__main__":
    unittest.main()
