// One-sided Jacobi SVD. Work in columns of A (or Aᵀ for wide matrices)
// so the computation never needs to square its condition number via AᵀA.
export function svd(data, rows, cols) {
  if (!Number.isSafeInteger(rows) || !Number.isSafeInteger(cols) ||
      rows < 1 || cols < 1 || data.length !== rows * cols) {
    throw new RangeError('Kích thước ma trận không hợp lệ.');
  }

  let scale = 0;
  for (const value of data) {
    if (!Number.isFinite(value)) throw new RangeError('Ma trận phải gồm các số thực hữu hạn.');
    scale = Math.max(scale, Math.abs(value));
  }

  const transposed = rows < cols;
  const height = Math.max(rows, cols);
  const p = Math.min(rows, cols);
  const columns = new Float64Array(height * p);
  const right = new Float64Array(p * p);
  for (let j = 0; j < p; j++) right[j * p + j] = 1;

  if (scale !== 0) {
    for (let j = 0; j < p; j++) {
      for (let i = 0; i < height; i++) {
        columns[j * height + i] = (transposed ? data[j * cols + i] : data[i * cols + j]) / scale;
      }
    }
    orthogonalize(columns, height, p, right);
  }

  const norms = new Float64Array(p);
  for (let j = 0; j < p; j++) {
    let square = 0;
    for (let i = 0; i < height; i++) square += columns[j * height + i] ** 2;
    norms[j] = Math.sqrt(square);
  }

  const order = Array.from({ length: p }, (_, j) => j).sort((a, b) => norms[b] - norms[a]);
  const s = new Float64Array(p);
  const leftSorted = new Float64Array(height * p);
  const rightSorted = new Float64Array(p * p);
  const cutoff = Number.EPSILON * height * norms[order[0]];
  let rank = 0;
  for (let k = 0; k < p; k++) {
    const j = order[k];
    for (let i = 0; i < p; i++) rightSorted[i * p + k] = right[j * p + i];
    if (norms[j] <= cutoff) continue;
    s[k] = norms[j] * scale;
    if (!Number.isFinite(s[k])) throw new RangeError('Giá trị kỳ dị vượt miền số hữu hạn.');
    if (s[k] === 0) continue;
    rank++;
    for (let i = 0; i < height; i++) leftSorted[i * p + k] = columns[j * height + i] / norms[j];
  }
  if (rank < p) completeBasis(leftSorted, height, p, rank);

  if (transposed) {
    return { rows, cols, p, s, rank, U: rightSorted, Vt: transpose(leftSorted, height, p) };
  }
  return { rows, cols, p, s, rank, U: leftSorted, Vt: transpose(rightSorted, p, p) };
}

function orthogonalize(columns, height, width, right) {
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
        for (let i = 0; i < height; i++) {
          const a = columns[aOffset + i];
          const b = columns[bOffset + i];
          aa += a * a;
          bb += b * b;
          ab += a * b;
        }
        if (Math.abs(ab) <= tolerance * Math.sqrt(aa) * Math.sqrt(bb)) continue;
        const ratio = (bb - aa) / (2 * ab);
        const t = (ratio < 0 ? -1 : 1) / (Math.abs(ratio) + Math.hypot(1, ratio));
        if (t === 0) continue;
        const c = 1 / Math.hypot(1, t);
        rotatePair(columns, aOffset, bOffset, height, c, c * t);
        rotatePair(right, j * width, k * width, width, c, c * t);
        changed = true;
      }
    }
    if (!changed) return;
  }
}

function rotatePair(values, aOffset, bOffset, count, c, s) {
  for (let i = 0; i < count; i++) {
    const a = values[aOffset + i];
    const b = values[bOffset + i];
    values[aOffset + i] = c * a - s * b;
    values[bOffset + i] = s * a + c * b;
  }
}

// Complete an orthonormal basis from coordinate vectors, including the zero
// matrix. Reorthogonalization protects the basis near dependent candidates.
function completeBasis(matrix, rows, stride, count) {
  if (count === 0) {
    for (let j = 0; j < stride; j++) matrix[j * stride + j] = 1;
    return matrix;
  }
  const candidate = new Float64Array(rows);
  let coordinate = 0;
  for (let k = count; k < stride; k++) {
    let norm = 0;
    while (coordinate < rows && norm < 1e-8) {
      candidate.fill(0);
      candidate[coordinate++] = 1;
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
  return matrix;
}

export function transpose(data, rows, cols) {
  const result = new Float64Array(data.length);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) result[j * rows + i] = data[i * cols + j];
  }
  return result;
}

export function expandBasis(thin, rows, columns) {
  const full = new Float64Array(rows * rows);
  for (let i = 0; i < rows; i++) full.set(thin.subarray(i * columns, (i + 1) * columns), i * rows);
  return completeBasis(full, rows, rows, columns);
}

function rankLimit(factors, count) {
  const numericCount = Number(count);
  return Math.max(0, Math.min(factors.p, Number.isFinite(numericCount) ? Math.trunc(numericCount) : 0));
}

export function reconstruct(factors, count) {
  const { rows, cols, p, U, s, Vt } = factors;
  const k = Math.min(rankLimit(factors, count), factors.rank);
  const result = new Float64Array(rows * cols);
  for (let i = 0; i < rows; i++) {
    const offset = i * cols;
    for (let q = 0; q < k; q++) {
      const coefficient = U[i * p + q] * s[q];
      for (let j = 0; j < cols; j++) result[offset + j] += coefficient * Vt[q * cols + j];
    }
  }
  return result;
}

export function project(factors, x, count) {
  const { rows, p, U } = factors;
  if (x.length !== rows) throw new RangeError('Khung hình không cùng kích thước với cơ sở nền.');
  const k = Math.min(rankLimit(factors, count), factors.rank);
  const result = new Float64Array(rows);
  for (let q = 0; q < k; q++) {
    let coefficient = 0;
    for (let i = 0; i < rows; i++) coefficient += U[i * p + q] * x[i];
    for (let i = 0; i < rows; i++) result[i] += U[i * p + q] * coefficient;
  }
  return result;
}

export function spectrumStats(factors, count) {
  const { s } = factors;
  const k = rankLimit(factors, count);
  if (s[0] === 0) return { k, energy: null, frobenius: 0, spectral: 0 };
  let kept = 0;
  let lost = 0;
  for (let i = 0; i < s.length; i++) {
    const square = (s[i] / s[0]) ** 2;
    if (i < k) kept += square;
    else lost += square;
  }
  return {
    k,
    energy: kept / (kept + lost),
    frobenius: Math.sqrt(lost) * s[0],
    spectral: s[k] ?? 0,
  };
}
