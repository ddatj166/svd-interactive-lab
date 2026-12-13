"""Kiểm tra từng phép chiếu và luồng thông điệp của Worker."""

import unittest

import numpy as np
from numpy.testing import assert_allclose, assert_array_equal

from webcam import handle, learn_background, separate_background, to_vector


class WebcamTests(unittest.TestCase):
    def test_fixed_rank_one(self):
        base = np.array([40., 60., 100., 120.])
        basis = learn_background([base, 2 * base, 1.3 * base], 4)
        self.assertEqual(basis.rank, 1)
        self.assertEqual(separate_background(basis, base, 1, 20)["foregroundPixels"], 0)
        changed = np.array([40., 60., 136., 90.])
        result = separate_background(basis, changed, 1, 20)
        assert_array_equal(result["estimate"], base)
        assert_array_equal(result["mask"], [0, 0, 255, 255])
        assert_allclose(result["residual"], [0, 0, 36, -30], atol=1e-10, rtol=0)
        self.assertEqual(result["foregroundPixels"], 2)
        self.assertEqual(separate_background(basis, changed, 1, 120)["foregroundPixels"], 0)
        with self.assertRaises(ValueError):
            learn_background([base], 4)
        with self.assertRaises(ValueError):
            separate_background(basis, np.array([1.]), 1, 20)

    def test_global_brightness_and_rank_clamping(self):
        frame = np.array([80., 120.])
        basis = learn_background([frame / 2, frame], 2)
        assert_array_equal(basis.reference, [60, 90])
        self.assertEqual((basis.rows, basis.cols, basis.rank), (2, 2, 1))
        result = separate_background(basis, frame, 1, 15,
                                     options={"ranks": [0, 1, 99], "previewRank": 0})
        assert_array_equal(result["analysisFrame"], frame)
        assert_array_equal(result["meanResidual"], [20, 30])
        assert_array_equal(result["meanMask"], [255, 255])
        self.assertEqual(result["metrics"]["mean"],
                         {"mae": 25, "rmse": np.sqrt(650), "foregroundPixels": 2})
        assert_array_equal(result["mask"], [0, 0])
        self.assertLess(result["metrics"]["svd"]["rmse"], 1e-10)
        self.assertAlmostEqual(abs(result["coefficients"][0]), np.linalg.norm(frame), places=10)
        views = result["rankViews"]
        self.assertEqual([v["rank"] for v in views], [0, 1])
        assert_array_equal(views[0]["estimate"], [0, 0])
        assert_array_equal(views[0]["mask"], [255, 255])
        assert_array_equal(result["previewEstimate"], views[0]["estimate"])

    def test_orthogonal_projection_and_preview(self):
        basis = learn_background(np.array([[2., 0., 0.], [0., 3., 0.]]), 3)
        frame = np.array([4., 5., 8.])
        result = separate_background(basis, frame, 2, 6,
                                     options={"ranks": [1, 2], "previewRank": 1})
        assert_allclose(basis.U.T @ basis.U, np.eye(2), atol=1e-10)
        assert_allclose(result["coefficients"], basis.U.T @ frame)
        assert_allclose(result["estimateRaw"], [4, 5, 0], atol=1e-10)
        assert_allclose(result["residual"], [0, 0, 8], atol=1e-10)
        assert_allclose(basis.U.T @ result["residual"], 0, atol=1e-10)
        assert_array_equal(result["mask"], [0, 0, 255])
        assert_array_equal(result["previewEstimate"], [0, 5, 0])
        assert_array_equal(result["previewEstimate"], result["rankViews"][0]["estimate"])

    def test_color_residual(self):
        base = np.array([100., 50., 100., 90., 100., 150.])
        changed = np.array([164.3, 50, 85.96, 90, 49.74, 150])
        basis = learn_background([base, base], 2, 3)
        self.assertEqual((basis.rows, basis.rank), (6, 1))
        assert_array_equal(separate_background(basis, base, 1, 20)["mask"], [0, 0])
        result = separate_background(basis, changed, 1, 20)
        assert_array_equal(result["estimate"], base)
        assert_array_equal(result["mask"], [255, 0])
        self.assertEqual(result["foregroundPixels"], 1)
        expected = np.sqrt((64.3 ** 2 + 14.04 ** 2 + 50.26 ** 2) / 3)
        assert_allclose(result["residual"], [expected, 0], atol=1e-5, rtol=0)
        assert_array_equal(separate_background(basis, changed, 1, 60)["mask"], [0, 0])
        with self.assertRaises(ValueError):
            learn_background([base, base], 2)

    def test_person_enters_then_leaves(self):
        reference = 35. + (17 * np.arange(160 * 120)) % 118
        basis = learn_background([reference, reference], reference.size)
        person = np.zeros((120, 160), bool)
        person[25:95, 45:115] = True
        entered = 0.8 * np.where(person.ravel(), 240, reference) - 18
        left = 1.12 * reference + 40
        before = separate_background(basis, reference, 1, 18, True)
        during = separate_background(basis, entered, 1, 18, True, before["lighting"])
        after = separate_background(basis, left, 1, 18, True, during["lighting"])
        self.assertGreater(separate_background(basis, left, 1, 18)["foregroundPixels"], 1000)
        assert_array_equal(during["mask"], 255 * person.ravel())
        self.assertEqual(during["metrics"]["mean"]["foregroundPixels"], 70 * 70)
        self.assertEqual(after["foregroundPixels"], 0)
        self.assertLess(after["metrics"]["mean"]["rmse"], 1e-8)
        for result in (before, during, after):
            self.assertTrue(result["lighting"]["confident"])
            assert_array_equal(result["estimate"], reference)
            use = ~person.ravel() if result is during else slice(None)
            assert_allclose(result["analysisFrame"][use], reference[use], atol=1e-8, rtol=0)
        obscured = np.tile([0., 255.], reference.size // 2)
        held = separate_background(basis, obscured, 1, 18, True, during["lighting"])
        self.assertEqual(held["lighting"], {**during["lighting"], "confident": False})

    def test_rgb_stabilization(self):
        pixels = 1200
        reference = (45. + (17 * np.arange(pixels)) % 108 + 10 * np.arange(3)[:, None]).ravel()
        basis = learn_background([reference, reference], pixels, 3)
        foreground = reference.copy()
        foreground[:240] += 60
        foreground[pixels:pixels + 240] -= 60 * 0.2126 / 0.7152
        during = separate_background(basis, 0.86 * foreground - 30, 1, 20, True)
        bright = 1.08 * reference + 60
        after = separate_background(basis, bright, 1, 20, True, during["lighting"])
        self.assertTrue(during["lighting"]["confident"] and after["lighting"]["confident"])
        self.assertAlmostEqual(during["lighting"]["gain"], 0.86, places=10)
        self.assertAlmostEqual(during["lighting"]["offset"], -30, places=10)
        self.assertEqual(during["foregroundPixels"], 240)
        assert_array_equal(during["mask"], (np.arange(pixels) < 240) * 255)
        assert_array_equal(during["estimate"], reference)
        self.assertEqual(after["foregroundPixels"], 0)
        self.assertGreater(separate_background(basis, bright, 1, 20)["foregroundPixels"], 240)

    def test_worker_protocol_and_reset(self):
        self.addCleanup(handle, {"kind": "reset", "id": 10})
        rgba = np.repeat([40, 60, 100, 120], 4).astype(np.uint8)
        training = [rgba, rgba * 2, (rgba * 1.3).astype(np.uint8)]
        learned = handle({"kind": "learn", "id": 1, "frames": training, "pixelCount": 4})
        self.assertEqual(learned["numericalRank"], 1)
        self.assertEqual(learned["spectrum"][1], 0)
        self.assertEqual((learned["rows"], learned["cols"], learned["p"]), (4, 3, 3))
        self.assertEqual(learned["Vt"].size, 9)
        assert_allclose(learned["mean"], 4.3 / 3 * to_vector(rgba), atol=1e-10)
        mode = handle({"kind": "mode", "id": 7, "index": 0})
        self.assertEqual(mode["index"], 0)
        assert_array_equal(mode["mode"], learned["modes"][0])
        frame = np.repeat([40, 60, 136, 90], 4).astype(np.uint8)
        message = {"kind": "separate", "id": 2, "frame": frame, "rank": 1,
                   "threshold": 20, "ranks": [0, 1], "previewRank": 1}
        result = handle(message)
        self.assertEqual(result["id"], 2)
        assert_array_equal(result["mask"], [0, 0, 255, 255])
        assert_array_equal(result["rankViews"][1]["estimate"], result["estimate"])
        assert_array_equal(result["previewEstimate"], result["estimate"])
        handle({"kind": "reset", "id": 3})
        with self.assertRaises(ValueError):
            handle(message)
        color = np.array([100, 100, 100, 255, 50, 90, 150, 255], dtype=np.uint8)
        learned = handle({"kind": "learn", "id": 5, "frames": [color, color],
                          "pixelCount": 2, "channels": 3})
        self.assertEqual(learned["modes"][0].size, 6)
        color[:3] = [164, 86, 50]
        result = handle({**message, "id": 6, "frame": color})
        assert_array_equal(result["mask"], [255, 0])
        self.assertEqual(result["residual"].size, 2)
