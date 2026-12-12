import { writeFile } from 'node:fs/promises';
import { encodeStudyBackground, studyBackgroundUrl } from '../src/webcam/study-background.mjs';
import { studyConfig, studyFrame, toVector } from '../src/webcam/webcam-simulation.mjs';
import { learnBackground } from '../src/webcam/webcam-worker.mjs';

// Chạy lại script sau khi sửa cảnh, độ phân giải hoặc cách phân rã SVD.
const { width, height, samples } = studyConfig;
const frames = Array.from({ length: samples }, (_, sample) =>
  toVector(studyFrame(width, height, { sample, samples })));
const basis = learnBackground(frames, width * height);
const buffer = encodeStudyBackground(basis, width, height);
await writeFile(studyBackgroundUrl, new Uint8Array(buffer));
console.log(`Đã lưu SVD từ ${samples} khung ${width} × ${height}, hạng ${basis.rank}, ${buffer.byteLength} byte.`);
