"""Các phép toán dùng lại cơ sở và giá trị kỳ dị đã tính."""

import numpy as np


def _limit(k, size):
    return max(0, min(int(k), size)) if np.isfinite(k) else 0


def reconstruct(factors, k):
    """Nhân từng cột của U với σ tương ứng, tránh dựng ma trận đường chéo."""
    U, sigma, VT = factors
    k = _limit(k, len(sigma))
    return (U[:, :k] * sigma[:k]) @ VT[:k]


def project(U, x, k):
    """Chiếu x lên k cột đầu của cơ sở nền có giá trị kỳ dị khác 0."""
    basis = U[:, :_limit(k, U.shape[1])]
    return basis @ (basis.T @ x)


def spectrum_stats(sigma, k):
    """Tính năng lượng và hai chuẩn sai số từ phổ giảm dần của một ma trận."""
    k = _limit(k, len(sigma))
    if sigma[0] == 0:
        return dict(k=k, energy=None, frobenius=0.0, spectral=0.0)

    # Chuẩn hóa trước khi bình phương, tính trực tiếp đuôi phổ để tránh triệt tiêu.
    power = (sigma / sigma[0]) ** 2
    kept, lost = power[:k].sum(), power[k:].sum()
    return dict(
        k=k,
        energy=float(kept / (kept + lost)),
        frobenius=float(sigma[0] * np.sqrt(lost)),
        spectral=float(sigma[k]) if k < len(sigma) else 0.0,
    )
