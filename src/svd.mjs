import { jacobiEigenvalue } from './jacobi-eigenvalue.mjs';

// Thin SVD của A (m × n). Đầu vào, U (m × p) và Vt (p × n) lưu theo hàng.
// X (h × p) và W (p × p) nội bộ lưu theo cột, h = max(m,n), p = min(m,n).
export function svd(data, rows, cols) {
  const { X, height, p, scale, transposed } = prepareMatrix(data, rows, cols);
  const G = gramMatrix(X, height, p);
  const { values, W } = jacobiEigenvalue(G, p);
  const order = Array.from({ length: p }, (_, i) => i).sort((i, j) => values[j] - values[i]);

  // Sai số của Gram nằm trên thang σ². Chỉ bỏ phần phổ trong vùng bất định.
  const cutoff = Number.EPSILON * height * values[order[0]];
  if (values[order[p - 1]] < -cutoff) throw new RangeError('Trị riêng âm vượt sai số cho phép của Gram.');

  const s = new Float64Array(p);
  const Q = new Float64Array(height * p);
  const q = new Float64Array(height);
  let rank = 0;
  for (const j of order) {
    if (values[j] <= cutoff) break;
    const sigma = Math.sqrt(values[j]);
    const restored = sigma * scale;
    if (!Number.isFinite(restored)) throw new RangeError('Giá trị kỳ dị vượt miền số hữu hạn.');
    if (restored === 0) break;

    // q = X wⱼ / σⱼ trong đơn vị chuẩn hóa, nên không chia cho số dưới chuẩn.
    q.fill(0);
    for (let k = 0; k < p; k++) {
      const weight = W[j * p + k];
      for (let i = 0; i < height; i++) q[i] += X[k * height + i] * weight;
    }
    for (let i = 0; i < height; i++) q[i] /= sigma;
    if (!appendColumn(Q, p, rank, q)) throw new Error('Vectơ kỳ dị mất độc lập tuyến tính.');
    s[rank++] = restored;
  }
  if (rank < p) completeBasis(Q, height, p, rank);
  return restoreOrientation(Q, W, s, order, rank, rows, cols, transposed);
}

// G = XᵀX. Tính một tam giác, dùng tổng Kahan để giảm sai số khi cột dài.
function gramMatrix(X, height, p) {
  const G = new Float64Array(p * p);
  for (let j = 0; j < p; j++) {
    for (let k = j; k < p; k++) {
      let sum = 0, correction = 0;
      for (let i = 0; i < height; i++) {
        const term = X[j * height + i] * X[k * height + i] - correction;
        const next = sum + term;
        correction = (next - sum) - term;
        sum = next;
      }
      G[j * p + k] = G[k * p + j] = sum;
    }
  }
  return G;
}

// Gram–Schmidt cải tiến hai lượt hạn chế mất trực giao khi σ nhỏ.
// Q lưu theo hàng, có k cột đầu trực chuẩn. q là vùng nhớ tạm được phép sửa.
function appendColumn(Q, stride, k, q) {
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < k; j++) {
      let dot = 0;
      for (let i = 0; i < q.length; i++) dot += q[i] * Q[i * stride + j];
      for (let i = 0; i < q.length; i++) q[i] -= dot * Q[i * stride + j];
    }
  }
  let square = 0;
  for (let i = 0; i < q.length; i++) square += q[i] * q[i];
  const norm = Math.sqrt(square);
  if (norm <= Math.sqrt(Number.EPSILON)) return false;
  for (let i = 0; i < q.length; i++) Q[i * stride + k] = q[i] / norm;
  return true;
}

// Khi σ = 0, chọn thêm các trục độc lập mà không thay đổi tích UΣVᵀ.
function completeBasis(Q, rows, stride, count) {
  if (count === 0) {
    for (let j = 0; j < stride; j++) Q[j * stride + j] = 1;
    return;
  }
  const q = new Float64Array(rows);
  for (let i = 0; i < rows && count < stride; i++) {
    q.fill(0);
    q[i] = 1;
    if (appendColumn(Q, stride, count, q)) count++;
  }
  if (count < stride) throw new Error('Không thể hoàn thiện cơ sở trực chuẩn.');
}

function prepareMatrix(data, rows, cols) {
  if (!Number.isSafeInteger(rows) || !Number.isSafeInteger(cols) ||
      rows < 1 || cols < 1 || data?.length !== rows * cols) {
    throw new RangeError('Kích thước ma trận không hợp lệ.');
  }

  // X chia cho max |aᵢⱼ| để nằm trong [−1, 1] và hạn chế tràn số.
  let scale = 0;
  for (const value of data) {
    if (!Number.isFinite(value)) throw new RangeError('Ma trận phải gồm các số thực hữu hạn.');
    scale = Math.max(scale, Math.abs(value));
  }

  // Dùng Aᵀ cho ma trận ngang để Jacobi xét ít cặp cột hơn.
  const transposed = rows < cols;
  const height = Math.max(rows, cols);
  const p = Math.min(rows, cols);
  const X = new Float64Array(height * p);
  if (scale !== 0) {
    for (let j = 0; j < p; j++) {
      for (let i = 0; i < height; i++) {
        const source = transposed ? j * cols + i : i * cols + j;
        X[j * height + i] = data[source] / scale;
      }
    }
  }
  return { X, height, p, scale, transposed };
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
