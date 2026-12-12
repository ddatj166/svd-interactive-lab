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
  // Mặc định giữ một thành phần, xét khung đầu, kênh đầu và góc trái trên của A.
  rank: 1, frame: 0, channel: 0, threshold: 1, matrix: 'A', row: 0, col: 0, rule: 'rank',
};

// Kiểm tra dựng ảnh xám và đếm số hệ số khi chuyển sang RGB.
test('full-rank grayscale reconstruction reproduces rectangular input; RGB channel count is correct', () => {
  // Sáu mức xám tạo thành ma trận 2 hàng, 3 cột.
  const input = frame(3, 2, [40, 15, 80, 0, 60, 13]);
  // Chuẩn bị phân rã trên một kênh sáng.
  const gray = prepareImages({ frames: [input], kind: 'compression', color: 'gray' });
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
    kind: 'compression', color: 'rgb' });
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

// Kiểm tra khả năng tái tạo nhiễu và cách xử lý khi thiếu ảnh sạch.
test('noise is reproducible and unloaded clean references suppress comparisons', () => {
  // Tạo 24 mức xám xác định, tránh các giá trị sát 0 và 255.
  const image = frame(6, 4, Array.from({length: 24}, (_, i) => 100 + (i * 19) % 55));
  // Chạy lại cùng ảnh với loại nhiễu, hạt giống và trạng thái tùy chọn.
  const run = (noise, seed, enabled = true) => {
    // Chuẩn bị mô hình khử nhiễu trên ảnh xám.
    const model = prepareImages({ frames: [image], kind: 'denoise', color: 'gray',
      // Cố định cường độ để chỉ thay đổi yếu tố cần kiểm tra.
      noise: { enabled, noise, seed, amount: 55 } });
    // Dùng cùng hạng dựng lại trong mọi lần chạy.
    return renderImages(model, settings);
  };
  // Thử nhiễu Gauss, đều và xung.
  for (const noise of ['gaussian', 'uniform', 'impulse']) {
    // Sinh mẫu đầu với hạt giống 8.
    const first = run(noise, 8);
    // Lặp lại đúng cấu hình đó.
    const twice = run(noise, 8);
    // Đổi riêng hạt giống sang 9.
    const other = run(noise, 9);
    // Cùng hạt giống phải sinh cùng ảnh nhiễu.
    assert.deepEqual(first.panes.original, twice.panes.original);
    // Đổi hạt giống phải tạo ảnh khác.
    assert.notDeepEqual(first.panes.original, other.panes.original);
    // Ảnh nhiễu có sai số dương so với ảnh sạch.
    assert.ok(first.metricBefore.mse > 0);
    // Điểm cuối của bảng đối chiếu phải khớp mức sai số đầu vào.
    assert.equal(first.comparison.at(-1).mse, first.metricBefore.mse);
  }
  // Tắt mô phỏng nhiễu nên không còn ảnh sạch để đối chiếu.
  const unreferenced = run('gaussian', 8, false);
  // Bỏ chỉ số chất lượng đầu ra khi thiếu mốc so sánh.
  assert.equal(unreferenced.metricAfter, null);
  // Tương tự cho ảnh đầu vào.
  assert.equal(unreferenced.metricBefore, null);
  // Bảng so sánh phải rỗng để tránh hiển thị số liệu vô nghĩa.
  assert.deepEqual(unreferenced.comparison, []);
});

// Minh họa giới hạn của tách nền bằng phần dư trên một ảnh.
test('rank-one rectangle defeats single-frame residual masking', () => {
  // Hai hàng giống hệt nhau tạo ma trận hạng 1.
  const rectangle = frame(3, 2, [50,0,50,50,0,50]);
  // Dùng ảnh đơn làm dữ liệu để ước lượng nền.
  const model = prepareImages({frames: [rectangle], kind: 'background', color: 'gray'});
  // Với k = 1, mô hình có thể dựng lại toàn bộ hình chữ nhật.
  const result = renderImages(model, settings);
  // Phần dư bằng 0 nên mặt nạ trống.
  assert.equal(result.maskPercent, 0);
  // Alpha của pixel đầu bằng 0, tức bị loại khỏi tiền cảnh.
  assert.equal(result.panes.result[3], 0);
  // Xác nhận hạng của ma trận đúng bằng 1.
  assert.equal(result.rank, 1);
});

// Kiểm tra cách ghép chuỗi khung hình thành ma trận theo thời gian.
test('sequence rows are pixel tracks and residual reveals an independently varying pixel', () => {
  // Ảnh 2 × 2 có nền đồng nhất.
  const base = frame(2, 2, [60,60,60,60]);
  // Chỉ pixel đầu tăng từ 60 lên 200.
  const changed = frame(2, 2, [200,60,60,60]);
  // Ghép bốn khung theo cột, khung thứ ba chứa thay đổi.
  const model = prepareImages({frames: [base, base, changed, base], kind: 'background', sequence: true, color: 'gray'});
  // Xét khung có chỉ số 2, dùng ngưỡng 30 để đánh dấu phần dư.
  const result = renderImages(model, {...settings, frame: 2, threshold: 30});
  // Bốn hàng đại diện bốn pixel, bốn cột đại diện bốn thời điểm.
  assert.deepEqual(result.shape, [4, 4]);
  // Hàng đầu, cột thứ ba phải chứa giá trị 200.
  assert.equal(result.matrix.values[0][2], 200);
  // Pixel đầu được giữ lại với alpha 255.
  assert.equal(result.panes.result[3], 255);
  // Mặt nạ chỉ phủ một phần ảnh.
  assert.ok(result.maskPercent < 1);
  // Dùng đủ bốn thành phần để dựng cả biến động theo thời gian.
  const all = renderImages(model, {...settings, frame: 2, rank: 4});
  // Khi dựng đủ thì phần dư mất đi, mặt nạ trở thành rỗng.
  assert.equal(all.maskPercent, 0);
});
