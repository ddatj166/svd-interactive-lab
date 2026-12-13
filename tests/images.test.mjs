// Kiểm tra số liệu và các mảng kết quả theo kiểu nghiêm ngặt.
import assert from 'node:assert/strict';
// Đăng ký các ca kiểm thử ảnh với Node.js.
import { test } from 'node:test';
// Chuẩn bị phân rã một lần rồi dựng ảnh theo các tham số.
import { prepareImages, renderImages } from '../src/compression/images-worker.mjs';

// Tạo ảnh thử nhỏ theo định dạng của Canvas.
const frame = (width, height, values) => {
  // Mỗi pixel dùng 4 byte R, G, B, A giới hạn trong khoảng 0–255.
  const data = new Uint8ClampedArray(width * height * 4);
  // Duyệt pixel theo thứ tự từ trái sang phải, từ trên xuống dưới.
  for (let i = 0; i < values.length; i++) {
    // Giữ bộ ba RGB hoặc lặp cùng mức xám cho cả ba kênh.
    const channels = Array.isArray(values[i]) ? values[i] : [values[i], values[i], values[i]];
    // Ghi màu từ byte 4i, đặt alpha bằng 255 để pixel hoàn toàn đục.
    data.set([...channels, 255], i * 4);
  }
  // Trả về dữ liệu cùng kích thước để Worker xác định hình dạng ảnh.
  return { width, height, data };
};
// Cấu hình gốc được sao chép và sửa riêng cho từng phép thử.
const settings = {
  // Mặc định giữ một thành phần, xét kênh đầu và góc trái trên của A.
  rank: 1, channel: 0, matrix: 'A', row: 0, col: 0, rule: 'rank',
};

// Kiểm tra dựng ảnh xám và đếm số hệ số khi chuyển sang RGB.
test('full-rank grayscale reconstruction reproduces rectangular input; RGB channel count is correct', () => {
  // Sáu mức xám tạo thành ma trận 2 hàng, 3 cột.
  const input = frame(3, 2, [40, 15, 80, 0, 60, 13]);
  // Chuẩn bị phân rã trên một kênh sáng.
  const gray = prepareImages({ frames: [input], color: 'gray' });
  // Giữ đủ min(2, 3) = 2 thành phần.
  const full = renderImages(gray, { ...settings, rank: 2 });
  // Đối chiếu từng byte ảnh dựng với ảnh gốc.
  assert.deepEqual(full.panes.fit, input.data);
  // Sai số bình phương trung bình phải bằng 0.
  assert.equal(full.metricAfter.mse, 0);
  // Khi MSE = 0, chỉ số PSNR đạt +∞.
  assert.equal(full.metricAfter.psnr, Infinity);
  // Hai bộ (uᵢ, σᵢ, vᵢ) cần 2 × (2 + 1 + 3) = 12 số.
  assert.equal(full.savedCount, 12);
  // Không bỏ thành phần nào nên sai số Frobenius bằng 0.
  assert.equal(full.frobeniusError, 0);
  // Tăng k từ 0 lên 1 không được làm tăng sai số.
  assert.ok(full.curve[0] >= full.curve[1]);
  // Khi k = 2 đường sai số phải về 0.
  assert.equal(full.curve[2], 0);

  // Mọi giá trị đỏ đều bằng 0, hai kênh còn lại có tín hiệu.
  const rgb = prepareImages({ frames: [frame(2, 2, [[0,20,50], [0,60,15], [0,0,30], [0,0,80]])],
    // Phân rã riêng từng kênh màu.
    color: 'rgb' });
  // Tự chọn k theo mục tiêu năng lượng 75% và đọc ma trận U.
  const view = renderImages(rgb, { ...settings, rule: 'energy', energy: 75, matrix: 'U' });
  // Ảnh 2 × 2 có ba kênh cần 12 giá trị ban đầu.
  assert.equal(view.originalCount, 12);
  // Năng lượng thực giữ lại phải đạt ít nhất 75%.
  assert.ok(view.energy >= 0.75);
  // Cả ba kênh sử dụng chung k.
  assert.deepEqual(view.ks, Array(3).fill(view.ks[0]));
  // Kênh đang xem là R toàn số 0 nên có hạng 0.
  assert.equal(view.rank, 0);
  // U có hai hàng theo chiều cao ảnh.
  assert.equal(view.matrix.rows, 2);
  // Ma trận vuông 2 × 2 cho U rút gọn có hai cột.
  assert.equal(view.matrix.cols, 2);
});

// Với A = diag(4, 3), giữ một thành phần phải bỏ đúng 3² đơn vị năng lượng.
test('sai số Frobenius, đường MSE và hạng theo năng lượng nhất quán', () => {
  const input = frame(2, 2, [4, 0, 0, 3]);
  const model = prepareImages({ frames: [input], color: 'gray' });
  const view = renderImages(model, { ...settings, rule: 'energy', energy: 60 });
  assert.deepEqual(view.ks, [1]);
  assert.ok(Math.abs(view.energy - 16 / 25) < 1e-12);
  assert.ok(Math.abs(view.frobeniusError - 3) < 1e-12);
  assert.ok(Math.abs(view.curve[1] - 9 / 4) < 1e-12);
  assert.equal(view.metricAfter.mse, 9 / 4);
  assert.deepEqual(renderImages(model, { ...settings, rule: 'energy', energy: 65 }).ks, [2]);
});

test('đổi hạng và kênh dùng lại phân rã RGB, hạng đầy đủ khôi phục ảnh', () => {
  const input = frame(2, 3, [[10, 20, 35], [7, 5, 0], [80, 90, 50], [9, 5, 3], [20, 6, 1], [1, 3, 5]]);
  const model = prepareImages({ frames: [input], color: 'rgb' });
  const cached = model.factors.map(f => f.s);
  for (const rank of [0, 1, 2, 1]) {
    for (let channel = 0; channel < 3; channel++) {
      const view = renderImages(model, { ...settings, channel, rank, componentStart: 0 });
      assert.equal(view.spectrum, cached[channel]);
      assert.equal(view.components.items.length, 2);
      assert.equal(view.savedCount, 3 * rank * (2 + 3 + 1));
      if (rank === 0) assert.equal(view.energy, 0);
      if (rank === 2) assert.deepEqual(view.panes.fit, input.data);
    }
  }
});

test('bảng ma trận ngang hiển thị đúng kích thước thin SVD và A = Aₖ + R', () => {
  const model = prepareImages({ frames: [frame(3, 2, [4, 3, 0, 0, 0, 2])], color: 'gray' });
  const read = matrix => renderImages(model, { ...settings, matrix }).matrix;
  for (const [matrix, columns] of [['U', 2], ['Sigma', 2], ['Vt', 3]]) {
    const {rows, cols} = read(matrix);
    assert.deepEqual([rows, cols], [2, columns]);
  }
  const A = read('A').values.flat();
  const Ak = read('Ak').values.flat();
  const residual = read('residual').values.flat();
  A.forEach((value, i) => assert.ok(Math.abs(value - Ak[i] - residual[i]) < 1e-12));
  assert.deepEqual(read('Ak').values, read('component').values);
});
