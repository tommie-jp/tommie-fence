import pathlib
import tempfile
import unittest

from run import AIS, CODEX_MODEL, PLANS, PRODUCTS, YEN_PER_USD, cost_of, masked, model_of, signature, why_stopped, with_server


class ModelTest(unittest.TestCase):
    def test_reads_model_from_each_log(self):
        self.assertEqual(model_of("claude", '{"model":"a"}{"model":"b"}{"model":"b"}'), "b")
        self.assertEqual(model_of("copilot", '{"model":"auto"}{"model":"auto"}{"model":"g"}'), "g")
        self.assertEqual(model_of("grok", '{"modelUsage":{"grok-x":{}}}'), "grok-x")
        self.assertEqual(model_of("codex", ""), CODEX_MODEL)
        self.assertIsNone(model_of("gemini", ""))

    def test_every_ai_has_plan(self):
        self.assertEqual(set(AIS), set(PLANS))
        self.assertEqual(set(AIS), set(PRODUCTS))


class MaskTest(unittest.TestCase):
    def test_hides_the_access_key_but_not_other_hex(self):
        key = "0123456789abcdef" * 3
        said = masked(f"Client error '429' for url 'https://fence.example/mcp/{key}' / Bearer {key}")
        self.assertNotIn(key, said)
        self.assertIn("/mcp/<キー>'", said)
        self.assertIn("Bearer <キー>", said)
        # コミットのハッシュ (40 桁) と sha256 (64 桁) は、キーの形ではないので残す
        self.assertEqual(masked("a" * 40 + " " + "b" * 64), "a" * 40 + " " + "b" * 64)


class StoppedTest(unittest.TestCase):
    def test_tells_the_reason_written_in_the_log(self):
        log = '{"type":"error","message":"usage limit"}\n{"type":"turn.failed","error":{"message":"usage limit"}}'
        self.assertEqual(why_stopped({"log": log, "stderr": "WARNING: approval"}), "usage limit")
        self.assertEqual(why_stopped({"log": "", "stderr": "402"}), "402")
        self.assertEqual(why_stopped({"stderr": ""}), "CLI が失敗")


class CostTest(unittest.TestCase):
    def test_reads_last_cost_only_for_paid_ai(self):
        log = '{"total_cost_usd":0.1}\n{"total_cost_usd":0.25}'
        self.assertEqual([cost_of("claude", log), cost_of("grok", log), cost_of("claude", "")], [0.25 * YEN_PER_USD, 0, None])


class SignatureTest(unittest.TestCase):
    def test_joins_ai_model_and_server_version(self):
        self.assertEqual(signature("codex", "g-1", {"fence-mcp": "0.16.1"}), "Codex CLI / g-1 / fence-mcp 0.16.1")

    def test_leaves_out_unknown_model_and_version(self):
        for versions in (None, {}):
            self.assertEqual(signature("grok", None, versions), "Grok CLI")


class WithServer(unittest.TestCase):
    def test_a_reply_without_a_fence_still_records_the_server(self):
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            (root / "package.json").write_text('{"version": "1.2.3"}')
            server = root / "dist" / "server.cjs"
            self.assertEqual(with_server({"verdict": "不合格"}, server)["versions"], {"fence-mcp": "1.2.3"})
            self.assertNotIn("versions", with_server({"verdict": "動かず"}, server))
            kept = {"verdict": "合格", "versions": {"fence-mcp": "0.1.0"}}
            self.assertEqual(with_server(kept, server), kept)


if __name__ == "__main__":
    unittest.main()
