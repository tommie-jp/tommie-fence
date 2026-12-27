import pathlib
import tempfile
import unittest

from matplotlib.colors import to_hex

from graph import COLORS, FILES, MEDAL, averages, by_cost, by_time, draw_graphs, losses, medals


def row(total, yen, seconds):
    points = {"図": 10, "部品と値": 25, "つなぎ方": 25, "見やすさ": total - 60, "total": total}
    return {"total": total, "yen": yen, "seconds": seconds, "worked": True, "result": {"points": points}}


FOUND = {(1, "a"): row(75, 10, 30), (2, "a"): row(73, 30, 50), (1, "b"): row(80, 0, 40), (2, "b"): row(80, 0, 40)}
NAMES, PLANS = {"a": "Claude Code (A)", "b": "B CLI (OpenAI)"}, {"a": "有料", "b": "無料"}


class GraphTest(unittest.TestCase):
    def test_averages_points_time_and_cost(self):
        first, second = averages(FOUND, ["a", "b"], NAMES, PLANS)
        self.assertEqual((first["name"], first["score"], first["yen"], first["seconds"]), ("A", 74, 20, 40))
        self.assertEqual(first["loss"]["見やすさ"], 6)
        self.assertEqual((second["name"], second["yen"]), ("B", 0))

    def test_unknown_cost_stays_unknown(self):
        self.assertIsNone(averages({(1, "a"): row(75, None, 30)}, ["a"], NAMES, PLANS)[0]["yen"])

    def test_better_is_up_and_right(self):
        """費用も時間も少ないほど良いので、横軸は右へ行くほど小さくする。"""
        stats = averages(FOUND, ["a", "b"], NAMES, PLANS)
        for figure in (by_cost(stats, "score", "題", "出来", (60, 84)), by_time(stats)):
            self.assertTrue(figure.axes[0].xaxis_inverted())

    def test_marks_first_and_second_by_score_then_by_the_axis(self):
        """点が同じなら、安い (速い) ほうが上。どちらも同じなら同じ順位。"""
        stats = [{"score": 80, "yen": 30}, {"score": 79, "yen": 1}, {"score": 80, "yen": 4}, {"score": 80, "yen": 100}]
        self.assertEqual(medals(stats, "yen"), [2, None, 1, None])
        self.assertEqual(medals(stats), [1, 2, 1, 1])

    def test_medal_dots_keep_the_plan_colour_inside(self):
        """順位は外縁の赤で示し、中の色は有料・無料のまま。"""
        stats = averages(FOUND, ["a", "b"], NAMES, PLANS)
        dots = by_time(stats).axes[0].collections[:2]
        self.assertEqual([to_hex(dot.get_facecolor()[0]) for dot in dots], [COLORS["有料"], COLORS["無料"]])
        self.assertEqual({to_hex(dot.get_edgecolor()[0]) for dot in dots}, {MEDAL})

    def test_legend_explains_the_red_outline(self):
        stats = averages(FOUND, ["a", "b"], NAMES, PLANS)
        for figure in (by_cost(stats, "score", "題", "出来", (60, 84)), by_time(stats)):
            labels = [text.get_text() for text in figure.axes[0].get_legend().get_texts()]
            self.assertEqual(labels, ["有料の AI", "無料の AI", "1 位 (赤い外縁)", "2 位 (赤い外縁)"])

    def test_loss_graph_draws_longer_bars_for_higher_scores(self):
        """名前は左、棒の長さが点数で、落とした点はその右に続けて満点まで。"""
        axes = losses(averages(FOUND, ["a", "b"], NAMES, PLANS)).axes[0]
        self.assertFalse(axes.xaxis_inverted())
        self.assertEqual(axes.yaxis.get_ticks_position(), "left")
        self.assertEqual([label.get_text() for label in axes.get_yticklabels()], ["A", "B"])  # 後ろほど上 (良い)
        scores = [bar.get_x() + bar.get_width() for bar in axes.containers[0]]
        self.assertEqual(scores, [74, 80])
        self.assertEqual(max(bar.get_x() + bar.get_width() for group in axes.containers for bar in group), 80)
        self.assertEqual(axes.get_xlim(), (60, 80))

    def test_draws_all_files(self):
        with tempfile.TemporaryDirectory() as folder:
            draw_graphs(pathlib.Path(folder), FOUND, ["a", "b"], NAMES, PLANS, "版: 1")
            self.assertEqual({p.name for p in pathlib.Path(folder).iterdir()}, set(FILES))

    def test_names_of_dots_side_by_side_all_find_a_place(self):
        names = {f"ai{i}": f"Claude Code (Model{i})" for i in range(6)}
        found = {(1, ai): row(80, 10 + i, 23 + 3 * i) for i, ai in enumerate(names)}
        with tempfile.TemporaryDirectory() as folder:
            draw_graphs(pathlib.Path(folder), found, list(names), names, dict.fromkeys(names, "有料"), "版: 1")
            self.assertEqual({p.name for p in pathlib.Path(folder).iterdir()}, set(FILES))


if __name__ == "__main__":
    unittest.main()
