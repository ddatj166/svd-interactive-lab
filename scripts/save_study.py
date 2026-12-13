"""Tạo cơ sở nền mô phỏng từ chính các khung RGBA của trình duyệt."""

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src" / "python"))

from webcam import learn_background, load_study, save_study, to_vector


def main():
    renderer = Path(__file__).with_name("render-study.mjs")
    output = subprocess.check_output(["node", renderer])
    header, raw = output.split(b"\n", 1)
    config = json.loads(header)
    width, height, samples = config["width"], config["height"], config["samples"]
    pixels = width * height
    frames = np.frombuffer(raw, np.uint8).reshape(samples, 4 * pixels)
    basis = learn_background([to_vector(frame) for frame in frames], pixels)

    # Chỉ thay tệp đang phục vụ sau khi đọc lại thành công.
    target = ROOT / "assets" / "study.npz"
    with TemporaryDirectory(dir=target.parent) as directory:
        temp = Path(directory) / target.name
        save_study(temp, basis, width, height)
        loaded = load_study(temp, width, height)
        if loaded.cols != samples or loaded.rank != basis.rank:
            raise ValueError("Dữ liệu nền lưu thiếu mẫu hoặc sai hạng.")
        temp.replace(target)
    print(f"{target.name}: {samples} khung {width} × {height}, hạng {basis.rank}, "
          f"{target.stat().st_size} byte.")


if __name__ == "__main__":
    main()
