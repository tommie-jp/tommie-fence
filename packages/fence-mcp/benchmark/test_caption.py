import io
import unittest

from PIL import Image

from caption import captioned


def size_after(width, text):
    source = io.BytesIO()
    Image.new("RGB", (width, 100), "white").save(source, "PNG")
    return Image.open(io.BytesIO(captioned(source.getvalue(), text))).size


class CaptionTest(unittest.TestCase):
    def test_adds_band_below_without_widening(self):
        width, height = size_after(419, "Claude Code / claude-sonnet-5-6")
        self.assertEqual(width, 419)
        self.assertGreater(height, 100)

    def test_widens_only_when_smallest_text_does_not_fit(self):
        self.assertGreater(size_after(60, "GitHub Copilot CLI / gpt-6-luna")[0], 60)


if __name__ == "__main__":
    unittest.main()
