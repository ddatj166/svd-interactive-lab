// Mỗi yêu cầu cho một khung RGBA và mặt nạ chuẩn. Không tính SVD tại đây.
import { readFileSync } from 'node:fs';
import { studyFrame } from '../../src/webcam/webcam-simulation.mjs';
import { simulationFrame, simulationPresets } from './simulation.mjs';

const { width, height, requests } = JSON.parse(readFileSync(0, 'utf8'));
const presets = simulationPresets.map(({ id }) => id);
if (new Set(presets).size !== 8) throw new Error('Cần đủ 8 cảnh kiểm thử.');
for (const request of requests) {
  const { preset, ...options } = request;
  if (preset && !presets.includes(preset)) throw new Error('Sai tên cảnh: ' + preset);
  const frame = preset ? simulationFrame(width, height, request) : studyFrame(width, height, options);
  process.stdout.write(Buffer.from(frame.data));
  process.stdout.write(Buffer.from(frame.truth));
}
