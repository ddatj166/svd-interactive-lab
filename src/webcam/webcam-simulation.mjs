import { roomFrame } from './room.mjs';

export const studyConfig = { width: 160, height: 120, samples: 30 };

// Chuyển ảnh thành một vectơ cột x theo thứ tự pixel từ trái qua phải, trên xuống dưới.
export function toVector(image) {
  // ImageData lưu bốn byte R, G, B, A liên tiếp cho mỗi pixel.
  const data = image.data;
  // Chia cho bốn để lấy số pixel, tức số hàng trong một cột dữ liệu.
  const size = data.length / 4;
  // Dùng số thực 64 bit để giữ độ chính xác khi chiếu lên cơ sở nền.
  const frame = new Float64Array(size);
  // Duyệt mỗi pixel đúng một lần.
  for (let i = 0; i < size; i++) {
    // Tìm vị trí byte đỏ của pixel i.
    const offset = 4 * i;
    // Tính mức xám theo trọng số RGB, bỏ qua kênh trong suốt.
    frame[i] = .2126 * data[offset] + .7152 * data[offset + 1] + .0722 * data[offset + 2];
  }
  // Trả về 19.200 giá trị khi khung có kích thước 160 × 120.
  return frame;
}

// Học một chu kỳ trọn vẹn, bỏ điểm cuối vì trùng với mẫu đầu.
// Khi phát, người đi qua phòng trong 10 giây, dừng ở giữa trong 2 giây.
// Các nguồn sáng vẫn biến thiên trong lúc người dừng.
export function studyFrame(width, height, { sample, samples = studyConfig.samples, elapsed = 0, object = true } = {}) {
  const training = Number.isInteger(sample);
  const time = elapsed % 10;
  // Chậm lại quanh thời điểm ba nguồn sáng cùng đạt biên độ lớn.
  // Mẫu học vẫn cách đều theo pha, độc lập với tốc độ phát lại.
  const angle = 2 * Math.PI * time / 5;
  // Pha 3π/2 cũng là một mẫu nền trống để đối chiếu khi người đứng giữa phòng.
  const phase = training ? 2 * Math.PI * (sample / samples + 0.75) : angle - 0.85 * Math.cos(angle);
  let personX = null;
  if (!training && object) {
    const beforeStop = Math.min(0, time - 2.75);
    const afterStop = Math.max(0, time - 4.75);
    personX = 0.48 + 0.22 * beforeStop + 0.14 * afterStop;
  }

  return roomFrame(width, height, { phase, personX });
}
