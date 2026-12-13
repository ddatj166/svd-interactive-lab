"""Đối chứng SVD và các phép toán hạng thấp với NumPy."""

import unittest
from unittest.mock import patch

import numpy as np
from numpy.testing import assert_allclose, assert_array_equal

from low_rank import project, reconstruct, spectrum_stats
from svd import svd


BOOK = np.array([[2, -1], [1, 1], [-1, 2]])


class TestSVD(unittest.TestCase):
    def check_factors(self, A, rank):
        original = A.copy()
        m, n = A.shape
        p = min(m, n)
        U, sigma, VT = svd(A)
        assert_array_equal(A, original)
        self.assertEqual(U.shape, (m, p))
        self.assertEqual(sigma.shape, (p,))
        self.assertEqual(VT.shape, (p, n))
        self.assertEqual(np.count_nonzero(sigma), rank)
        self.assertTrue(np.all(sigma[:-1] >= sigma[1:]))
        self.assertTrue(np.all(sigma >= 0))
        assert_allclose(U.T @ U, np.eye(p), atol=1e-11, rtol=0)
        assert_allclose(VT @ VT.T, np.eye(p), atol=1e-11, rtol=0)

        # Đo sai số trên cùng thang để chuẩn Frobenius không tràn hoặc hụt số.
        scale = np.max(np.abs(A)) or 1
        X = A / scale
        s = sigma / scale
        reference = np.linalg.svd(X, compute_uv=False)
        assert_allclose(s, reference, rtol=1e-11, atol=1e-11)
        assert_allclose(X @ VT.T, U * s, atol=1e-11, rtol=1e-11)
        error = np.linalg.norm(X - (U * s) @ VT)
        self.assertLessEqual(error, 1e-11 * np.linalg.norm(X))

    def test_section_4_5_2(self):
        factors = svd(BOOK)
        assert_allclose(factors[1], [3, np.sqrt(3)], rtol=1e-11)
        stats = spectrum_stats(factors[1], 1)
        self.assertAlmostEqual(stats["energy"], 0.75, places=11)
        assert_allclose(reconstruct(factors, 1),
                        [[1.5, -1.5], [0, 0], [-1.5, 1.5]], atol=1e-11)
        assert_array_equal(reconstruct(factors, 0), np.zeros_like(BOOK))

    def test_shapes_and_rank(self):
        for A, rank in [
            (BOOK, 2), (BOOK.T, 2), (np.array([[2, 4, 6], [1, 2, 3]]), 1),
            (np.diag([3, -3, 1]), 3), (np.eye(4), 4), (np.array([[-2.5]]), 1),
            (np.zeros((2, 3)), 0), (np.zeros((3, 2)), 0),
            (np.array([[3, -4, 2, 8]]), 1), (np.array([[3], [-4], [2], [8]]), 1),
            (np.diag([1, 1 - 1e-12, 1e-6]), 3),
            (np.array([[-4, -3e-164], [2, -2e-164], [3, -3e-164]]), 1),
        ]:
            with self.subTest(A=A):
                self.check_factors(A, rank)
        self.assertEqual(spectrum_stats(np.zeros(1), 0),
                         dict(k=0, energy=None, frobenius=0, spectral=0))

    def test_rank_deficient_products(self):
        rng = np.random.default_rng(127)
        for m, n, r in [(20, 4, 2), (6, 19, 4), (5, 5, 3)]:
            self.check_factors(rng.normal(size=(m, r)) @ rng.normal(size=(r, n)), r)

    def test_extreme_scales(self):
        for scale in [1e-250, 1e250]:
            self.check_factors(BOOK * scale, 2)
            stats = spectrum_stats(svd(BOOK * scale)[1], 1)
            self.assertAlmostEqual(stats["energy"], 0.75, places=11)
            self.assertAlmostEqual(stats["frobenius"] / scale, np.sqrt(3), places=11)
        with self.assertRaises(FloatingPointError):
            svd(np.full((2, 1), np.finfo(float).max))

    def test_numerical_rank_cutoff(self):
        for x in [1, 1 - 1e-12, 1e-6, 1e-10]:
            A = np.diag([1, x])
            factors = svd(A)
            keep = x * x > 2 * np.finfo(float).eps
            assert_allclose(factors[1], [1, x if keep else 0], atol=1e-16)
            self.assertAlmostEqual(abs(reconstruct(factors, 2)[1, 1] - x),
                                   0 if keep else x, places=15)
        tiny = np.nextafter(0.0, 1.0)
        A = np.array([[1, 1, 0], [1, 1, 1], [0, 1, 1]])
        self.check_factors(A, 3)
        U, s, VT = svd(tiny * A)
        assert_array_equal(s, [2 * tiny, tiny, 0])
        assert_allclose(U.T @ U, np.eye(3), atol=1e-11)
        assert_allclose(VT @ VT.T, np.eye(3), atol=1e-11)

    def test_negative_eigenvalue(self):
        for value in [-1e-16, -1e-2]:
            with patch("numpy.linalg.eigh", return_value=(np.array([value, 1]), np.eye(2))):
                if value < -1e-15:
                    with self.assertRaises(ArithmeticError):
                        svd(np.diag([0, 1]))
                else:
                    assert_array_equal(svd(np.diag([0, 1]))[1], [1, 0])

    def test_invalid_input(self):
        for A in [[], [1, 2], np.empty((1, 0)), np.ones((1, 2, 3)),
                  [[np.nan]], [[np.inf]], [[1j]], [["one"]], [[1, 2], [1]]]:
            with self.subTest(A=A), self.assertRaises(ValueError):
                svd(A)
        with self.assertRaises(ValueError):
            project(np.eye(3), [1], 1)

    def test_eckart_young(self):
        A = np.random.default_rng(127).uniform(-1, 1, size=(18, 25))
        factors = svd(A)
        previous = np.inf
        for k in range(19):
            residual = A - reconstruct(factors, k)
            stats = spectrum_stats(factors[1], k)
            error = np.linalg.norm(residual, "fro")
            self.assertAlmostEqual(error, stats["frobenius"], places=11)
            self.assertAlmostEqual(np.linalg.norm(residual, 2), stats["spectral"], places=11)
            self.assertLessEqual(error, previous)
            previous = error

    def test_projection(self):
        U, _, _ = svd([[2, 4], [1, 2], [0, 0]])
        x = np.array([5, 0, 6])
        b = project(U, x, 1)
        assert_allclose(b, [4, 2, 0], atol=1e-11)
        assert_allclose(project(U, x - b, 1), 0, atol=1e-11)
        assert_allclose(project(U, b, 1), b, atol=1e-11)
        assert_allclose(project(U, x, 0), 0)

    def test_thin_webcam(self):
        A = np.ones((19200, 30))
        with patch("numpy.linalg.qr", wraps=np.linalg.qr) as qr:
            U, s, VT = svd(A)
        self.assertEqual(qr.call_args.kwargs["mode"], "reduced")
        self.assertEqual(U.shape, A.shape)
        self.assertEqual(np.count_nonzero(s), 1)
        self.assertEqual(U.nbytes + s.nbytes + VT.nbytes, 8 * (19200 * 30 + 30 + 30**2))
        assert_allclose(U.T @ U, np.eye(30), atol=1e-11, rtol=0)
        assert_allclose((U * s) @ VT, A, atol=1e-11, rtol=0)
