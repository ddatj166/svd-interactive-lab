// Đối chiếu các số, vectơ và thông báo lỗi bằng so sánh nghiêm ngặt.
import assert from 'node:assert/strict';
// Chờ một lần Worker gửi phản hồi.
import { once } from 'node:events';
// Đăng ký các phép thử với Node.js.
import { test } from 'node:test';
// Dùng luồng riêng để thử cách chuyển dữ liệu giữa các luồng.
import { Worker } from 'node:worker_threads';
// Gọi trực tiếp hai bước học nền và phân tách.
import { learnBackground, separateBackground } from '../src/webcam/webcam-worker.mjs';

// Nền ảnh xám gồm bốn pixel.
const base = Float64Array.of(40, 60, 100, 120);
// Các cột cùng phương vì chỉ nhân độ sáng với 1, 2 và 1,3.
const frames = [base, base.map((value) => value * 2), base.map((value) => value * 1.3)];
// Thay đổi hai pixel cuối sao cho phần tăng giảm vuông góc với nền.
const changed = () => Float64Array.of(40, 60, 136, 90);

// Hai pixel RGB được lưu theo thứ tự R₁, R₂, G₁, G₂, B₁, B₂.
const rgbBase = Float64Array.of(100, 50, 100, 90, 100, 150);
// Chỉ đổi màu pixel thứ nhất, giữ gần nguyên độ sáng của nó.
const rgbChanged = () => Float64Array.of(164.3, 50, 85.96, 90, 49.74, 150);
// Tính trước căn trung bình bình phương ba độ lệch kênh của pixel đó.
const expectedColorResidual = Math.sqrt((64.3 ** 2 + 14.04 ** 2 + 50.26 ** 2) / 3);

// Dùng chung đáp án khi gọi trực tiếp và khi nhờ Worker tính.
function checkSeparation(result) {
  // Phép chiếu phải khôi phục bốn mức xám của nền.
  assert.deepEqual([...result.estimate], [...base]);
  // Hai pixel cuối được đánh dấu trắng trong mặt nạ.
  assert.deepEqual([...result.mask], [0, 0, 255, 255]);
  // Lấy khung mới trừ nền, giữ cả dấu âm khi pixel tối đi.
  const expected = [0, 0, 36, -30];
  // Đối chiếu từng độ lệch với dung sai cho phép tính số thực.
  result.residual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-10));
  // Số pixel vượt ngưỡng phải khớp số phần tử 255.
  assert.equal(result.foregroundPixels, 2);
}

// Thử mô hình nền một chiều với phần dư đã biết.
test('fixed background has rank one and a known residual yields an exact mask', () => {
  // Phân rã ba khung học nền thành một cơ sở.
  const model = learnBackground(frames, base.length);
  // Các cột tỉ lệ với nhau nên chỉ có một hướng độc lập.
  assert.equal(model.rank, 1);
  // Chiếu chính nền lên hướng đó và đặt ngưỡng 20.
  const blank = separateBackground(model, base, 1, 20);
  // Khung trống phải không có tiền cảnh.
  assert.equal(blank.foregroundPixels, 0);
  // Cả 36 và 30 đều vượt 20 nên phát hiện hai pixel.
  checkSeparation(separateBackground(model, changed(), 1, 20));
  // Tăng ngưỡng lên 120, lớn hơn mọi độ lệch.
  const highThreshold = separateBackground(model, changed(), 1, 120);
  // Không còn pixel vượt ngưỡng.
  assert.equal(highThreshold.foregroundPixels, 0);
  // Hàm học nền yêu cầu ít nhất hai khung.
  assert.throws(() => learnBackground([base], base.length), /hai khung nền/);
  // Số chiều của khung kiểm tra phải khớp mô hình.
  assert.throws(() => separateBackground(model, Float64Array.of(1), 1, 20), /độ phân giải/);
});

// So sánh nền trung bình cố định với phép chiếu khi độ sáng đổi đồng đều.
test('direct SVD models learned brightness variation while the fixed mean remains unchanged', () => {
  // Khung thứ hai sáng gấp đôi khung đầu.
  const model = learnBackground([Float64Array.of(40, 60), Float64Array.of(80, 120)], 2);
  // Trung bình theo từng pixel là (60, 90).
  assert.deepEqual([...model.reference], [60, 90]);
  // Hai hàng ứng với hai pixel.
  assert.equal(model.rows, 2);
  // Hai cột ứng với hai lần thu.
  assert.equal(model.cols, 2);
  // Độ sáng đổi theo cùng một hệ số nên hạng là 1.
  assert.equal(model.rank, 1);
  // Kiểm tra với khung sáng hơn.
  const frame = Float64Array.of(80, 120);
  // Yêu cầu thêm k = 0, 1, 99 để thử giới hạn hạng và xem trước k = 0.
  const result = separateBackground(model, frame, 1, 15, false, undefined, { ranks: [0, 1, 99], previewRank: 0 });
  // Tắt ổn định sáng nên phân tích trực tiếp dữ liệu gốc.
  assert.deepEqual([...result.analysisFrame], [80, 120]);
  // Trừ trung bình cho phần dư (20, 30).
  assert.deepEqual([...result.meanResidual], [20, 30]);
  // Cả hai độ lệch đều vượt ngưỡng 15.
  assert.deepEqual([...result.meanMask], [255, 255]);
  // MAE = (20 + 30)/2 và RMSE = √((20² + 30²)/2).
  assert.deepEqual(result.metrics.mean, { mae: 25, rmse: Math.sqrt(650), foregroundPixels: 2 });
  // Chiếu SVD giải thích được thay đổi sáng của cả hai pixel.
  assert.deepEqual([...result.mask], [0, 0]);
  // Sai số SVD chỉ còn ở mức làm tròn.
  assert.ok(result.metrics.svd.rmse < 1e-10);
  // Hệ số chiếu có độ lớn bằng chuẩn khung, dấu phụ thuộc hướng vectơ cơ sở.
  assert.ok(Math.abs(Math.abs(result.coefficients[0]) - Math.hypot(80, 120)) < 1e-10);
  // Giới hạn 99 về hạng 1 rồi loại trùng, còn hai trường hợp.
  assert.deepEqual(result.rankViews.map(({ rank }) => rank), [0, 1]);
  // Với k = 0, tổng dựng nền rỗng cho vectơ 0.
  assert.deepEqual([...result.rankViews[0].estimate], [0, 0]);
  // Cả hai giá trị đầu vào đều vượt ngưỡng khi nền bằng 0.
  assert.deepEqual([...result.rankViews[0].mask], [255, 255]);
  // Ảnh xem trước k = 0 phải khớp kết quả cùng hạng.
  assert.deepEqual(result.previewEstimate, result.rankViews[0].estimate);
});

// Kiểm tra tọa độ chiếu và tính trực giao khi dùng một phần cơ sở.
test('prefix rank projections retain orthogonality and rebuild stored coordinates', () => {
  // Hai khung tạo ra mặt phẳng gồm hai trục đầu của ℝ³.
  const model = learnBackground([Float64Array.of(2, 0, 0), Float64Array.of(0, 3, 0)], 3);
  // Tọa độ thứ ba nằm ngoài không gian nền.
  const frame = Float64Array.of(4, 5, 8);
  // Dùng cả hai hướng để tách, đồng thời yêu cầu kết quả hạng 1.
  const result = separateBackground(model, frame, 2, 6, false, undefined, { ranks: [1, 2], previewRank: 1 });
  // Đọc từng cột U từ mảng phẳng theo chỉ số hàng × p + cột.
  const vectors = Array.from({ length: 2 }, (_, column) => Array.from({ length: 3 }, (_, row) => model.U[row * model.p + column]));
  // Tích vô hướng bằng tổng các tích theo tọa độ.
  const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
  // Hai vectơ cơ sở phải vuông góc.
  assert.ok(Math.abs(dot(vectors[0], vectors[1])) < 1e-10);
  // Mỗi vectơ phải có chuẩn bình phương bằng 1.
  assert.deepEqual(vectors.map((u) => dot(u, u)), [1, 1]);
  // Hệ số chiếu thứ i bằng uᵢᵀx.
  assert.deepEqual([...result.coefficients], vectors.map((u) => dot(u, frame)));
  // Chiếu lên mặt phẳng nền giữ hai tọa độ đầu.
  assert.deepEqual([...result.estimateRaw], [4, 5, 0]);
  // Phần dư chỉ còn tọa độ thứ ba.
  assert.deepEqual([...result.residual], [0, 0, 8]);
  // Phần dư phải vuông góc với cả hai hướng nền.
  assert.deepEqual(vectors.map((u) => dot(u, result.residual)), [0, 0]);
  // Chỉ tọa độ 8 vượt ngưỡng 6.
  assert.deepEqual([...result.mask], [0, 0, 255]);
  // Hướng có σ lớn nhất nằm dọc trục thứ hai vì 3 > 2.
  assert.deepEqual([...result.previewEstimate], [0, 5, 0]);
  // Ảnh xem trước phải khớp phép chiếu hạng 1.
  assert.deepEqual(result.previewEstimate, result.rankViews[0].estimate);
});

// Kiểm tra việc phát hiện thay đổi màu khi độ sáng gần như giữ nguyên.
test('RGB detects a chromatic change that preserves luminance', () => {
  // Hai khung nền RGB giống nhau.
  const rgbFrames = [rgbBase, rgbBase];
  // Học từ hai pixel, mỗi pixel có ba kênh.
  const model = learnBackground(rgbFrames, 2, 3);
  // Tạo hai giá trị độ sáng tương ứng hai pixel.
  const gray = (frame) => Float64Array.from({ length: 2 }, (_, pixel) =>
    // Đọc R, G, B cách nhau hai vị trí rồi cộng theo trọng số.
    0.2126 * frame[pixel] + 0.7152 * frame[pixel + 2] + 0.0722 * frame[pixel + 4]);
  // Học lại cùng cảnh sau khi đổi sang ảnh xám.
  const grayModel = learnBackground(rgbFrames.map(gray), 2);
  // Thử ảnh RGB ban đầu để kiểm soát báo động giả.
  const unchanged = separateBackground(model, rgbBase, 1, 20);
  // Mỗi cột chứa 2 × 3 = 6 số.
  assert.equal(model.rows, 6);
  // Hai cột giống nhau nên hạng bằng 1.
  assert.equal(model.rank, 1);
  // Mặt nạ của cảnh trống phải đen toàn bộ.
  assert.deepEqual([...unchanged.mask], [0, 0]);
  // Độ sáng thay đổi quá ít để vượt ngưỡng ảnh xám.
  assert.equal(separateBackground(grayModel, gray(rgbChanged()), 1, 20).foregroundPixels, 0);
  // Dùng chính ngưỡng đó với phần dư RGB.
  const result = separateBackground(model, rgbChanged(), 1, 20);
  // Nền màu dựng lại phải khớp nền ban đầu.
  assert.deepEqual([...result.estimate], [...rgbBase]);
  // Chỉ pixel đầu đổi màu.
  assert.deepEqual([...result.mask], [255, 0]);
  // Đếm đúng một pixel tiền cảnh.
  assert.equal(result.foregroundPixels, 1);
  // So độ lệch màu với giá trị RMS đã tính tay.
  assert.ok(Math.abs(result.residual[0] - expectedColorResidual) < 1e-5);
  // Pixel thứ hai có phần dư gần 0.
  assert.ok(result.residual[1] < 1e-5);
  // Ngưỡng 60 cao hơn độ lệch màu nên mặt nạ rỗng.
  assert.deepEqual([...separateBackground(model, rgbChanged(), 1, 60).mask], [0, 0]);
  // Khai báo thiếu ba kênh khiến độ dài mỗi khung không hợp lệ.
  assert.throws(() => learnBackground(rgbFrames, 2), /cùng kích thước/);
});

// Giả lập người đi vào rồi ra khỏi cảnh khi camera tự đổi sáng.
test('stabilization keeps the same captured background as a person enters and exits', () => {
  // Chiều rộng ảnh thử trùng cấu hình mặc định.
  const width = 160;
  // Chiều cao tương ứng tỉ lệ 4:3.
  const height = 120;
  // Tạo nền có độ sáng thay đổi theo vị trí để ước lượng được hệ số phơi sáng.
  const reference = Float64Array.from({ length: width * height }, (_, i) => 35 + (17 * i) % 118);
  // Học hai khung giống nhau làm nền chuẩn duy nhất.
  const model = learnBackground([reference, reference], reference.length);
  // Chọn các cột từ 45 đến 114 cho vùng người.
  const foreground = (i) => i % width >= 45 && i % width < 115 &&
    // Chọn các hàng từ 25 đến 94 để tạo hình vuông 70 × 70.
    Math.floor(i / width) >= 25 && Math.floor(i / width) < 95;
  // Thay vùng người bằng mức sáng 240 rồi làm tối toàn khung.
  const entered = reference.map((value, i) => 0.8 * (foreground(i) ? 240 : value) - 18);
  // Khi người rời cảnh, camera làm sáng toàn khung.
  const left = reference.map((value) => 1.12 * value + 40);
  // Đo thông số ánh sáng ban đầu khi cảnh trống.
  const before = separateBackground(model, reference, 1, 18, true);
  // Dùng thông số trước làm mốc khi vật thể xuất hiện.
  const during = separateBackground(model, entered, 1, 18, true, before.lighting);
  // Tiếp tục mang trạng thái ánh sáng sang lần đo cuối.
  const after = separateBackground(model, left, 1, 18, true, during.lighting);
  // Tắt bù sáng để xác nhận cảnh có thể gây hơn 1.000 báo động giả.
  assert.ok(separateBackground(model, left, 1, 18).foregroundPixels > 1000);
  // Khi bù sáng, phải đếm đủ 4.900 pixel của người.
  assert.equal(during.foregroundPixels, 70 * 70);
  // Sau khi người rời đi, mặt nạ phải trống.
  assert.equal(after.foregroundPixels, 0);
  // Nền trung bình cũng phải khớp ảnh đã hiệu chỉnh.
  assert.ok(after.metrics.mean.rmse < 1e-8);
  // Đếm lại diện tích người bằng cách trừ trung bình.
  assert.equal(during.metrics.mean.foregroundPixels, 70 * 70);
  // Sau khi bù sáng, từng pixel phải khớp nền chuẩn.
  assert.ok(after.analysisFrame.every((value, index) => Math.abs(value - reference[index]) < 1e-8));
  // Kiểm tra cả ba thời điểm với khung tương ứng.
  for (const [result, input] of [[before, reference], [during, entered], [after, left]]) {
    // Độ tin cậy của ước lượng sáng phải đạt yêu cầu.
    assert.equal(result.lighting.confident, true);
    // Nền ước lượng giữ nguyên dù ánh sáng và vật thể thay đổi.
    assert.deepEqual(result.estimate, Uint8ClampedArray.from(reference));
    // Bỏ qua vùng người che nền ở khung giữa, kiểm tra các điểm còn lại.
    assert.ok(input.every((value, i) => result === during && foreground(i) ||
      // Đảo biến đổi y = gain × x + offset để so x với nền đã học.
      Math.abs((value - result.lighting.offset) / result.lighting.gain - reference[i]) < 1e-8));
  }

  // Tạo ảnh xen kẽ đen và trắng làm mất thông tin độ sáng gốc.
  const obscured = reference.map((_, i) => i % 2 ? 255 : 0);
  // Truyền vào lần ước lượng hợp lệ trước đó.
  const held = separateBackground(model, obscured, 1, 18, true, during.lighting);
  // Giữ thông số cũ và hạ cờ tin cậy khi ảnh hiện tại không đủ thông tin.
  assert.deepEqual(held.lighting, { ...during.lighting, confident: false });
});

// Thử bù sáng RGB khi vật thể đổi màu nhưng giữ độ sáng.
test('RGB stabilization removes an exposure change while retaining equal-luminance foreground', () => {
  // Số pixel của mỗi kênh màu.
  const pixelCount = 1200;
  // Cấp ba đoạn liên tiếp cho R, G và B.
  const reference = Float64Array.from({ length: 3 * pixelCount }, (_, index) =>
    // Thay đổi độ sáng theo pixel và thêm độ lệch riêng cho mỗi kênh.
    45 + (17 * (index % pixelCount)) % 108 + 10 * Math.floor(index / pixelCount));
  // Học nền RGB từ hai khung giống nhau.
  const model = learnBackground([reference, reference], pixelCount, 3);
  // Sao chép trước khi chỉnh màu để tránh sửa nền chuẩn.
  const foreground = reference.slice();
  // Chọn 240 pixel làm vật thể.
  const foregroundCount = 240;
  // Duyệt các pixel thuộc vật thể.
  for (let pixel = 0; pixel < foregroundCount; pixel++) {
    // Tăng kênh đỏ thêm 60.
    foreground[pixel] += 60;
    // Bù ở kênh lục để 0,2126ΔR + 0,7152ΔG = 0.
    foreground[pixel + pixelCount] -= 60 * 0.2126 / 0.7152;
  }

  // Áp dụng biến đổi làm tối lên cảnh có vật thể.
  const dimmed = foreground.map((value) => 0.86 * value - 30);
  // Tăng sáng cảnh trống sau khi vật thể rời đi.
  const brightened = reference.map((value) => 1.08 * value + 60);
  // Tách với k = 1, ngưỡng 20 và bật ổn định sáng.
  const during = separateBackground(model, dimmed, 1, 20, true);
  // Dùng lại trạng thái sáng của khung trước khi kiểm tra khung sau.
  const after = separateBackground(model, brightened, 1, 20, true, during.lighting);

  // Phải ước lượng được ánh sáng khi có vật thể.
  assert.equal(during.lighting.confident, true);
  // Phải cập nhật được ánh sáng sau khi vật thể rời đi.
  assert.equal(after.lighting.confident, true);
  // Khôi phục đúng hệ số nhân 0,86.
  assert.ok(Math.abs(during.lighting.gain - 0.86) < 1e-10);
  // Khôi phục đúng độ lệch cộng −30.
  assert.ok(Math.abs(during.lighting.offset + 30) < 1e-10);
  // Kiểm tra số pixel của vật thể sau hiệu chỉnh.
  assert.equal(during.foregroundPixels, foregroundCount);
  // Kiểm tra cả vị trí để tránh trường hợp đếm đúng nhưng đánh dấu sai.
  assert.ok(during.mask.every((value, index) => value === (index < foregroundCount ? 255 : 0)));
  // Nền màu dựng lại phải giữ đúng màu tham chiếu.
  assert.deepEqual(during.estimate, Uint8ClampedArray.from(reference));
  // Sau khi bù sáng, cảnh trống không còn báo nhầm.
  assert.equal(after.foregroundPixels, 0);
  // Tắt bù sáng để đối chiếu với số điểm sai do đổi phơi sáng.
  assert.ok(separateBackground(model, brightened, 1, 20).foregroundPixels > foregroundCount);
});

// Chạy Worker ở luồng riêng, kiểm tra gửi dữ liệu và nhận kết quả.
test('webcam Worker learns and returns frame results across transferable buffers', async () => {
  // Xác định đường dẫn mô-đun tương đối với tệp kiểm thử.
  const moduleUrl = new URL('../src/webcam/webcam-worker.mjs', import.meta.url).href;
  // Khởi tạo luồng Node mô phỏng môi trường Web Worker.
  const worker = new Worker(`
    // Lấy cổng liên lạc với luồng chính và đường dẫn mô-đun.
    import { parentPort, workerData } from 'node:worker_threads';
    // Tạo đối tượng self mà mã chạy trên trình duyệt sử dụng.
    globalThis.self = {
      // Chuyển thông điệp và quyền sở hữu bộ đệm sang luồng chính.
      postMessage: (payload, transfer) => parentPort.postMessage(payload, transfer),
    };
    // Nạp mô-đun sau khi đã tạo self.
    await import(workerData);
    // Bọc dữ liệu trong sự kiện có trường data giống trình duyệt.
    parentPort.on('message', (data) => self.onmessage({ data }));
  // Thực thi chuỗi mã theo dạng mô-đun để dùng import và await.
  `, { eval: true, workerData: moduleUrl, execArgv: ['--input-type=module'] });
  // Gửi một yêu cầu rồi chờ đúng một phản hồi.
  async function request(message, transfer) {
    // Đăng ký chờ trước khi gửi để tránh bỏ lỡ phản hồi nhanh.
    const pending = once(worker, 'message');
    // Gửi kèm các bộ đệm cần chuyển quyền sở hữu.
    worker.postMessage(message, transfer);
    // Lấy đối số đầu tiên của sự kiện message.
    return (await pending)[0];
  }
  // Dùng finally để đóng luồng kể cả khi kiểm tra thất bại.
  try {
    // Sao chép khung để giữ bản gốc sau khi chuyển bộ đệm.
    const trainingFrames = frames.map((frame) => frame.slice());
    // Yêu cầu Worker học nền trước khi tách.
    const learned = await request({
      // Mã yêu cầu 1 mang các khung và số pixel mỗi khung.
      id: 1, kind: 'learn', frames: trainingFrames, pixelCount: base.length,
    // Chuyển quyền sở hữu từng ArrayBuffer cho Worker.
    }, trainingFrames.map((frame) => frame.buffer));
    // Mảng ở phía gửi mất quyền truy cập bộ đệm nên độ dài byte bằng 0.
    assert.ok(trainingFrames.every((frame) => frame.byteLength === 0));
    // Các khung cùng phương chỉ tạo một hướng nền.
    assert.equal(learned.numericalRank, 1);
    // Giá trị kỳ dị thứ hai phải bằng 0.
    assert.equal(learned.spectrum[1], 0);
    // Worker trả về một hướng cơ sở có ý nghĩa.
    assert.equal(learned.modes.length, 1);
    // Mỗi hướng có số phần tử bằng số pixel.
    assert.equal(learned.modes[0].length, base.length);
    // Số hàng của ma trận học nền bằng số pixel.
    assert.equal(learned.rows, base.length);
    // Số cột bằng số khung.
    assert.equal(learned.cols, frames.length);
    // Ở đây p = min(4, 3) = 3.
    assert.equal(learned.p, frames.length);
    // Vᵀ rút gọn có p hàng và số cột bằng số khung.
    assert.equal(learned.Vt.length, learned.p * learned.cols);
    // Nền trung bình bằng (1 + 2 + 1,3)/3 lần nền đầu.
    assert.ok(learned.mean.every((value, index) => Math.abs(value - (4.3 / 3) * base[index]) < 1e-10));
    // Yêu cầu riêng hướng cơ sở đầu tiên.
    const response = await request({ id: 7, kind: 'mode', index: 0 });
    // Kiểm tra đúng loại phản hồi.
    assert.equal(response.kind, 'mode');
    // Kiểm tra chỉ số hướng được trả về.
    assert.equal(response.index, 0);
    // So với hướng đã nhận ở bước học nền.
    assert.deepEqual(response.mode, learned.modes[0]);

    // Tạo khung có hai pixel thay đổi.
    const frame = changed();
    // Chuyển khung cho Worker và yêu cầu các phép chiếu ở hạng 0 và 1.
    const result = await request({ id: 2, kind: 'separate', frame, rank: 1, threshold: 20, ranks: [0, 1], previewRank: 1 }, [frame.buffer]);
    // Bộ đệm đầu vào đã rời luồng chính.
    assert.equal(frame.byteLength, 0);
    // Mã phản hồi phải khớp yêu cầu tách.
    assert.equal(result.id, 2);
    // Dùng đáp án đã kiểm tra ở phiên bản gọi trực tiếp.
    checkSeparation(result);
    // Dữ liệu nhận lại phải trùng khung đã gửi.
    assert.deepEqual(result.frame, changed());
    // Khi tắt ổn định sáng, khung phân tích trùng khung gốc.
    assert.deepEqual(result.frame, result.analysisFrame);
    // Ước lượng ở hạng 1 phải trùng đầu ra chính.
    assert.deepEqual(result.rankViews[1].estimate, result.estimate);
    // Ảnh xem trước cũng đang dùng hạng 1.
    assert.deepEqual(result.previewEstimate, result.estimate);

    // Xóa cơ sở đã học để thử xử lý yêu cầu sai thứ tự.
    worker.postMessage({ id: 3, kind: 'reset' });
    // Yêu cầu tách trước khi học lại.
    const missingBasis = await request({ id: 4, kind: 'separate', frame: base, rank: 1, threshold: 20 });
    // Worker phải báo thiếu cơ sở.
    assert.equal(missingBasis.kind, 'error');
    // Lỗi phải mang mã của yêu cầu gây lỗi.
    assert.equal(missingBasis.id, 4);

    // Tạo hai bản sao để thử học lại với ba kênh.
    const rgbFrames = [rgbBase.slice(), rgbBase.slice()];
    // Gửi bộ dữ liệu mới cho chính Worker vừa đặt lại.
    const rgbLearned = await request({
      // Khai báo rõ hai pixel và ba kênh mỗi pixel.
      id: 5, kind: 'learn', frames: rgbFrames, pixelCount: 2, channels: 3,
    // Chuyển cả hai bộ đệm RGB sang Worker.
    }, rgbFrames.map((frame) => frame.buffer));
    // Hai khung giống nhau cho hạng 1.
    assert.equal(rgbLearned.numericalRank, 1);
    // Một hướng cơ sở chứa sáu thành phần màu.
    assert.equal(rgbLearned.modes[0].length, 6);
    // Tạo khung có pixel đầu đổi màu.
    const rgbFrame = rgbChanged();
    // Yêu cầu tách bằng cơ sở RGB vừa học.
    const rgbResult = await request({
      // Giữ một hướng và đặt ngưỡng 20.
      id: 6, kind: 'separate', frame: rgbFrame, rank: 1, threshold: 20,
    // Chuyển quyền sở hữu bộ đệm của khung cần tách.
    }, [rgbFrame.buffer]);
    // Phía gửi không còn truy cập được dữ liệu đã chuyển.
    assert.equal(rgbFrame.byteLength, 0);
    // Dữ liệu nhận lại phải đúng thứ tự các kênh.
    assert.deepEqual(rgbResult.frame, rgbChanged());
    // Nền dựng phải khớp màu ban đầu.
    assert.deepEqual([...rgbResult.estimate], [...rgbBase]);
    // Chỉ pixel thứ nhất thuộc tiền cảnh.
    assert.deepEqual([...rgbResult.mask], [255, 0]);
    // Ba độ lệch màu được gộp thành một độ lệch cho mỗi pixel.
    assert.equal(rgbResult.residual.length, 2);
  } finally {
    // Dừng Worker để kết thúc luồng ngay cả khi có lỗi.
    await worker.terminate();
  }
});
