"""Offline FSRCNN regression tests with synthetic luminance only."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools/video/hd"))
import models


class ModelTests(unittest.TestCase):
    def setUp(self):
        # Linear gradient crossing tile boundaries with a sharp rectangle.
        self.sample = np.linspace(20, 220, 271, dtype=np.float32)[None, :].repeat(42, axis=0)
        self.sample[13:32, 225:261] = 15

    def test_select_known_scale(self):
        best, scores = models.select_model(self.sample)
        self.assertEqual(set(scores), {"FSRCNN_x2", "FSRCNN_x3", "FSRCNN_x4", "Lanczos"})
        self.assertTrue(all(np.isfinite(v) for v in scores.values()))
        self.assertEqual(best, max((k for k in scores if k != "Lanczos"), key=scores.get))
        self.assertEqual((best, scores), models.select_model(self.sample))

    def test_scales_and_tile_overlap(self):
        for factor in (2, 3, 4):
            name = f"FSRCNN_x{factor}"
            y = models.upscale(self.sample, name)
            self.assertEqual(y.dtype, np.float32)
            self.assertEqual(y.shape, (42 * factor, 271 * factor))
            self.assertTrue(0 <= y.min() <= y.max() <= 255)
            self.assertLess(float(np.mean(abs(y[::factor, ::factor] - self.sample))), 6)
            # Shift the tile boundary and compare the interior.
            sub = models.upscale(self.sample[:, 70:], name)
            np.testing.assert_allclose(y[:, 80 * factor:], sub[:, 10 * factor:], atol=.002)

    def test_invalid_inputs(self):
        for invalid in [np.array([[np.nan]]), np.zeros((2, 0)), np.zeros((2, 3, 2))]:
            with self.assertRaises(ValueError):
                models.select_model(invalid)
        with self.assertRaises(ValueError):
            models.upscale(self.sample, "../arbitrary-file")

    def test_no_download_on_missing_or_changed_weights(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {"H4_MODEL_DIR": folder}):
            with patch("urllib.request.urlopen", side_effect=AssertionError("network call")):
                with self.assertRaisesRegex(ValueError, "install"):
                    models.select_model(self.sample)
                path = Path(folder, "FSRCNN_x3.pb")
                path.write_bytes(b"bad")
                with self.assertRaisesRegex(ValueError, "SHA-256"):
                    models.upscale(self.sample, "FSRCNN_x3")


if __name__ == "__main__":
    unittest.main()
