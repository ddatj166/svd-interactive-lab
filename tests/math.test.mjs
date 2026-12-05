import assert from 'node:assert/strict';
import test from 'node:test';
import { expandBasis, project, reconstruct, spectrumStats, svd, transpose } from '../math.mjs';

const book = Float64Array.from([2, -1, 1, 1, -1, 2]);
const near = (a, b, tolerance = 1e-11) =>
  assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

function compare(actual, expected) {
  assert.equal(actual.length, expected.length);
  Array.from(actual).forEach((value, i) => near(value, expected[i]));
}

function checkColumns(matrix, rows, cols) {
  for (let j = 0; j < cols; j++) {
    for (let k = 0; k < cols; k++) {
      let dot = 0;
      for (let i = 0; i < rows; i++) dot += matrix[i * cols + j] * matrix[i * cols + k];
      near(dot, Number(j === k));
    }
  }
}

test('ví dụ 3 × 2 của §4.5.2 và các công thức sai số', () => {
  const f = svd(book, 3, 2);
  assert.equal(f.rank, 2);
  compare(f.s, [3, Math.sqrt(3)]);
  near(spectrumStats(f, 1).energy, .75);
  near(spectrumStats(f, 1).frobenius, Math.sqrt(3));
  near(spectrumStats(f, 1).spectral, Math.sqrt(3));
  compare(reconstruct(f, 1), [1.5, -1.5, 0, 0, -1.5, 1.5]);
  compare(reconstruct(f, 2), book);
  compare(reconstruct(f, 0), [0, 0, 0, 0, 0, 0]);
});

test('cơ sở thin và full trực chuẩn với ma trận cao, rộng, hạng thấp, 0 và lặp', () => {
  const examples = [
    [book, 3, 2, 2],
    [transpose(book, 3, 2), 2, 3, 2],
    [[2, 4, 6, 1, 2, 3], 2, 3, 1],
    [[0, 0, 0, 0, 0, 0], 2, 3, 0],
    [[0, 0, 0, 0, 0, 0], 3, 2, 0],
    [[3, 0, 0, 0, -3, 0, 0, 0, 1], 3, 3, 3],
    [[-2.5], 1, 1, 1],
    [[3, -4, 2, 8], 4, 1, 1],
    [[3, -4, 2, 8], 1, 4, 1],
  ];

  for (const [input, rows, cols, rank] of examples) {
    const f = svd(input, rows, cols);
    const v = transpose(f.Vt, f.p, cols);
    assert.equal(f.rank, rank);
    compare(reconstruct(f, f.p), input);
    checkColumns(f.U, rows, f.p);
    checkColumns(v, cols, f.p);
    checkColumns(expandBasis(f.U, rows, f.p), rows, rows);
    checkColumns(expandBasis(v, cols, f.p), cols, cols);
    for (let i = 0; i < f.p; i++) {
      assert.ok(f.s[i] >= (f.s[i + 1] ?? 0));
      for (let row = 0; row < rows; row++) {
        let av = 0;
        for (let col = 0; col < cols; col++) av += input[row * cols + col] * f.Vt[i * cols + col];
        near(av, f.s[i] * f.U[row * f.p + i]);
      }
    }
  }
  assert.deepEqual(spectrumStats(svd([0], 1, 1), 0), {
    k: 0, energy: null, frobenius: 0, spectral: 0,
  });
});

test('sai số Frobenius khớp tổng bình phương đuôi phổ', () => {
  let seed = 127;
  const matrix = Float64Array.from({ length: 18 * 25 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / (2 ** 31) - 1;
  });
  const f = svd(matrix, 18, 25);
  let previous = Number.POSITIVE_INFINITY;
  for (let k = 0; k <= f.p; k++) {
    const lowRank = reconstruct(f, k);
    const error = Math.hypot(...matrix.map((value, i) => value - lowRank[i]));
    near(error, spectrumStats(f, k).frobenius);
    assert.ok(error <= previous);
    previous = error;
  }
});

test('phép chiếu bỏ thành phần trực giao và tái sử dụng được cơ sở nền', () => {
  const f = svd([2, 4, 1, 2, 0, 0], 3, 2);
  compare(project(f, [4, 2, 0], 1), [4, 2, 0]);
  const x = [5, 0, 6]; // = (4,2,0) + (1,-2,6)
  const b = project(f, x, 1);
  compare(b, [4, 2, 0]);
  compare(project(f, x.map((value, i) => value - b[i]), 1), [0, 0, 0]);
  compare(project(f, b, 1), b);
});

test('kiểm tra kích thước và số hữu hạn', () => {
  assert.throws(() => svd([1, 2], 3, 2), RangeError);
  assert.throws(() => svd([NaN], 1, 1), RangeError);
  assert.throws(() => project(svd(book, 3, 2), [1], 1), RangeError);
});
