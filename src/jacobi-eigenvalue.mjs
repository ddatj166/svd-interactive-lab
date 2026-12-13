// Chéo hóa tại chỗ G đối xứng p × p đã chuẩn hóa, lưu theo hàng.
// W lưu theo cột để xoay hai vectơ riêng liên tiếp trong bộ nhớ.
export function jacobiEigenvalue(G, p, maxSweeps = Math.max(30, 6 * Math.ceil(Math.log2(p)))) {
  const W = new Float64Array(p * p);
  let scale = 0;
  for (let j = 0; j < p; j++) {
    W[j * p + j] = 1;
    scale = Math.max(scale, Math.abs(G[j * p + j]));
  }

  // Ngưỡng tương đối theo từng cặp, kèm sàn cho khối gần 0 của Gram thiếu hạng.
  const eps = Number.EPSILON;
  const floor = eps * eps * scale;
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let changed = false;
    for (let j = 0; j < p - 1; j++) {
      for (let k = j + 1; k < p; k++) {
        const a = G[j * p + j], b = G[k * p + k], g = G[j * p + k];
        const tolerance = eps * Math.sqrt(Math.abs(a)) * Math.sqrt(Math.abs(b));
        if (Math.abs(g) <= Math.max(floor, tolerance)) continue;

        // Nghiệm |t| ≤ 1 của t² + 2τt − 1 = 0 triệt tiêu phần tử G[j,k].
        const tau = (b - a) / (2 * g);
        const t = (tau < 0 ? -1 : 1) / (Math.abs(tau) + Math.hypot(1, tau));
        const c = 1 / Math.hypot(1, t);
        const s = c * t;

        // G ← JᵀGJ. Cập nhật cả hai nửa để giữ đối xứng sau mỗi phép xoay.
        G[j * p + j] = a - t * g;
        G[k * p + k] = b + t * g;
        G[j * p + k] = G[k * p + j] = 0;
        for (let i = 0; i < p; i++) {
          if (i === j || i === k) continue;
          const x = G[j * p + i], y = G[k * p + i];
          G[j * p + i] = G[i * p + j] = c * x - s * y;
          G[k * p + i] = G[i * p + k] = s * x + c * y;
        }

        // W ← WJ, hai tọa độ mới cùng dùng cặp giá trị cũ.
        for (let i = 0; i < p; i++) {
          const x = W[j * p + i], y = W[k * p + i];
          W[j * p + i] = c * x - s * y;
          W[k * p + i] = s * x + c * y;
        }
        changed = true;
      }
    }
    if (!changed) {
      const values = Float64Array.from({ length: p }, (_, j) => G[j * p + j]);
      return { values, W };
    }
  }
  throw new Error('Jacobi chưa hội tụ sau ' + maxSweeps + ' lượt quét.');
}
