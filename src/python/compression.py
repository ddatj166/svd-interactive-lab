"""Nén ảnh xám hoặc RGB. Mỗi Worker giữ SVD của một ảnh trong bộ nhớ."""

import math

import numpy as np

from low_rank import reconstruct
from svd import svd


def rgba(channels):
    """Đưa các kênh C × H × W về thứ tự RGBA liên tiếp của Canvas."""
    _, height, width = channels.shape
    image = np.empty((height, width, 4), dtype=np.uint8)
    # Canvas làm tròn về số chẵn gần nhất khi phần lẻ đúng bằng 0,5.
    image[..., :3] = np.rint(np.clip(channels, 0, 255)).transpose(1, 2, 0)
    image[..., 3] = 255
    return image.ravel()


def scores(original, fit):
    # Giữ quy ước Math.round của phép đo cũ trên ảnh giới hạn ở 8 bit.
    reference = np.floor(np.clip(original, 0, 255) + 0.5)
    candidate = np.floor(np.clip(fit, 0, 255) + 0.5)
    mse = float(np.mean((reference - candidate) ** 2))
    psnr = 10 * math.log10(255 ** 2 / mse) if mse else math.inf
    return {"mse": mse, "psnr": psnr}


def previews(factors, start):
    """Lấy mẫu trực tiếp từng tích ngoài σᵢuᵢvᵢᵀ tại tâm các ô xem trước."""
    U, sigma, VT = factors
    rows, cols = U.shape[0], VT.shape[1]
    scale = min(1, 48 / max(rows, cols))
    width = max(1, int(cols * scale + 0.5))
    height = max(1, int(rows * scale + 0.5))
    y = ((np.arange(height) + 0.5) * rows / height).astype(int)
    x = ((np.arange(width) + 0.5) * cols / width).astype(int)
    first = min(max(int(start), 0), 4 * ((len(sigma) - 1) // 4))
    neutral = np.array([47, 51, 58])
    items = []
    for i in range(first, min(first + 4, len(sigma))):
        values = np.outer(sigma[i] * U[y, i], VT[i, x])
        amount = np.abs(values[..., None])
        peak = amount.max()
        if peak:
            amount /= peak
        end = np.where(values[..., None] < 0, [105, 170, 246], [251, 163, 99])
        pixels = np.empty((height, width, 4), dtype=np.uint8)
        pixels[..., :3] = np.rint(neutral + amount * (end - neutral))
        pixels[..., 3] = 255
        items.append({"index": i, "pixels": pixels.ravel()})
    return {"first": first, "width": width, "height": height, "items": items}


def matrix_window(factors, original, fit, k, params):
    """Đọc tối đa 5 × 6 ô. Chỉ dựng phần Σ hoặc tích ngoài được yêu cầu."""
    U, sigma, VT = factors
    kind = params.get("matrix", "A")
    matrix = {"U": U, "Vt": VT, "Ak": fit}.get(kind, original)
    rows, cols = (len(sigma), len(sigma)) if kind == "Sigma" else matrix.shape
    row = min(max(int(params.get("row", 0)), 0), rows - 1)
    col = min(max(int(params.get("col", 0)), 0), cols - 1)
    y = slice(row, row + 5)
    x = slice(col, col + 6)
    if kind == "Sigma":
        indices = np.arange(len(sigma))
        values = np.where(indices[y, None] == indices[x], sigma[x], 0)
    elif kind == "component":
        i = max(0, k - 1)
        values = np.outer(sigma[i] * U[y, i], VT[i, x])
    elif kind == "residual":
        values = original[y, x] - fit[y, x]
    else:
        values = matrix[y, x]
    return {"rows": rows, "cols": cols, "startRow": row, "startCol": col,
            "values": values.tolist()}


class ImageModel:
    def __init__(self, frame, color):
        self.height, self.width = int(frame["height"]), int(frame["width"])
        pixels = np.asarray(frame["data"], dtype=np.uint8).reshape(self.height, self.width, 4)
        rgb = pixels[..., :3].transpose(2, 0, 1).astype(float)
        if color == "gray":
            gray = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]
            self.channels = gray[None, ...]
        elif color == "rgb":
            self.channels = rgb
        else:
            raise ValueError("Chế độ ảnh phải là gray hoặc rgb.")
        self.factors = [svd(channel) for channel in self.channels]
        self.original = rgba(self.channels)
        # Một hạng k chung cho mọi kênh. Cộng từ cuối để giữ độ chính xác của đuôi phổ.
        power = np.sum([sigma ** 2 for _, sigma, _ in self.factors], axis=0)
        self.retained = np.r_[0.0, np.cumsum(power)]
        self.discarded = np.r_[np.cumsum(power[::-1])[::-1], 0.0]
        self.curve = self.discarded / self.channels.size
        self.counts = np.arange(len(power) + 1, dtype=float) * (
            self.width + self.height + 1
        ) * len(self.factors)

    def render(self, params):
        channel = min(max(0, int(params.get("channel", 0))), len(self.factors) - 1)
        factors = self.factors[channel]
        sigma = factors[1]
        total = float(self.retained[-1])
        if params.get("rule") == "energy":
            # Tìm k nhỏ nhất đạt tỉ lệ yêu cầu trên toàn ảnh, kể cả k = 0.
            target = total * (params["energy"] / 100)
            k = int(np.searchsorted(self.retained, target))
        else:
            k = int(params["rank"])
        k = max(0, min(k, len(sigma)))
        fit = np.stack([reconstruct(f, k) for f in self.factors])
        error = 4 * np.sqrt(np.mean((self.channels - fit) ** 2, axis=0, keepdims=True))
        saved = int(self.counts[k])
        size = self.channels.size
        # Đồ thị năng lượng chỉ xét kênh đang xem, thanh năng lượng xét mọi kênh.
        cumulative = np.cumsum(sigma ** 2)
        if cumulative[-1]:
            cumulative /= cumulative[-1]
        result = {
            "width": self.width, "height": self.height, "channel": channel,
            "panes": {"original": self.original, "fit": rgba(fit), "error": rgba(error)},
            "ks": [k] * len(self.factors), "maxRank": len(sigma),
            "rank": int(np.count_nonzero(sigma)), "spectrum": sigma,
            "curve": self.curve, "countCurve": self.counts, "energyCurve": cumulative,
            "frobeniusError": math.sqrt(self.discarded[k]),
            "spectralError": float(sigma[k]) if k < len(sigma) else 0.0,
            "energy": float(self.retained[k] / total) if total else None,
            "metricAfter": scores(self.channels, fit),
            "originalCount": size, "savedCount": saved,
            "reduction": 100 * (1 - saved / size), "ratio": size / saved if saved else None,
            "matrix": matrix_window(factors, self.channels[channel], fit[channel], k, params),
        }
        if "componentStart" in params:
            result["components"] = previews(factors, params["componentStart"])
        return result


_model = None


def handle(message):
    """Chỉ phân rã khi đổi ảnh hoặc đổi chế độ xám/RGB."""
    global _model
    action = message["action"]
    reply = {"action": action, "id": message["id"]}
    if action == "prepare":
        _model = None
        _model = ImageModel(message["frames"][0], message["color"])
    elif action == "render" and _model is not None:
        reply["result"] = _model.render(message["parameters"])
    else:
        raise ValueError("Cần chuẩn bị ảnh trước khi dựng.")
    return reply
