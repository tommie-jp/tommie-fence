import unittest

from run import AIS, CODEX_MODEL, PLANS, PRODUCTS, model_of, signature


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


class SignatureTest(unittest.TestCase):
    def test_joins_ai_and_model(self):
        self.assertEqual(signature("codex", "g-1"), "Codex CLI / g-1")

    def test_leaves_out_unknown_model(self):
        self.assertEqual(signature("grok", None), "Grok CLI")


if __name__ == "__main__":
    unittest.main()
