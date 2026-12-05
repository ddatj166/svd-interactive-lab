import { performance } from 'node:perf_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { svd, reconstruct, project } from '../math.mjs';

const workloads = [
  { name: 'Ảnh 128²', rows: 128, cols: 128 },
  { name: 'Ảnh 256²', rows: 256, cols: 256 },
  { name: 'Chuỗi 96×72×12', rows: 96 * 72, cols: 12, frames: true },
  { name: 'Chuỗi 160×120×24', rows: 160 * 120, cols: 24, frames: true },
  { name: 'Chuỗi 240×180×32', rows: 240 * 180, cols: 32, frames: true },
];
const repetitions = Number(process.argv[2] ?? 5);
if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 30) throw new Error('Số lần đo phải từ 1 đến 30.');
const measure = (fn) => {
  const start = performance.now();
  const value = fn();
  return [performance.now() - start, value];
};
const quantile = (values, q) => [...values].sort((a, b) => a - b)[Math.ceil(q * values.length) - 1];
const format = (x) => Number(x.toFixed(2));
const out = process.argv[3];
if (out) mkdirSync(out, { recursive: true });
const cases = [];
for (const spec of workloads) {
  const { name, rows, cols, frames } = spec;
  let seed = 27;
  // Same deterministic inputs are passed to NumPy as raw little-endian float64.
  const data = Float64Array.from({ length: rows * cols }, (_, index) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const i = Math.floor(index / cols);
    const j = index % cols;
    return frames ? 60 + (i % 173) + ((seed >>> 27) % 7) : ((i % 49) * (j % 131) + (seed >>> 26)) % 256;
  });
  const init = [];
  let factors;
  for (let i = 0; i <= repetitions; i++) {
    const [ms, result] = measure(() => svd(data, rows, cols));
    init.push(ms);
    factors = result;
  }
  const x = Float64Array.from({ length: rows }, (_, i) => data[i * cols]);
  const output = Array.from({ length: repetitions * 8 }, () => measure(() =>
    frames ? project(factors, x, 3) : reconstruct(factors, 32))[0]);
  const record = {
    workload: name, rows, cols, jsCold: format(init[0]), jsMedian: format(quantile(init.slice(1), 0.5)),
    jsP95: format(quantile(init.slice(1), 0.95)), actionP95: format(quantile(output, 0.95)),
  };
  if (out) {
    const stem = join(out, `${rows}x${cols}`);
    writeFileSync(stem + '.bin', Buffer.from(data.buffer));
    writeFileSync(stem + '.json', JSON.stringify({ ...record, spectrum: [...factors.s] }));
  }
  cases.push(record);
  console.log(name, record.jsMedian + ' ms');
}
console.table(cases);
