export const studyBackgroundUrl = new URL('../../assets/study-background-v1.bin', import.meta.url);

// SVD1, width, height, số mẫu và hạng. Tiếp theo là U, s, Vᵀ và nền trung bình.
// Lưu số thực 64 bit theo thứ tự little-endian để dùng lại đúng kết quả phân rã.
const signature = 0x53564431;
const headerBytes = 20;

export function encodeStudyBackground(basis, width, height) {
  const arrays = [basis.U, basis.s, basis.Vt, basis.reference];
  const length = arrays.reduce((total, values) => total + values.byteLength, headerBytes);
  const view = new DataView(new ArrayBuffer(length));
  view.setUint32(0, signature);
  view.setUint32(4, width, true);
  view.setUint32(8, height, true);
  view.setUint32(12, basis.cols, true);
  view.setUint32(16, basis.rank, true);
  let offset = headerBytes;
  for (const values of arrays) {
    for (const value of values) {
      view.setFloat64(offset, value, true);
      offset += Float64Array.BYTES_PER_ELEMENT;
    }
  }
  return view.buffer;
}

export function decodeStudyBackground(buffer, width, height) {
  const view = new DataView(buffer);
  if (view.byteLength < headerBytes || view.getUint32(0) !== signature ||
      view.getUint32(4, true) !== width || view.getUint32(8, true) !== height) {
    throw new Error('Tệp nền mô phỏng sai định dạng hoặc độ phân giải.');
  }
  const rows = width * height;
  const cols = view.getUint32(12, true);
  const rank = view.getUint32(16, true);
  const p = Math.min(rows, cols);
  const expected = headerBytes + (rows * p + p + p * cols + rows) * Float64Array.BYTES_PER_ELEMENT;
  if (cols < 2 || rank < 1 || rank > p || buffer.byteLength !== expected) {
    throw new Error('Tệp nền mô phỏng thiếu dữ liệu SVD.');
  }

  let offset = headerBytes;
  function readValues(length) {
    const values = new Float64Array(length);
    for (let i = 0; i < length; i++) {
      values[i] = view.getFloat64(offset, true);
      offset += Float64Array.BYTES_PER_ELEMENT;
    }
    return values;
  }
  const U = readValues(rows * p);
  const s = readValues(p);
  const Vt = readValues(p * cols);
  const reference = readValues(rows);
  return { rows, cols, p, rank, channels: 1, U, s, Vt, reference };
}
