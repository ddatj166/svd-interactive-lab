// So sánh các khung hình và mặt nạ đến từng pixel.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
// Khai báo từng ca kiểm thử với Node.js.
import {test} from 'node:test';
// Lấy danh sách kịch bản và bộ sinh khung hình giả lập.
import {simulationFrame, simulationPresets} from './fixtures/simulation.mjs';
import {studyConfig, studyFrame, toVector} from '../src/webcam/webcam-simulation.mjs';
import {decodeStudyBackground, studyBackgroundUrl} from '../src/webcam/study-background.mjs';
// Dùng đúng hàm học nền và tách vật thể của Worker.
import {learnBackground, separateBackground} from '../src/webcam/webcam-worker.mjs';

// Chiều rộng thu nhỏ giúp chạy thử nhanh.
const width = 64;
// Giữ tỉ lệ 4:3 giống webcam trình chiếu.
const height = 48;
// Số pixel cũng là số hàng của ma trận nền ảnh xám.
const pixels = width * height;

test('nền đã lưu dùng được ngay với độ phân giải của mô phỏng', async () => {
  const {width, height, samples} = studyConfig;
  const buffer = new Uint8Array(await readFile(studyBackgroundUrl)).buffer;
  const basis = decodeStudyBackground(buffer, width, height);
  assert.equal(basis.cols, samples);
  assert.ok(basis.rank >= 6);
  const frame = toVector(studyFrame(width, height, {elapsed: 3.75}));
  const first = separateBackground(basis, frame, 1, 18);
  const sixth = separateBackground(basis, frame, 6, 18);
  assert.ok(sixth.foregroundPixels < first.foregroundPixels / 2);
});
// Sinh một khung với cấu hình riêng của phép thử.
const capture = (preset, settings) => simulationFrame(width, height, {preset, ...settings});
// Chuyển mỗi nhóm bốn byte RGBA thành một số thực.
const gray = ({data}) => Float64Array.from({length: pixels}, (_, p) =>
  // Tính độ sáng theo trọng số ba kênh, bỏ byte alpha.
  0.2126 * data[4 * p] + 0.7152 * data[4 * p + 1] + 0.0722 * data[4 * p + 2]);
// Xếp toàn bộ R, rồi G, rồi B vào ba đoạn liên tiếp.
const rgb = ({data}) => Float64Array.from({length: 3 * pixels}, (_, i) =>
  // Chia lấy dư để tìm pixel, chia lấy phần nguyên để tìm kênh.
  data[4 * (i % pixels) + Math.floor(i / pixels)]);

// Học nền theo kịch bản đã chọn, mặc định là ảnh xám.
function train(preset, convert = gray, channels = 1) {
  // Dùng 24 khung có chỉ số mẫu từ 0 đến 23.
  const frames = Array.from({length: 24}, (_, sample) => convert(capture(preset, {sample})));
  // Ghép từng khung đã chuyển đổi vào một cột của ma trận nền.
  return learnBackground(frames, pixels, channels);
}

// Kiểm tra định dạng ảnh và nhãn tiền cảnh của dữ liệu giả lập.
test('all eight presets supply actual RGBA frames and empty training masks', () => {
  // Phải có tám mã kịch bản phân biệt.
  assert.equal(new Set(simulationPresets.map(({id}) => id)).size, 8);
  // Thử lần lượt từng kịch bản.
  for (const {id} of simulationPresets) {
    // Cố tình bật vật thể trong lúc học để kiểm tra nền vẫn trống.
    const sample = capture(id, {sample: 4, object: true});
    // Mỗi pixel phải có đủ bốn byte RGBA.
    assert.equal(sample.data.length, 4 * pixels);
    // Mỗi pixel ứng với đúng một nhãn thật.
    assert.equal(sample.truth.length, pixels);
    // Mọi byte alpha, tức byte thứ tư mỗi nhóm, phải bằng 255.
    assert.ok(sample.data.every((value, i) => i % 4 !== 3 || value === 255));
    // Không pixel nào được gán là vật thể trong mẫu học nền.
    assert.equal(sample.truth.some(Boolean), false);
  }
  // Sinh cảnh thử có vật thể.
  const view = capture('foreground');
  // Tắt vật thể để tạo ảnh đối chứng.
  const hidden = capture('foreground', {object: false});
  // Mặt nạ thật phải chứa ít nhất một pixel tiền cảnh.
  assert.ok(view.truth.some(Boolean));
  // Đối chiếu từng pixel giữa hai ảnh.
  for (let p = 0; p < pixels; p++) {
    // Chỉ cần một kênh RGB khác nhau là pixel đã đổi.
    const different = [0, 1, 2].some(channel => view.data[4 * p + channel] !== hidden.data[4 * p + channel]);
    // Các pixel khác nhau phải trùng khớp với nhãn tiền cảnh.
    assert.equal(different, Boolean(view.truth[p]));
  }
  // Cùng thời điểm và mức nhiễu phải tái tạo đúng ảnh ban đầu.
  assert.deepEqual(capture('foreground', {noise: 7, tick: 9}), capture('foreground', {noise: 7, tick: 9}));
  // Đổi thời điểm thì mẫu nhiễu cũng phải thay đổi.
  assert.notDeepEqual(capture('foreground', {noise: 7, tick: 9}), capture('foreground', {noise: 7, tick: 10}));
});

// Kiểm tra tác động của số hướng nền đến các báo động giả.
test('training spans global and local illumination that later changes the actual foreground masks', () => {
  // Học các mức sáng thay đổi trên toàn cảnh.
  const global = train('global');
  // Lấy một khung thử có độ sáng thay đổi.
  const frame = gray(capture('global'));
  // Ít nhất một pixel phải lệch nền tham chiếu hơn 18 đơn vị.
  assert.ok(frame.some((v, i) => Math.abs(v - global.reference[i]) > 18));
  // Một hướng SVD đã đủ giải thích sự thay đổi sáng của cảnh này.
  assert.equal(separateBackground(global, frame, 1, 18).foregroundPixels, 0);

  // Học các vùng sáng có thể thay đổi độc lập.
  const local = train('local');
  // Tạo ảnh kiểm tra với ánh sáng cục bộ.
  const changed = gray(capture('local'));
  // Kiểm tra dữ liệu thực sự tạo ra ít nhất bốn hướng độc lập.
  assert.ok(local.rank >= 4);
  // Một hướng giải thích thiếu, khiến hơn một phần ba ảnh bị báo nhầm.
  assert.ok(separateBackground(local, changed, 1, 14).foregroundPixels > pixels / 3);
  // Giữ bốn hướng thì toàn bộ cảnh này được nhận là nền.
  assert.equal(separateBackground(local, changed, 4, 14).foregroundPixels, 0);

  // Học kịch bản nền chuyển động.
  const moving = train('movement');
  // Lấy khung mới trong đó vị trí nền đã thay đổi.
  const moved = capture('movement');
  // Nhãn thật xác nhận cảnh trống.
  assert.equal(moved.truth.some(Boolean), false);
  // Mô hình một hướng vẫn báo nhầm một số pixel.
  assert.ok(separateBackground(moving, gray(moved), 1, 18).foregroundPixels > 0);
});

// Đo xem thông tin màu giúp phát hiện vật thể cùng độ sáng ra sao.
test('color-detail preset has an object detectable in RGB but not in luminance', () => {
  // Lấy khung có vật thể khác màu nền.
  const frame = capture('rgb');
  // Xác minh vật thể thực sự xuất hiện.
  assert.ok(frame.truth.some(Boolean));
  // Chuyển sang ảnh xám khiến phần dư không vượt ngưỡng 18.
  assert.equal(separateBackground(train('rgb'), gray(frame), 1, 18).foregroundPixels, 0);
  // Học và kiểm tra với cả ba kênh, giữ cùng k và ngưỡng.
  const color = separateBackground(train('rgb', rgb, 3), rgb(frame), 1, 18);
  // Mặt nạ RGB phải trùng nhãn thật ở mọi pixel.
  assert.deepEqual(color.mask, new Uint8ClampedArray(frame.truth));
});


test('phòng mô phỏng học nền trống và tách dần từng vùng trên cùng khung hình', () => {
  const frames = Array.from({length: 30}, (_, sample) => {
    const frame = studyFrame(width, height, {sample});
    assert.ok(!frame.truth.some(Boolean));
    return gray(frame);
  });
  const basis = learnBackground(frames, pixels);
  const scene = studyFrame(width, height, {elapsed: 3.75});
  const person = scene.truth.filter(Boolean).length;
  assert.ok(person > 0);
  assert.ok(!studyFrame(width, height, {elapsed: 0}).truth.some(Boolean));
  const input = gray(scene);
  let previous = pixels;
  for (let k = 1; k <= 6; k++) {
    const {mask, foregroundPixels} = separateBackground(basis, input, k, 18);
    const kept = mask.filter((value, i) => value && scene.truth[i]).length;
    const falsePositives = foregroundPixels - kept;
    assert.ok(kept > 0.9 * person);
    assert.ok(falsePositives < previous, 'Số pixel nền nhận nhầm phải giảm tại k = ' + k);
    previous = falsePositives;
  }
});
