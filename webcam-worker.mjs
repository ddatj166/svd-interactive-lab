import { project, svd } from './math.mjs';

const identity = { gain: 1, offset: 0 };

export function learnBackground(frames, pixelCount, channels = 1) {
  if (channels !== 1 && channels !== 3) throw new Error('Khung nền phải là ảnh xám hoặc RGB.');
  const rows = pixelCount * channels;
  if (frames.length < 2 || !frames.every((frame) => frame.length === rows)) {
    throw new Error('Cần ít nhất hai khung nền cùng kích thước.');
  }
  const matrix = new Float64Array(rows * frames.length);
  const reference = new Float64Array(rows);
  for (let row = 0; row < rows; row++) {
    const rowOffset = row * frames.length;
    for (let sample = 0; sample < frames.length; sample++) {
      const value = frames[sample][row];
      matrix[rowOffset + sample] = value;
      reference[row] += value / frames.length;
    }
  }
  return { ...svd(matrix, rows, frames.length), reference, channels };
}

function luminance(frame, pixel, pixelCount, rgb) {
  if (!rgb) return frame[pixel];
  return 0.2126 * frame[pixel] + 0.7152 * frame[pixel + pixelCount] + 0.0722 * frame[pixel + 2 * pixelCount];
}

function rgbResidual(frame, background, pixel, pixelCount) {
  const red = frame[pixel] - background[pixel];
  const green = frame[pixel + pixelCount] - background[pixel + pixelCount];
  const blue = frame[pixel + 2 * pixelCount] - background[pixel + 2 * pixelCount];
  return Math.sqrt((red ** 2 + green ** 2 + blue ** 2) / 3);
}

// Look for a global brightness change supported by most of the aligned pixels.
// An object entering the scene can disagree locally without setting the fit.
function estimateLighting(reference, frame, pixelCount, rgb, previous) {
  const count = Math.min(512, pixelCount);
  let seed = 391;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / (2 ** 32);
  };
  const samples = Array.from({ length: count }, (_, i) => {
    const pixel = Math.floor((i + next()) * pixelCount / count);
    return {
      reference: luminance(reference, pixel, pixelCount, rgb),
      current: luminance(frame, pixel, pixelCount, rgb),
    };
  });
  let best = { ...previous, support: 0, error: Infinity };
  const consider = (gain, offset) => {
    if (gain < 0.45 || gain > 2.2 || Math.abs(offset) > 120) return;
    let support = 0;
    let error = 0;
    for (const sample of samples) {
      const predicted = Math.max(0, Math.min(255, gain * sample.reference + offset));
      const difference = Math.abs(sample.current - predicted);
      if (difference <= 6) {
        support++;
        error += difference;
      }
    }
    if (support > best.support || (support === best.support && error < best.error)) {
      best = { gain, offset, support, error };
    }
  };
  consider(previous.gain, previous.offset);
  consider(1, 0);
  const offsets = samples.map(({ current, reference }) => current - reference).sort((a, b) => a - b);
  consider(1, offsets[Math.floor(count / 2)]);
  for (let i = 0; i < 48; i++) {
    const a = samples[Math.floor(next() * count)];
    const b = samples[Math.floor(next() * count)];
    const dx = a.reference - b.reference;
    if (Math.abs(dx) < 24 || Math.min(a.current, b.current) <= 3 || Math.max(a.current, b.current) >= 252) continue;
    const gain = (a.current - b.current) / dx;
    consider(gain, a.current - gain * a.reference);
  }
  if (best.support < count * 0.55) return { ...previous, confident: false };
  return { gain: best.gain, offset: best.offset, confident: true };
}

export function separateBackground(basis, frame, requestedRank, threshold, stabilize = false, previous = identity) {
  if (!basis || frame.length !== basis.rows) throw new Error('Hãy thu nền ở độ phân giải đang sử dụng.');
  const rgb = basis.channels === 3;
  const pixelCount = rgb ? basis.rows / 3 : basis.rows;
  const rank = Math.min(basis.rank, Math.max(0, Math.floor(requestedRank)));
  const lighting = stabilize ? estimateLighting(basis.reference, frame, pixelCount, rgb, previous) : identity;
  const { gain, offset } = lighting;
  const normalized = gain === 1 && offset === 0 ? frame : frame.map((value) => (value - offset) / gain);
  // Substitute captured background pixels for outliers only during projection.
  // The residual compares the projection with the actual normalized frame.
  let projectionInput = normalized;
  if (stabilize && rank > 0) {
    projectionInput = normalized.slice();
    const reference = basis.reference;
    const outlierThreshold = Math.max(12, threshold);
    for (let pixel = 0; pixel < pixelCount; pixel++) {
      const difference = rgb ? rgbResidual(normalized, reference, pixel, pixelCount)
        : Math.abs(normalized[pixel] - reference[pixel]);
      if (difference <= outlierThreshold) continue;
      for (let channel = 0; channel < (rgb ? 3 : 1); channel++) {
        const index = pixel + channel * pixelCount;
        projectionInput[index] = reference[index];
      }
    }
  }
  const background = project(basis, projectionInput, rank);
  const estimate = new Uint8ClampedArray(background);
  const residual = new Float32Array(pixelCount);
  const mask = new Uint8ClampedArray(pixelCount);
  let foregroundPixels = 0;
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const difference = rgb ? rgbResidual(normalized, background, pixel, pixelCount)
      : normalized[pixel] - background[pixel];
    residual[pixel] = difference;
    if (Math.abs(difference) > threshold) {
      mask[pixel] = 255;
      foregroundPixels++;
    }
  }
  return { estimate, residual, mask, foregroundPixels, lighting };
}

if (typeof self !== 'undefined') {
  let basis;
  let lighting = identity;
  self.onmessage = ({ data: message }) => {
    const { id, kind } = message;
    const started = performance.now();
    try {
      if (kind === 'learn') {
        basis = learnBackground(message.frames, message.pixelCount, message.channels);
        lighting = identity;
        const modes = Array.from({ length: Math.min(3, basis.rank) }, (_, index) => {
          const image = new Float32Array(basis.rows);
          for (let i = 0; i < basis.rows; i++) image[i] = basis.U[i * basis.p + index];
          return image;
        });
        self.postMessage({
          id, kind, elapsed: performance.now() - started, numericalRank: basis.rank,
          spectrum: Array.from(basis.s), modes,
        }, modes.map((mode) => mode.buffer));
      }
      if (kind === 'separate') {
        const { frame } = message;
        const result = separateBackground(basis, frame, message.rank, message.threshold, message.stabilize, lighting);
        lighting = result.lighting;
        const transfer = [result.estimate.buffer, result.residual.buffer, result.mask.buffer];
        if (frame.buffer instanceof ArrayBuffer) transfer.push(frame.buffer);
        self.postMessage({ id, kind, elapsed: performance.now() - started, frame, ...result }, transfer);
      }
      if (kind === 'reset') {
        basis = undefined;
        lighting = identity;
      }
    } catch (error) {
      self.postMessage({ id, kind: 'error', message: error.message });
    }
  };
}
