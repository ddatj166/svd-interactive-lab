"""Học nền từ các cột của D và tách tiền cảnh trong Worker Python."""

from dataclasses import dataclass
from functools import lru_cache

import numpy as np

from low_rank import project
from svd import svd


@dataclass
class Background:
    U: np.ndarray
    s: np.ndarray
    Vt: np.ndarray
    reference: np.ndarray
    channels: int = 1

    def __post_init__(self):
        self.rows, self.p = self.U.shape
        self.cols = self.Vt.shape[1]
        self.rank = int(np.count_nonzero(self.s))


def _luminance(rgb):
    red, green, blue = rgb
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def to_vector(rgba, channels=1):
    """Duyệt từng hàng ảnh. RGB lưu thành ba khối liên tiếp, bỏ kênh alpha."""
    rgb = np.asarray(rgba).reshape(-1, 4)[:, :3].T
    if channels == 1:
        return _luminance(rgb)
    if channels == 3:
        return rgb.astype(float).ravel()
    raise ValueError("Khung nền phải là ảnh xám hoặc RGB.")


def learn_background(frames, pixel_count, channels=1):
    if channels not in (1, 3):
        raise ValueError("Khung nền phải là ảnh xám hoặc RGB.")
    rows = pixel_count * channels
    if len(frames) < 2 or any(np.shape(x) != (rows,) for x in frames):
        raise ValueError("Cần ít nhất hai khung nền cùng kích thước.")
    # Phân rã D chưa trừ trung bình. Ảnh trung bình chỉ làm mốc hiệu chỉnh sáng.
    D = np.column_stack(frames)
    U, s, Vt = svd(D)
    return Background(np.asfortranarray(U), s, Vt, D.mean(axis=1), channels)


def save_study(path, basis, width, height):
    if basis.channels != 1 or basis.rows != width * height:
        raise ValueError("Cần nền mô phỏng xám cùng độ phân giải.")
    np.savez_compressed(path, width=width, height=height, U=basis.U, s=basis.s,
                        Vt=basis.Vt, reference=basis.reference)


def load_study(path, width, height):
    with np.load(path, allow_pickle=False) as data:
        if data["width"] != width or data["height"] != height:
            raise ValueError("Tệp nền mô phỏng sai độ phân giải.")
        U, s, Vt, reference = (data[key] for key in ("U", "s", "Vt", "reference"))
    rows = width * height
    if (Vt.ndim != 2 or Vt.shape[1] < 2 or s.shape != (min(rows, Vt.shape[1]),)
            or U.shape != (rows, s.size) or Vt.shape[0] != s.size
            or reference.shape != (rows,) or not np.any(s > 0) or np.any(s < 0)
            or np.any(np.diff(s) > 0)
            or not all(np.isfinite(a).all() for a in (U, s, Vt, reference))):
        raise ValueError("Tệp nền mô phỏng thiếu dữ liệu SVD hoặc sai định dạng.")
    return Background(U, s, Vt, reference)


@lru_cache(maxsize=4)
def _sampling_plan(pixel_count):
    """Giữ đúng chuỗi lấy mẫu của demo, tính một lần cho mỗi độ phân giải."""
    count = min(512, pixel_count)
    seed = 391

    def draw():
        nonlocal seed
        seed = (seed * 1664525 + 1013904223) % (2 ** 32)
        return seed / (2 ** 32)

    pixels = [int((i + draw()) * pixel_count / count) for i in range(count)]
    pairs = np.array([[int(draw() * count), int(draw() * count)] for _ in range(48)])
    return np.array(pixels), pairs.T


def _lighting(reference, frame, channels, previous):
    """Khớp y = gain*x + offset từ tối đa 512 mẫu và 48 cặp ứng viên."""
    pixels, (i, j) = _sampling_plan(frame.size // channels)
    if channels == 3:
        x = _luminance(reference.reshape(3, -1)[:, pixels])
        y = _luminance(frame.reshape(3, -1)[:, pixels])
    else:
        x, y = reference[pixels], frame[pixels]

    # Loại cặp có độ tương phản thấp hoặc gần bão hòa trước khi chia.
    valid = ((np.abs(x[i] - x[j]) >= 24) & (np.minimum(y[i], y[j]) > 3)
             & (np.maximum(y[i], y[j]) < 252))
    i, j = i[valid], j[valid]
    slopes = (y[i] - y[j]) / (x[i] - x[j])
    shift = np.sort(y - x)[pixels.size // 2]
    gains = np.r_[previous["gain"], 1, 1, slopes]
    offsets = np.r_[previous["offset"], 0, shift, y[i] - slopes * x[i]]
    valid = (gains >= 0.45) & (gains <= 2.2) & (np.abs(offsets) <= 120)
    gains, offsets = gains[valid], offsets[valid]

    # Ưu tiên số điểm đồng thuận, sau đó đến tổng độ lệch và thứ tự ứng viên.
    prediction = np.clip(gains[:, None] * x + offsets[:, None], 0, 255)
    errors = np.abs(y - prediction)
    inliers = errors <= 6
    support = inliers.sum(axis=1)
    total = np.add.accumulate(np.where(inliers, errors, 0), axis=1)[:, -1]
    best = np.lexsort((total, -support))[0]
    if support[best] < 0.55 * pixels.size:
        return {**previous, "confident": False}
    return dict(gain=float(gains[best]), offset=float(offsets[best]), confident=True)


def _difference(frame, background, channels):
    delta = frame - background
    if channels == 1:
        return delta
    # Với RGB, dùng RMS để sai lệch trái dấu giữa các kênh không triệt tiêu.
    return np.sqrt(np.mean(delta.reshape(3, -1) ** 2, axis=0))


def _measure(frame, background, channels, threshold):
    difference = _difference(frame, background, channels)
    magnitude = np.abs(difference)
    mask = (magnitude > threshold).astype(np.uint8) * 255
    metrics = dict(foregroundPixels=int(np.count_nonzero(mask)),
                   mae=float(magnitude.mean()), rmse=float(np.sqrt(np.mean(difference ** 2))))
    return difference.astype(np.float32), mask, metrics


def _display(values):
    return np.clip(np.rint(values), 0, 255).astype(np.uint8)


def separate_background(basis, frame, rank, threshold, stabilize=False, previous=None, options=None):
    """Tách một khung, tái sử dụng cơ sở. Chế độ gọn chỉ trả dữ liệu để vẽ."""
    options = options or {}
    frame = np.asarray(frame, dtype=float)
    if basis is None or frame.shape != (basis.rows,):
        raise ValueError("Hãy thu nền ở độ phân giải đang sử dụng.")
    channels = basis.channels
    lighting = {"gain": 1, "offset": 0}
    normalized = projection_input = frame
    if stabilize:
        lighting = _lighting(basis.reference, frame, channels, previous or lighting)
        normalized = (frame - lighting["offset"]) / lighting["gain"]
        # Chỉ thay điểm ngoại lai trong bản dùng để chiếu. Tính phần dư trên ảnh thật.
        difference = _difference(normalized, basis.reference, channels)
        outliers = np.abs(difference) > max(12, threshold)
        projection_input = np.where(np.tile(outliers, channels), basis.reference, normalized)

    U = basis.U[:, :basis.rank]
    estimate = project(U, projection_input, rank)
    residual, mask, stats = _measure(normalized, estimate, channels, threshold)
    result = dict(estimate=_display(estimate), residual=residual, mask=mask, lighting=lighting,
                  foregroundPixels=stats["foregroundPixels"], metrics={"svd": stats})
    if options.get("compact"):
        return result

    # Phân tích chi tiết dùng cho đối chứng và so sánh các hạng trên cùng khung.
    coefficients = U.T @ projection_input
    result.update(estimateRaw=estimate, analysisFrame=normalized, coefficients=coefficients,
                  rankViews=[])
    if options.get("compareMean", True):
        diff, mean_mask, mean_stats = _measure(normalized, basis.reference, channels, threshold)
        result.update(meanResidual=diff, meanMask=mean_mask)
        result["metrics"]["mean"] = mean_stats

    def limit(k):
        return max(0, min(int(k), basis.rank)) if np.isfinite(k) else 0

    for k in dict.fromkeys(limit(k) for k in options.get("ranks", [])):
        raw = U[:, :k] @ coefficients[:k]
        diff, view_mask, _ = _measure(normalized, raw, channels, threshold)
        result["rankViews"].append(dict(rank=k, estimate=_display(raw), residual=diff, mask=view_mask))
    if options.get("previewRank") is not None:
        k = limit(options["previewRank"])
        result["previewEstimate"] = _display(U[:, :k] @ coefficients[:k])
    return result


# Mỗi Worker có một mô hình và một phép hiệu chỉnh sáng gần nhất.
_basis = None
_previous = None


def handle(message):
    global _basis, _previous
    kind = message["kind"]
    reply = {"id": message.get("id"), "kind": kind}
    if kind == "reset":
        _basis = _previous = None
    elif kind in ("learn", "load-study"):
        if kind == "learn":
            channels = message.get("channels", 1)
            frames = [to_vector(x, channels) for x in message["frames"]]
            _basis = learn_background(frames, message["pixelCount"], channels)
        else:
            _basis = load_study("/study.npz", message["width"], message["height"])
        _previous = None
        reply.update(numericalRank=_basis.rank, spectrum=_basis.s.tolist(), cols=_basis.cols)
        if not message.get("compact"):
            modes = [_basis.U[:, i].astype(np.float32) for i in range(min(3, _basis.rank))]
            reply.update(rows=_basis.rows, p=_basis.p, mean=_basis.reference,
                         modes=modes, Vt=_basis.Vt.ravel())
    elif _basis is None:
        raise ValueError("Hãy thu nền ở độ phân giải đang sử dụng.")
    elif kind == "mode":
        index = message["index"]
        if not 0 <= index < _basis.rank:
            raise ValueError("Thành phần cơ sở nền không hợp lệ.")
        reply.update(index=index, mode=_basis.U[:, index].astype(np.float32))
    elif kind == "separate":
        frame = to_vector(message["frame"], _basis.channels)
        result = separate_background(_basis, frame, message["rank"], message["threshold"],
                                     message.get("stabilize", False), _previous, message)
        _previous = result["lighting"]
        if not message.get("compact"):
            reply["frame"] = frame
        # Biểu đồ dùng phần dư float32 như ảnh hiển thị, gom giá trị ≥255 vào ô cuối.
        bins = np.minimum(47, np.abs(result["residual"].astype(float)) * 48 / 255).astype(int)
        reply.update(result, bins=np.bincount(bins, minlength=48).astype(np.uint32),
                     above=np.bincount(bins[result["mask"] != 0], minlength=48).astype(np.uint32))
    else:
        raise ValueError("Yêu cầu webcam không hợp lệ.")
    return reply
