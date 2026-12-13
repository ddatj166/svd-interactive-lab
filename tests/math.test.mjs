// Kiểm tra bằng nhau nghiêm ngặt.
import assert from 'node:assert/strict';
// Đăng ký ca kiểm thử với Node.js.
import test from 'node:test';
import { jacobiEigenvalue } from '../src/jacobi-eigenvalue.mjs';
import { expandBasis, svd, transpose } from '../src/svd.mjs';
// Kiểm tra các phép tính sau khi phân rã.
import { project, reconstruct, spectrumStats } from '../src/low-rank.mjs';

// Ma trận 3 × 2 trong sách được lưu từng hàng.
const book = Float64Array.from([2, -1, 1, 1, -1, 2]);
// Cho phép sai số nhỏ do tính toán dấu phẩy động.
const near = (a, b, tolerance = 1e-11) =>
  // Chặn hệ số tỉ lệ từ dưới bởi 1 để vẫn so sánh được gần 0.
  assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

// Đối chiếu hai mảng số thực.
function compare(actual, expected) {
  // Phải có cùng số phần tử.
  assert.equal(actual.length, expected.length);
  // So từng cặp phần tử cùng chỉ số với dung sai đã chọn.
  Array.from(actual).forEach((value, i) => near(value, expected[i]));
}

// Kiểm tra QᵀQ ≈ I bằng tích vô hướng từng cặp cột.
function checkColumns(matrix, rows, cols) {
  // Chọn cột j.
  for (let j = 0; j < cols; j++) {
    // Ghép j với mọi cột k, kể cả chính nó.
    for (let k = 0; k < cols; k++) {
      // Khởi tạo tổng cho cặp cột hiện tại.
      let dot = 0;
      // Hai phần tử cùng hàng i có chung độ lệch i × cols.
      for (let i = 0; i < rows; i++) dot += matrix[i * cols + j] * matrix[i * cols + k];
      // Cùng cột cho chuẩn bình phương bằng 1, khác cột cho tích bằng 0.
      near(dot, Number(j === k));
    }
  }
}

// Dùng kết quả giải tay làm mốc đối chiếu.
test('ví dụ 3 × 2 của §4.5.2 và các công thức sai số', () => {
  // Tính A = UΣVᵀ.
  const f = svd(book, 3, 2);
  // Hai cột độc lập nên hạng bằng 2.
  assert.equal(f.rank, 2);
  // Hai trị riêng của AᵀA là 9 và 3, lấy căn được σ₁ và σ₂.
  compare(f.s, [3, Math.sqrt(3)]);
  // Thành phần đầu giữ 9/(9 + 3) = 75% năng lượng.
  near(spectrumStats(f, 1).energy, .75);
  // Chuẩn Frobenius của phần bị bỏ là √(σ₂²).
  near(spectrumStats(f, 1).frobenius, Math.sqrt(3));
  // Chuẩn phổ là giá trị kỳ dị lớn nhất bị bỏ, ở đây là σ₂.
  near(spectrumStats(f, 1).spectral, Math.sqrt(3));
  // Đối chiếu từng phần tử của A₁ = σ₁u₁v₁ᵀ.
  compare(reconstruct(f, 1), [1.5, -1.5, 0, 0, -1.5, 1.5]);
  // Dùng cả hai thành phần phải khôi phục A.
  compare(reconstruct(f, 2), book);
  // Tổng rỗng khi k = 0 cho ma trận 0.
  compare(reconstruct(f, 0), [0, 0, 0, 0, 0, 0]);
});

// Thử cả hai dạng cơ sở với nhiều hình dạng và hạng của A.
test('cơ sở thin và full trực chuẩn với ma trận cao, rộng, hạng thấp, 0 và lặp', () => {
  // Mỗi bộ gồm dữ liệu, số hàng, số cột và hạng mong đợi.
  const examples = [
    // Ma trận cao có hai cột độc lập.
    [book, 3, 2, 2],
    // Chuyển vị thành ma trận rộng, hạng vẫn là 2.
    [transpose(book, 3, 2), 2, 3, 2],
    // Hàng đầu gấp đôi hàng sau nên chỉ có một hướng độc lập.
    [[2, 4, 6, 1, 2, 3], 2, 3, 1],
    // Ma trận 0 dạng rộng.
    [[0, 0, 0, 0, 0, 0], 2, 3, 0],
    // Ma trận 0 dạng cao.
    [[0, 0, 0, 0, 0, 0], 3, 2, 0],
    // Hai giá trị kỳ dị cùng bằng 3, cơ sở tương ứng có thể không duy nhất.
    [[3, 0, 0, 0, -3, 0, 0, 0, 1], 3, 3, 3],
    // Phần tử duy nhất âm vẫn cho σ không âm.
    [[-2.5], 1, 1, 1],
    // Vectơ cột khác 0 có hạng 1.
    [[3, -4, 2, 8], 4, 1, 1],
    // Vectơ hàng tương ứng cũng có hạng 1.
    [[3, -4, 2, 8], 1, 4, 1],
  ];

  // Lặp lại cùng bộ điều kiện cho từng ví dụ.
  for (const [input, rows, cols, rank] of examples) {
    // Lấy phân rã rút gọn với p = min(rows, cols).
    const f = svd(input, rows, cols);
    // Đổi Vᵀ về V để kiểm tra các cột.
    const v = transpose(f.Vt, f.p, cols);
    // Đối chiếu hạng tính được với hạng đã biết.
    assert.equal(f.rank, rank);
    // Đủ p thành phần phải dựng lại dữ liệu ban đầu.
    compare(reconstruct(f, f.p), input);
    // Các cột của U rút gọn phải trực chuẩn.
    checkColumns(f.U, rows, f.p);
    // Các cột của V rút gọn cũng phải trực chuẩn.
    checkColumns(v, cols, f.p);
    // Bổ sung các cột còn thiếu của U rồi kiểm tra cả cơ sở vuông.
    checkColumns(expandBasis(f.U, rows, f.p), rows, rows);
    // Làm tương tự cho không gian có số chiều bằng số cột của A.
    checkColumns(expandBasis(v, cols, f.p), cols, cols);
    // Kiểm tra từng bộ ba (σᵢ, uᵢ, vᵢ).
    for (let i = 0; i < f.p; i++) {
      // Các σ giảm dần hoặc bằng nhau và σ cuối ít nhất bằng 0.
      assert.ok(f.s[i] >= (f.s[i + 1] ?? 0));
      // Kiểm tra hệ thức Avᵢ = σᵢuᵢ theo từng hàng.
      for (let row = 0; row < rows; row++) {
        // Bắt đầu tính một tọa độ của Avᵢ.
        let av = 0;
        // Nhân hàng hiện tại của A với hàng i của Vᵀ, tức vᵢᵀ.
        for (let col = 0; col < cols; col++) av += input[row * cols + col] * f.Vt[i * cols + col];
        // Đối chiếu với tọa độ cùng hàng của σᵢuᵢ.
        near(av, f.s[i] * f.U[row * f.p + i]);
      }
    }
  }
  // Tổng năng lượng của ma trận 0 bằng 0 nên tỉ lệ giữ lại không xác định.
  assert.deepEqual(spectrumStats(svd([0], 1, 1), 0), {
    // Quy ước energy là null, cả hai chuẩn sai số đều bằng 0.
    k: 0, energy: null, frobenius: 0, spectral: 0,
  });
});

// So sai số đo trực tiếp với công thức từ các giá trị kỳ dị bị bỏ.
test('sai số Frobenius khớp tổng bình phương đuôi phổ', () => {
  // Cố định hạt giống để các lần chạy nhận cùng dữ liệu.
  let seed = 127;
  // Tạo 450 phần tử cho ma trận rộng.
  const matrix = Float64Array.from({ length: 18 * 25 }, () => {
    // Dùng công thức đồng dư tuyến tính, giữ 32 bit không dấu.
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    // Ánh xạ số nguyên vừa tạo vào khoảng [−1, 1).
    return seed / (2 ** 31) - 1;
  });
  // Phân rã một lần để dùng lại khi thay đổi k.
  const f = svd(matrix, 18, 25);
  // Mốc ban đầu đủ lớn cho lần so sánh đầu tiên.
  let previous = Number.POSITIVE_INFINITY;
  // Thử từ k = 0 đến khi giữ đủ p thành phần.
  for (let k = 0; k <= f.p; k++) {
    // Dựng Aₖ từ k thành phần lớn nhất.
    const lowRank = reconstruct(f, k);
    // Tính ‖A − Aₖ‖F bằng căn tổng bình phương từng sai khác.
    const error = Math.hypot(...matrix.map((value, i) => value - lowRank[i]));
    // So với √(Σ σᵢ²) trên các chỉ số bị bỏ.
    near(error, spectrumStats(f, k).frobenius);
    // Giữ thêm thành phần không được làm tăng sai số.
    assert.ok(error <= previous);
    // Lưu sai số của k để đối chiếu với k + 1.
    previous = error;
  }
});

// Kiểm tra tính trực giao của phần dư và tính lũy đẳng của phép chiếu.
test('phép chiếu bỏ thành phần trực giao và tái sử dụng được cơ sở nền', () => {
  // Hai cột cùng phương (2, 1, 0), tạo không gian nền một chiều.
  const f = svd([2, 4, 1, 2, 0, 0], 3, 2);
  // Vectơ nằm trên hướng nền nên phép chiếu giữ nguyên nó.
  compare(project(f, [4, 2, 0], 1), [4, 2, 0]);
  // Tách x thành thành phần nền và thành phần vuông góc với nền.
  const x = [5, 0, 6]; // = (4,2,0) + (1,-2,6)
  // Tính b = U₁U₁ᵀx.
  const b = project(f, x, 1);
  // Chỉ thành phần dọc theo hướng nền còn lại.
  compare(b, [4, 2, 0]);
  // Chiếu phần dư x − b trở lại nền phải cho vectơ 0.
  compare(project(f, x.map((value, i) => value - b[i]), 1), [0, 0, 0]);
  // Chiếu b lần nữa phải thu được chính b.
  compare(project(f, b, 1), b);
});

// Kiểm tra dữ liệu sai bị từ chối trước khi tính toán.
test('kiểm tra kích thước và số hữu hạn', () => {
  // Ma trận 3 × 2 cần sáu phần tử, ở đây chỉ có hai.
  assert.throws(() => svd([1, 2], 3, 2), RangeError);
  // NaN không phải số thực hữu hạn.
  assert.throws(() => svd([NaN], 1, 1), RangeError);
  // Chiếu lên cơ sở ba hàng cần vectơ dài 3.
  assert.throws(() => project(svd(book, 3, 2), [1], 1), RangeError);
});

// σ cuối còn dương trong bài toán đã co giãn nhưng mất khi đổi về đơn vị ban đầu.
test('hạng số loại giá trị kỳ dị bị làm tròn về 0 sau khôi phục scale', () => {
  const a = [1, 1, 0, 1, 1, 1, 0, 1, 1];
  assert.equal(svd(a, 3, 3).rank, 3);

  const f = svd(a.map(value => value * Number.MIN_VALUE), 3, 3);
  assert.equal(f.rank, 2);
  assert.deepEqual(f.s, Float64Array.of(2 * Number.MIN_VALUE, Number.MIN_VALUE, 0));
  checkColumns(f.U, 3, 3);
  checkColumns(transpose(f.Vt, 3, 3), 3, 3);
});

// Gram làm tròn bình phương chuẩn cột cực nhỏ về 0.
test('không chia cho 0 khi bình phương chuẩn cột bị hụt số', () => {
  const a = [-4, -3e-164, 2, -2e-164, 3, -3e-164];
  const f = svd(a, 3, 2);
  assert.equal(f.rank, 1);
  near(f.s[0], Math.sqrt(29));
  assert.equal(f.s[1], 0);
  compare(reconstruct(f, f.p), a);
  checkColumns(f.U, 3, 2);
  checkColumns(transpose(f.Vt, 2, 2), 2, 2);
});

test('báo lỗi khi giá trị kỳ dị khôi phục vượt miền hữu hạn', () => {
  assert.throws(() => svd([Number.MAX_VALUE, Number.MAX_VALUE], 2, 1), RangeError);
});

test('Jacobi bảo toàn đối xứng, tích lũy đúng vectơ riêng và báo khi hết lượt', () => {
  const original = Float64Array.of(5, 2, -1, 2, 3, 1, -1, 1, 4);
  assert.throws(() => jacobiEigenvalue(original.slice(), 3, 1), /chưa hội tụ/);
  const G = original.slice();
  const { values, W } = jacobiEigenvalue(G, 3);
  checkColumns(transpose(W, 3, 3), 3, 3);
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      assert.equal(G[i * 3 + j], G[j * 3 + i]);
      if (i !== j) near(G[i * 3 + j], 0);
      let gw = 0;
      for (let k = 0; k < 3; k++) gw += original[i * 3 + k] * W[j * 3 + k];
      near(gw, values[j] * W[j * 3 + i]);
    }
  }
});

test('chuẩn hóa trước khi bình phương, bảo toàn đầu vào và thang đo', () => {
  for (const scale of [1e-250, 1e250]) {
    const a = book.map(x => x * scale);
    const f = svd(a, 3, 2);
    assert.deepEqual(a, book.map(x => x * scale));
    assert.equal(f.rank, 2);
    compare(f.s.map(x => x / scale), [3, Math.sqrt(3)]);
    compare(reconstruct(f, 2).map(x => x / scale), book);
    checkColumns(f.U, 3, 2);
    checkColumns(transpose(f.Vt, 2, 2), 2, 2);
  }
});

test('đơn vị, phổ gần trùng và ngưỡng hạng trên trị riêng', () => {
  for (const x of [1, 1 - 1e-12, 1e-6, 1e-10]) {
    const f = svd([1, 0, 0, x], 2, 2);
    const keep = x * x > 2 * Number.EPSILON;
    assert.equal(f.rank, keep ? 2 : 1);
    compare(f.s, [1, keep ? x : 0]);
    checkColumns(f.U, 2, 2);
    checkColumns(transpose(f.Vt, 2, 2), 2, 2);
    near(Math.abs(reconstruct(f, 2)[3] - x), keep ? 0 : x);
  }
});
