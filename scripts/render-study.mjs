// Dùng cùng cảnh và lịch lấy mẫu với trang web. Chỉ dòng đầu là JSON,
// sau đó là các khung RGBA thô ghi liên tiếp vào stdout.
import { studyConfig, studyFrame } from '../src/webcam/webcam-simulation.mjs';

const { width, height, samples } = studyConfig;
console.log(JSON.stringify(studyConfig));
for (let sample = 0; sample < samples; sample++) {
  const frame = studyFrame(width, height, { sample, samples });
  if (frame.truth.some(Boolean)) throw new Error('Khung học nền có người.');
  process.stdout.write(Buffer.from(frame.data));
}
