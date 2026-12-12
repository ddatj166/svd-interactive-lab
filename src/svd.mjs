// svd() dùng chung cho nén ảnh và học nền webcam. Hai ứng dụng dùng kết quả
// theo cách khác nhau trong low-rank.mjs: reconstruct() dựng Aₖ, project() chiếu lên Uₖ.

// SVD Jacobi một phía, dạng rút gọn A ≈ U diag(s) Vᵀ, p = min(rows, cols).
// Xoay trực tiếp các cột để tránh bình phương số điều kiện khi lập AᵀA.
// Đầu vào và kết quả lưu theo hàng: U có rows × p ô, s có p ô, Vt có p × cols ô.
export function svd(data, rows, cols) {
  if (!Number.isSafeInteger(rows) || !Number.isSafeInteger(cols) ||
      rows < 1 || cols < 1 || data.length !== rows * cols) {
    throw new RangeError('Kích thước ma trận không hợp lệ.');
  }

  // 1. Co giãn về [−1, 1] trước khi tính tích vô hướng để hạn chế tràn số.
  let scale = 0;
  for (const value of data) {
    if (!Number.isFinite(value)) throw new RangeError('Ma trận phải gồm các số thực hữu hạn.');
    scale = Math.max(scale, Math.abs(value));
  }

  // Xoay các cột của A hoặc Aᵀ, chọn chiều có ít cột hơn để giảm số cặp phải xét.
  const transposed = rows < cols;
  const height = Math.max(rows, cols);
  const p = Math.min(rows, cols);
  const columns = new Float64Array(height * p);
  const rightColumns = new Float64Array(p * p);

  // Bắt đầu với V = I. Cả B và V lưu theo cột để mỗi vectơ nằm liền nhau.
  for (let j = 0; j < p; j++) rightColumns[j * p + j] = 1;
  if (scale !== 0) {
    for (let j = 0; j < p; j++) {
      for (let i = 0; i < height; i++) {
        // B[i,j] lấy từ A[j,i] nếu chuyển vị, từ A[i,j] nếu giữ nguyên.
        columns[j * height + i] = (transposed ? data[j * cols + i] : data[i * cols + j]) / scale;
      }
    }
    // 2. Xoay cặp cột đến khi B·V gần trực giao, đồng thời tích lũy các phép xoay vào V.
    orthogonalize(columns, height, p, rightColumns);
  }

  // 3. Chuẩn cột cho σ của bài toán đã co giãn. Sắp chỉ số để giữ đúng cặp u, v.
  const norms = new Float64Array(p);
  for (let j = 0; j < p; j++) {
    let square = 0;
    for (let i = 0; i < height; i++) square += columns[j * height + i] ** 2;
    norms[j] = Math.sqrt(square);
  }
  const order = Array.from({ length: p }, (_, j) => j).sort((a, b) => norms[b] - norms[a]);

  const s = new Float64Array(p);
  const left = new Float64Array(height * p);
  const rightFactor = new Float64Array(p * p);
  const cutoff = Number.EPSILON * height * norms[order[0]];
  let rank = 0;

  for (let k = 0; k < p; k++) {
    const j = order[k];
    // Ghi vⱼ thẳng vào kết quả: cột k của U nếu phân rã Aᵀ, hàng k của Vᵀ nếu phân rã A.
    const offset = j * p;
    if (transposed) {
      for (let i = 0; i < p; i++) rightFactor[i * p + k] = rightColumns[offset + i];
    } else {
      rightFactor.set(rightColumns.subarray(offset, offset + p), k * p);
    }
    if (norms[j] <= cutoff) continue;

    // Khôi phục đơn vị của σ. Giá trị quá nhỏ có thể làm tròn về 0.
    s[k] = norms[j] * scale;
    if (!Number.isFinite(s[k])) throw new RangeError('Giá trị kỳ dị vượt miền số hữu hạn.');
    if (s[k] === 0) continue;
    rank++;

    // uₖ = (B·vⱼ) / ‖B·vⱼ‖. Cột k của U được ghi theo hàng với bước p.
    for (let i = 0; i < height; i++) left[i * p + k] = columns[j * height + i] / norms[j];
  }

  // 4. Điền các hướng trực chuẩn ứng với σ = 0, chúng đóng góp 0 vào A.
  if (rank < p) completeBasis(left, height, p, rank);
  if (transposed) {
    // Nếu Aᵀ = U′ΣV′ᵀ thì A = V′ΣU′ᵀ, nên đổi vai hai hệ vectơ.
    return { rows, cols, p, s, rank, U: rightFactor, Vt: transpose(left, height, p) };
  }
  return { rows, cols, p, s, rank, U: left, Vt: rightFactor };
}

// Mỗi lượt Jacobi xét tất cả cặp cột. Xoay một cặp có thể làm cặp trước lệch lại.
function orthogonalize(columns, height, width, rightColumns) {
  const tolerance = 8 * Number.EPSILON;
  const maxSweeps = Math.max(26, 6 * Math.ceil(Math.log2(width)));

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let changed = false;
    for (let j = 0; j < width - 1; j++) {
      for (let k = j + 1; k < width; k++) {
        const aOffset = j * height;
        const bOffset = k * height;
        let aa = 0;
        let bb = 0;
        let ab = 0;

        // Tính đồng thời aᵀa, bᵀb và aᵀb trong một lượt đọc hai cột.
        for (let i = 0; i < height; i++) {
          const a = columns[aOffset + i];
          const b = columns[bOffset + i];
          aa += a * a;
          bb += b * b;
          ab += a * b;
        }

        // Bỏ qua cặp gần vuông góc theo |cos θ|, kể cả khi có cột 0.
        if (Math.abs(ab) <= tolerance * Math.sqrt(aa) * Math.sqrt(bb)) continue;

        // Với t = tan φ, điều kiện a′ᵀb′ = 0 cho t² + 2·ratio·t − 1 = 0.
        // Dạng nghịch đảo cho nghiệm |t| ≤ 1 và tránh trừ hai số lớn gần bằng nhau.
        const ratio = (bb - aa) / (2 * ab);
        const t = (ratio < 0 ? -1 : 1) / (Math.abs(ratio) + Math.hypot(1, ratio));
        if (t === 0) continue;
        const cosine = 1 / Math.hypot(1, t);
        const sine = cosine * t;

        rotatePair(columns, aOffset, bOffset, height, cosine, sine);
        rotatePair(rightColumns, j * width, k * width, width, cosine, sine);
        changed = true;
      }
    }
    if (!changed) return;
  }
}

// Xoay tại chỗ. Cả hai cột mới phải dùng cặp tọa độ cũ a và b.
function rotatePair(values, aOffset, bOffset, count, cosine, sine) {
  for (let i = 0; i < count; i++) {
    const a = values[aOffset + i];
    const b = values[bOffset + i];
    values[aOffset + i] = cosine * a - sine * b;
    values[bOffset + i] = sine * a + cosine * b;
  }
}

// Điền các cột còn thiếu bằng Gram–Schmidt. Mỗi hàng dài stride,
// count cột đầu đã trực chuẩn và các cột mới được ghi trực tiếp vào matrix.
function completeBasis(matrix, rows, stride, count) {
  if (count === 0) {
    // Ma trận 0 có thể dùng các trục tọa độ làm cơ sở.
    for (let j = 0; j < stride; j++) matrix[j * stride + j] = 1;
    return;
  }

  const candidate = new Float64Array(rows);
  let coordinate = 0;
  for (let k = count; k < stride; k++) {
    let norm = 0;
    while (coordinate < rows && norm < 1e-8) {
      candidate.fill(0);
      candidate[coordinate++] = 1;

      // Thử một trục tọa độ, trừ hình chiếu lên từng cột đã có.
      // Lặp hai lượt để giảm sai số còn sót sau phép trừ.
      for (let pass = 0; pass < 2; pass++) {
        for (let j = 0; j < k; j++) {
          let dot = 0;
          for (let i = 0; i < rows; i++) dot += candidate[i] * matrix[i * stride + j];
          for (let i = 0; i < rows; i++) candidate[i] -= dot * matrix[i * stride + j];
        }
      }

      let square = 0;
      for (const value of candidate) square += value * value;
      norm = Math.sqrt(square);
    }

    if (norm < 1e-8) throw new Error('Không thể hoàn thiện cơ sở trực chuẩn.');
    for (let i = 0; i < rows; i++) matrix[i * stride + k] = candidate[i] / norm;
  }
}

// Chuyển vị ma trận lưu theo hàng. Ô [i,j] được ghi vào [j,i].
export function transpose(data, rows, cols) {
  const result = new Float64Array(data.length);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) result[j * rows + i] = data[i * cols + j];
  }
  return result;
}

// Mở rộng cơ sở rút gọn thành cơ sở vuông khi cần SVD đầy đủ.
export function expandBasis(thin, rows, columns) {
  const full = new Float64Array(rows * rows);
  for (let i = 0; i < rows; i++) full.set(thin.subarray(i * columns, (i + 1) * columns), i * rows);
  completeBasis(full, rows, rows, columns);
  return full;
}
