import unittest

from run import AIS, CODEX_MODEL, PLANS, model_of


class ModelTest(unittest.TestCase):
    def test_reads_model_from_each_log(self):
        self.assertEqual(model_of("claude", '{"model":"a"}{"model":"b"}{"model":"b"}'), "b")
        self.assertEqual(model_of("copilot", '{"model":"auto"}{"model":"auto"}{"model":"g"}'), "g")
        self.assertEqual(model_of("grok", '{"modelUsage":{"grok-x":{}}}'), "grok-x")
        self.assertEqual(model_of("codex", ""), CODEX_MODEL)
        self.assertIsNone(model_of("gemini", ""))

    def test_every_ai_has_plan(self):
        self.assertEqual(set(AIS), set(PLANS))


if __name__ == "__main__":
    unittest.main()
