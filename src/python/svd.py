"""SVD rút gọn từ trị riêng của ma trận Gram."""

import numpy as np


def svd(A):
    """Trả U (m × p), sigma (p,), VT (p × n), với p = min(m, n)."""
    A = np.asarray(A)
    if A.ndim != 2 or 0 in A.shape or A.dtype.kind not in "iuf":
        raise ValueError("Cần một ma trận số thực có kích thước dương.")
    A = np.asarray(A, dtype=np.float64)
    if not np.isfinite(A).all():
        raise ValueError("Ma trận có phần tử không hữu hạn.")

    # Chọn chiều sao cho Gram chỉ có p × p phần tử. Chia trước khi bình phương.
    m, n = A.shape
    p = min(m, n)
    scale = np.max(np.abs(A))
    if scale == 0:
        return np.eye(m, p), np.zeros(p), np.eye(p, n)
    X = (A.T if m < n else A) / scale

    # eigh trả trị riêng tăng dần và mỗi cột là một vectơ riêng tương ứng.
    B = X.T @ X
    values, V = np.linalg.eigh(B)
    values = values[::-1]
    V = V[:, ::-1]

    # Sai số của Gram nằm trên thang σ². Bỏ cả trị riêng âm nhỏ và dương sát 0.
    tol = np.finfo(float).eps * max(m, n) * values[0]
    if values[-1] < -tol:
        raise ArithmeticError("Trị riêng âm vượt sai số cho phép của Gram.")
    rank = np.count_nonzero(values > tol)
    roots = np.sqrt(values[:rank])
    sigma = np.zeros(p)
    with np.errstate(over="raise", under="ignore"):
        sigma[:rank] = roots * scale

    # Uᵢ = Xvᵢ / √λᵢ. Tính trong đơn vị chuẩn hóa để tránh chia cho số dưới chuẩn.
    U = np.zeros_like(X)
    U[:, :rank] = (X @ V[:, :rank]) / roots

    # QR trên đúng p cột, kể cả cột 0, bổ sung cơ sở mà không tạo Q cỡ m × m
    # khi m > n. Chọn dấu của Q khớp với U ban đầu để giữ tích UΣVᵀ.
    U, R = np.linalg.qr(U, mode="reduced")
    U *= np.where(R.diagonal() < 0, -1, 1)

    if m < n:
        return V, sigma, U.T
    return U, sigma, V.T
