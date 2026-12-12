// SVD rút gọn A ≈ U diag(s) Vᵀ, với p = min(rows, cols).
// Đầu vào và kết quả lưu theo hàng. Jacobi lưu B và V theo cột để đọc liên tiếp.
export function svd(data, rows, cols) {
  // 1–3. Chuẩn bị B = A/scale hoặc Aᵀ/scale và khởi tạo V = Iₚ.
  const { B, height, p, scale, transposed } = prepareMatrix(data, rows, cols);
  const V = new Float64Array(p * p);
  for (let j = 0; j < p; j++) V[j * p + j] = 1;

  // 4. Xoay B ← BJ và V ← VJ. Ma trận 0 đã có các cột trực giao.
  if (scale !== 0) oneSidedJacobi(B, V, height, p);

  // 5–9. Tính σⱼ = ‖B[:,j]‖₂, sắp giảm dần và xác định hạng số.
  const sigma = columnNorms(B, height, p);
  const order = sortSingularTriplets(sigma);
  const rank = numericalRank(sigma, order, height, scale);

  // 10–14. Lấy uⱼ = B[:,j]/σⱼ, điền các hướng ứng với 0, rồi trả σ về đơn vị của A.
  const U = normalizeColumns(B, height, p, sigma, order, rank);
  if (rank < p) completeBasis(U, height, p, rank);
  const s = restoreSingularValues(sigma, order, scale, rank);

  // 15. Trả các thừa số theo chiều và bố cục của ma trận ban đầu.
  return restoreOrientation(U, V, s, order, rank, rows, cols, transposed);
}

// Jacobi 1–17. Mỗi lượt xét toàn bộ cặp cột vì lần xoay sau có thể ảnh hưởng cặp trước.
function oneSidedJacobi(B, V, height, p) {
  const tolerance = 8 * Number.EPSILON;
  const maxSweeps = Math.max(26, 6 * Math.ceil(Math.log2(p)));

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let changed = false;
    for (let j = 0; j < p - 1; j++) {
      for (let k = j + 1; k < p; k++) {
        const aOffset = j * height;
        const bOffset = k * height;
        let alpha = 0;
        let beta = 0;
        let gamma = 0;

        // Jacobi 4–8. Tính aᵀa, bᵀb và aᵀb trong một lượt đọc hai cột.
        for (let i = 0; i < height; i++) {
          const a = B[aOffset + i];
          const b = B[bOffset + i];
          alpha += a * a;
          beta += b * b;
          gamma += a * b;
        }

        // Jacobi 9–11. Kiểm tra |aᵀb| ≤ tolerance · ‖a‖₂ · ‖b‖₂.
        if (Math.abs(gamma) <= tolerance * Math.sqrt(alpha) * Math.sqrt(beta)) continue;

        // Jacobi 12–15. Áp dụng cùng một phép xoay cho B và V nếu t khác 0.
        const t = jacobiTangent(alpha, beta, gamma);
        if (t === 0) continue;
        // Xoay 3–5. c = 1/√(1 + t²), s = ct.
        const c = 1 / Math.hypot(1, t);
        const s = c * t;
        rotateColumns(B, aOffset, bOffset, height, c, s);
        rotateColumns(V, j * p, k * p, p, c, s);
        changed = true;
      }
    }
    if (!changed) return;
  }
  // Khi hết lượt, giữ trạng thái B và V hiện tại như trước. Các cột B có thể còn lệch trực giao.
}

// Xoay 1–2. Giải t² + 2τt − 1 = 0 với |t| ≤ 1.
function jacobiTangent(alpha, beta, gamma) {
  const tau = (beta - alpha) / (2 * gamma);
  const sign = tau < 0 ? -1 : 1;
  return sign / (Math.abs(tau) + Math.hypot(1, tau));
}

function rotateColumns(M, aOffset, bOffset, rows, c, s) {
  // Cập nhật 1–6. a′ = ca − sb và b′ = sa + cb dùng cùng cặp tọa độ cũ.
  for (let i = 0; i < rows; i++) {
    const a = M[aOffset + i];
    const b = M[bOffset + i];
    M[aOffset + i] = c * a - s * b;
    M[bOffset + i] = s * a + c * b;
  }
}

function prepareMatrix(data, rows, cols) {
  if (!Number.isSafeInteger(rows) || !Number.isSafeInteger(cols) ||
      rows < 1 || cols < 1 || data.length !== rows * cols) {
    throw new RangeError('Kích thước ma trận không hợp lệ.');
  }

  // B chia cho max |aᵢⱼ| để nằm trong [−1, 1] và hạn chế tràn số.
  let scale = 0;
  for (const value of data) {
    if (!Number.isFinite(value)) throw new RangeError('Ma trận phải gồm các số thực hữu hạn.');
    scale = Math.max(scale, Math.abs(value));
  }

  // Dùng Aᵀ cho ma trận ngang để Jacobi xét ít cặp cột hơn.
  const transposed = rows < cols;
  const height = Math.max(rows, cols);
  const p = Math.min(rows, cols);
  const B = new Float64Array(height * p);
  if (scale !== 0) {
    for (let j = 0; j < p; j++) {
      for (let i = 0; i < height; i++) {
        const source = transposed ? j * cols + i : i * cols + j;
        B[j * height + i] = data[source] / scale;
      }
    }
  }
  return { B, height, p, scale, transposed };
}

function columnNorms(B, height, p) {
  const sigma = new Float64Array(p);
  for (let j = 0; j < p; j++) {
    let square = 0;
    for (let i = 0; i < height; i++) square += B[j * height + i] ** 2;
    sigma[j] = Math.sqrt(square);
  }
  return sigma;
}

// Dùng chung hoán vị cho σ, B và V để giữ đúng bộ ba mà không sao chép các ma trận.
function sortSingularTriplets(sigma) {
  return Array.from({ length: sigma.length }, (_, j) => j).sort((a, b) => sigma[b] - sigma[a]);
}

function numericalRank(sigma, order, height, scale) {
  const cutoff = Number.EPSILON * height * sigma[order[0]];
  let rank = 0;
  for (const j of order) {
    // Cả hai điều kiện đều đơn điệu theo σ đã sắp. Các thành phần còn lại có σ = 0 ở đầu ra.
    if (sigma[j] <= cutoff) break;
    const restored = sigma[j] * scale;
    if (!Number.isFinite(restored)) throw new RangeError('Giá trị kỳ dị vượt miền số hữu hạn.');
    if (restored === 0) break;
    rank++;
  }
  return rank;
}

function normalizeColumns(B, height, p, sigma, order, rank) {
  const U = new Float64Array(height * p);
  for (let k = 0; k < rank; k++) {
    const j = order[k];
    for (let i = 0; i < height; i++) U[i * p + k] = B[j * height + i] / sigma[j];
  }
  return U;
}

function restoreSingularValues(sigma, order, scale, rank) {
  const s = new Float64Array(sigma.length);
  for (let k = 0; k < rank; k++) s[k] = sigma[order[k]] * scale;
  return s;
}

function restoreOrientation(U, V, s, order, rank, rows, cols, transposed) {
  const p = s.length;
  const rightFactor = new Float64Array(p * p);
  for (let k = 0; k < p; k++) {
    const offset = order[k] * p;
    if (transposed) {
      for (let i = 0; i < p; i++) rightFactor[i * p + k] = V[offset + i];
    } else {
      rightFactor.set(V.subarray(offset, offset + p), k * p);
    }
  }

  // Aᵀ ≈ U′ΣV′ᵀ suy ra A ≈ V′ΣU′ᵀ. Đổi vai hai hệ vectơ khi đã làm việc với Aᵀ.
  if (transposed) {
    return { rows, cols, p, s, rank, U: rightFactor, Vt: transpose(U, cols, p) };
  }
  return { rows, cols, p, s, rank, U, Vt: rightFactor };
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
