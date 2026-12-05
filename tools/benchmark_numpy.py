"""Compare against the same float64 inputs exported by benchmark.mjs."""
import json
import sys
from pathlib import Path
from statistics import median
from time import perf_counter

import numpy as np

directory = Path(sys.argv[1])
repeats = int(sys.argv[2]) if len(sys.argv) > 2 else 5
for fixture in sorted(directory.glob("*.json")):
    data = json.loads(fixture.read_text())
    a = np.fromfile(fixture.with_suffix(".bin"), dtype="<f8").reshape(data["rows"], data["cols"])
    times = []
    for _ in range(repeats + 1):
        start = perf_counter()
        _, spectrum, _ = np.linalg.svd(a, full_matrices=False)
        times.append((perf_counter() - start) * 1000)
    err = max(abs(spectrum - data["spectrum"])) / max(1, spectrum[0])
    print(f'{data["workload"]}: NumPy median {median(times[1:]):.2f} ms, relative spectrum error {err:.3g}')
