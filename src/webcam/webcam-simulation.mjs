import { roomFrame } from './room.mjs';

export const studyConfig = { width: 160, height: 120, samples: 30 };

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
