"""Kiểm thử trình xử lý ảnh với dữ liệu RGBA giống Canvas."""

import math
import unittest
from unittest.mock import patch

import numpy as np

from compression import ImageModel, handle


def frame(width, height, values):
    pixels = np.empty((height * width, 4), dtype=np.uint8)
    pixels[:, :3] = np.asarray(values).reshape(height * width, -1)
    pixels[:, 3] = 255
    return {"width": width, "height": height, "data": pixels.ravel()}


class ImageTests(unittest.TestCase):
    def test_full_gray_and_rgb_with_black_channel(self):
        image = frame(3, 2, [40, 15, 80, 0, 60, 13])
        full = ImageModel(image, "gray").render({"rank": 2})
        np.testing.assert_array_equal(full["panes"]["fit"], image["data"])
        self.assertEqual(full["metricAfter"], {"mse": 0, "psnr": math.inf})
        self.assertEqual(full["savedCount"], 12)
        self.assertEqual(full["frobeniusError"], 0)
        self.assertGreaterEqual(full["curve"][0], full["curve"][1])
        self.assertEqual(full["curve"][2], 0)

        image = frame(2, 2, [[0, 20, 50], [0, 60, 15], [0, 0, 30], [0, 0, 80]])
        view = ImageModel(image, "rgb").render({"rule": "energy", "energy": 75, "matrix": "U"})
        self.assertEqual(view["originalCount"], 12)
        self.assertGreaterEqual(view["energy"], 0.75)
        self.assertEqual(view["ks"], [view["ks"][0]] * 3)
        self.assertEqual(view["rank"], 0)
        self.assertEqual(view["matrix"]["rows"], 2)
        self.assertEqual(view["matrix"]["cols"], 2)
        np.testing.assert_array_equal(view["energyCurve"], [0, 0])

    def test_energy_threshold_and_errors(self):
        model = ImageModel(frame(2, 2, [4, 0, 0, 3]), "gray")
        view = model.render({"rule": "energy", "energy": 60})
        self.assertEqual(view["ks"], [1])
        self.assertAlmostEqual(view["energy"], 16 / 25, delta=1e-12)
        self.assertAlmostEqual(view["frobeniusError"], 3, delta=1e-12)
        self.assertAlmostEqual(view["spectralError"], 3, delta=1e-12)
        self.assertAlmostEqual(view["curve"][1], 9 / 4, delta=1e-12)
        self.assertEqual(view["metricAfter"]["mse"], 9 / 4)
        self.assertEqual(model.render({"rule": "energy", "energy": 65})["ks"], [2])

    def test_reuse_rgb_factors(self):
        image = frame(2, 3, [[10, 20, 35], [7, 5, 0], [80, 90, 50],
                             [9, 5, 3], [20, 6, 1], [1, 3, 5]])
        model = ImageModel(image, "rgb")
        with patch("compression.svd", side_effect=AssertionError("SVD bị gọi lại")):
            for rank in (0, 1, 2, 1):
                for channel in range(3):
                    view = model.render({"channel": channel, "rank": rank, "componentStart": 0})
                    self.assertIs(view["spectrum"], model.factors[channel][1])
                    self.assertEqual(len(view["components"]["items"]), 2)
                    self.assertEqual(view["savedCount"], 3 * rank * (2 + 3 + 1))
                    if rank == 0:
                        self.assertEqual(view["energy"], 0)
                        self.assertIsNone(view["ratio"])
                    if rank == 2:
                        np.testing.assert_array_equal(view["panes"]["fit"], image["data"])

    def test_thin_matrix_windows(self):
        model = ImageModel(frame(3, 2, [4, 3, 0, 0, 0, 2]), "gray")

        def read(matrix):
            return model.render({"matrix": matrix, "rank": 1})["matrix"]

        for name, cols in [("U", 2), ("Sigma", 2), ("Vt", 3)]:
            window = read(name)
            self.assertEqual((window["rows"], window["cols"]), (2, cols))
        A = np.array(read("A")["values"])
        Ak = np.array(read("Ak")["values"])
        np.testing.assert_allclose(A - Ak, read("residual")["values"], atol=1e-12, rtol=0)
        np.testing.assert_array_equal(Ak, read("component")["values"])

    def test_worker_messages_and_zero_image(self):
        image = frame(1, 1, [0])
        prepare = {"action": "prepare", "id": 7, "frames": [image], "color": "gray"}
        self.assertEqual(handle(prepare), {"action": "prepare", "id": 7})
        render = {"action": "render", "id": 8, "parameters": {"rule": "energy", "energy": 100}}
        response = handle(render)
        self.assertEqual(response["id"], 8)
        self.assertEqual(response["result"]["ks"], [0])
        self.assertIsNone(response["result"]["energy"])
        with self.assertRaises(ValueError):
            handle({**prepare, "color": "invalid"})
        with self.assertRaises(ValueError):
            handle(render)
