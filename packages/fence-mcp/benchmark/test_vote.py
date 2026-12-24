import http.client
import http.server
import io
import json
import pathlib
import tempfile
import threading
import unittest

from PIL import Image

import votes
from caption import captioned
from sheet import gap_lines, summary
from vote import handler, looks, without_name


class VotesTest(unittest.TestCase):
    def test_rejects_unknown_words_and_drops_reasons_of_good(self):
        self.assertEqual(votes.checked("良い", ["間延び"]), {"mark": "良い", "reasons": []})
        for mark, reasons in (("最高", []), ("だめ", ["色"]), ("だめ", "間延び")):
            self.assertRaises(ValueError, votes.checked, mark, reasons)

    def test_lists_figures_where_people_and_machine_disagree(self):
        found = {(n, "codex"): {"worked": True, "total": total, "model": "m", "stem": pathlib.Path("r/d", f"{n}-codex")}
                 for n, total in ((1, 80), (2, 80), (3, 45))}
        given = {"d/1-codex": {"mark": "だめ", "reasons": ["間延び"]}, "d/2-codex": {"mark": "良い", "reasons": []}, "d/3-codex": {"mark": "良い", "reasons": []}}
        self.assertEqual([row[0] for row in votes.gaps(found, given)], [1, 3])
        self.assertIn("80 (だめ) | 80 (良い) | 45 (良い)", summary(found, given))
        self.assertIn("「だめ (間延び)」", gap_lines(found, given)[1])
        self.assertEqual(gap_lines(found, {}), [])


class PageTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.file = pathlib.Path(self.folder.name, "votes.json")
        out = io.BytesIO()
        Image.new("RGB", (400, 300), "red").save(out, "PNG")
        self.png = pathlib.Path(self.folder.name, "1-a.png")
        self.png.write_bytes(captioned(out.getvalue(), "Codex CLI / x"))
        deck = {"tag": {"key": "d/1-a", "png": self.png, "title": "題 1", "look": "", "after": "Codex・機械の点 80 / 80"}}
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler(deck, self.file))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def call(self, method, path, body=None, **headers):
        line = http.client.HTTPConnection("127.0.0.1", self.server.server_port)
        line.request(method, path, json.dumps(body) if body else None, {"Content-Type": "application/json", **headers})
        reply = line.getresponse()
        data = reply.read()
        line.close()
        return reply.status, data

    def test_votes_undo_and_hide_the_name(self):
        _, before = self.call("GET", "/cards")
        self.assertNotIn("Codex", before.decode())
        self.assertEqual(self.call("POST", "/vote", {"id": "tag", "mark": "惜しい", "reasons": ["間延び"]})[0], 200)
        self.assertEqual(votes.read(self.file), {"d/1-a": {"mark": "惜しい", "reasons": ["間延び"]}})
        self.assertEqual(json.loads(self.call("GET", "/cards")[1])["waiting"], [])
        self.call("POST", "/undo", {"id": "tag"})
        self.assertEqual(votes.read(self.file), {})
        self.assertEqual(Image.open(io.BytesIO(without_name(self.png))).size, (400, 300))

    def test_refuses_other_sites_and_bad_requests(self):
        good = {"id": "tag", "mark": "だめ"}
        self.assertEqual(self.call("POST", "/vote", good, Origin="http://example.com")[0], 403)
        self.assertEqual(self.call("GET", "/cards", Host="example.com")[0], 403)
        self.assertEqual(self.call("POST", "/vote", good, **{"Content-Type": "text/plain"})[0], 403)
        self.assertEqual([self.call("POST", "/vote", bad)[0] for bad in ({"id": "x", "mark": "だめ"}, {"id": "tag", "mark": "?"}, [1])], [400] * 3)
        self.assertFalse(self.file.exists())

    def test_reads_what_to_look_at(self):
        self.assertEqual(looks("## 1. a\n\n**見る所**: 線の **向き**。\n\n## 2. b\n"), {1: "線の 向き。"})


if __name__ == "__main__":
    unittest.main()
