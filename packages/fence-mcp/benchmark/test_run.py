import unittest

from run import AIS, CODEX_MODEL, PLANS, PRODUCTS, YEN_PER_USD, cost_of, model_of, signature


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


if __name__ == "__main__":
    unittest.main()
