"""Đối chiếu phép tách nền Python với mặt nạ chuẩn từ cảnh JavaScript."""

import json
from pathlib import Path
import subprocess
import unittest

import numpy as np
from numpy.testing import assert_array_equal, assert_allclose

from webcam import learn_background, load_study, separate_background, to_vector


ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 64, 48
PIXELS = WIDTH * HEIGHT


def render(requests, width=WIDTH, height=HEIGHT):
    """Mỗi khung gồm 4 byte màu và 1 byte nhãn cho mỗi điểm ảnh."""
    renderer = ROOT / "tests" / "fixtures" / "render.mjs"
    payload = json.dumps(dict(width=width, height=height, requests=requests))
    raw = subprocess.check_output(["node", renderer], input=payload.encode())
    pixels = width * height
    frames = np.frombuffer(raw, np.uint8).reshape(len(requests), 5 * pixels)
    return frames[:, :4 * pixels], frames[:, 4 * pixels:]


def train_and_capture(preset, channels=1):
    requests = [dict(preset=preset, sample=i) for i in range(24)]
    frames, truth = render(requests + [dict(preset=preset)])
    vectors = [to_vector(frame, channels) for frame in frames]
    return learn_background(vectors[:-1], PIXELS, channels), vectors[-1], truth[-1]


class SimulationTests(unittest.TestCase):
    def test_saved_background(self):
        path = ROOT / "assets" / "study.npz"
        with self.assertRaises(ValueError):
            load_study(path, 120, 160)
        basis = load_study(path, 160, 120)
        self.assertEqual((basis.rows, basis.cols, basis.rank), (19200, 30, 22))
        training = [dict(sample=i) for i in range(30)]
        frames, truth = render(training + [dict(elapsed=3.75)], 160, 120)
        self.assertFalse(truth[:-1].any())
        D = np.column_stack([to_vector(f) for f in frames[:-1]])
        # So sánh ma trận tái tạo để tránh phụ thuộc vào dấu của vectơ kỳ dị.
        assert_allclose((basis.U * basis.s) @ basis.Vt, D, atol=1e-8, rtol=0)
        assert_allclose(basis.reference, D.mean(axis=1), atol=1e-10, rtol=0)
        frame = to_vector(frames[-1])
        first = separate_background(basis, frame, 1, 18)
        sixth = separate_background(basis, frame, 6, 18)
        self.assertLess(sixth["foregroundPixels"], first["foregroundPixels"] / 2)
        last = separate_background(basis, frame, basis.rank, 18)
        self.assertEqual(last["foregroundPixels"], 1438)
        self.assertGreater(np.count_nonzero(last["mask"] & truth[-1]) /
                           np.count_nonzero(last["mask"] | truth[-1]), 0.97)

    def test_training_masks_and_repeatable_noise(self):
        presets = ["static", "global", "local", "foreground", "rank", "rgb", "movement", "unseen"]
        frames, truth = render([dict(preset=p, sample=4, object=True) for p in presets])
        self.assertTrue((frames[:, 3::4] == 255).all())
        self.assertFalse(truth.any())
        frames, masks = render([dict(preset="foreground"), dict(preset="foreground", object=False)]
                               + [dict(preset="foreground", noise=7, tick=i) for i in (9, 9, 10)])
        changed = (frames[0] != frames[1]).reshape(-1, 4).any(axis=1)
        self.assertTrue(masks[0].any())
        assert_array_equal(changed, masks[0] != 0)
        assert_array_equal(frames[2], frames[3])
        self.assertFalse(np.array_equal(frames[3], frames[4]))

    def test_illumination_and_motion(self):
        basis, frame, _ = train_and_capture("global")
        self.assertGreater(np.abs(frame - basis.reference).max(), 18)
        self.assertEqual(separate_background(basis, frame, 1, 18)["foregroundPixels"], 0)
        basis, frame, _ = train_and_capture("local")
        self.assertGreaterEqual(basis.rank, 4)
        self.assertGreater(separate_background(basis, frame, 1, 14)["foregroundPixels"], PIXELS / 3)
        self.assertEqual(separate_background(basis, frame, 4, 14)["foregroundPixels"], 0)
        basis, frame, truth = train_and_capture("movement")
        self.assertFalse(truth.any())
        self.assertGreater(separate_background(basis, frame, 1, 18)["foregroundPixels"], 0)

    def test_isoluminant_object(self):
        basis, frame, truth = train_and_capture("rgb")
        self.assertTrue(truth.any())
        self.assertEqual(separate_background(basis, frame, 1, 18)["foregroundPixels"], 0)
        basis, frame, truth = train_and_capture("rgb", 3)
        assert_array_equal(separate_background(basis, frame, 1, 18)["mask"], truth)

    def test_increasing_rank_on_study_scene(self):
        training = [dict(sample=i) for i in range(30)]
        frames, truth = render(training + [dict(elapsed=0), dict(elapsed=3.75)])
        self.assertFalse(truth[:-1].any())
        person_size = np.count_nonzero(truth[-1])
        self.assertGreater(person_size, 0)
        basis = learn_background([to_vector(f) for f in frames[:30]], PIXELS)
        frame = to_vector(frames[-1])
        previous = PIXELS
        for k in range(1, 7):
            result = separate_background(basis, frame, k, 18)
            kept = np.count_nonzero(result["mask"] & truth[-1])
            self.assertGreater(kept, 0.9 * person_size)
            false_positives = result["foregroundPixels"] - kept
            self.assertLess(false_positives, previous)
            previous = false_positives
