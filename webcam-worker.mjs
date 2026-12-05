import { project, svd } from './math.mjs';

const identity = { gain: 1, offset: 0 };

export function learnBackground(frames, pixelCount) {
  if (frames.length < 2 || !frames.every((frame) => frame.length === pixelCount)) {
    throw new Error('Cần ít nhất hai khung nền cùng kích thước.');
  }
  const matrix = new Float64Array(pixelCount * frames.length);
  const reference = new Float64Array(pixelCount);
  for (let sample = 0; sample < frames.length; sample++) {
    for (let pixel = 0; pixel < pixelCount; pixel++) {
      const value = frames[sample][pixel];
      matrix[pixel * frames.length + sample] = value;
      reference[pixel] += value / frames.length;
    }
  }
  return { ...svd(matrix, pixelCount, frames.length), reference };
}

// Look for a global brightness change supported by most of the aligned pixels.
// An object entering the scene can disagree locally without setting the fit.
function estimateLighting(reference, frame, previous) {
  const count = Math.min(512, frame.length);
  let seed = 391;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / (2 ** 32);
  };
  const indices = Array.from({ length: count }, (_, i) =>
    Math.floor((i + next()) * frame.length / count));
  let best = { ...previous, support: 0, error: Infinity };
  const consider = (gain, offset) => {
    if (gain < 0.45 || gain > 2.2 || Math.abs(offset) > 120) return;
    let support = 0;
    let error = 0;
    for (const index of indices) {
      const predicted = Math.max(0, Math.min(255, gain * reference[index] + offset));
      const difference = Math.abs(frame[index] - predicted);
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
  const offsets = indices.map((i) => frame[i] - reference[i]).sort((a, b) => a - b);
  consider(1, offsets[Math.floor(count / 2)]);
  for (let i = 0; i < 48; i++) {
    const a = indices[Math.floor(next() * count)];
    const b = indices[Math.floor(next() * count)];
    const dx = reference[a] - reference[b];
    if (Math.abs(dx) < 24 || Math.min(frame[a], frame[b]) <= 3 || Math.max(frame[a], frame[b]) >= 252) continue;
    const gain = (frame[a] - frame[b]) / dx;
    consider(gain, frame[a] - gain * reference[a]);
  }
  if (best.support < count * 0.55) return { ...previous, confident: false };
  return { gain: best.gain, offset: best.offset, confident: true };
}

export function separateBackground(basis, frame, requestedRank, threshold, stabilize = false, previous = identity) {
  if (!basis || frame.length !== basis.rows) throw new Error('Hãy thu nền ở độ phân giải đang sử dụng.');
  const rank = Math.min(basis.rank, Math.max(0, Math.floor(requestedRank)));
  const lighting = stabilize ? estimateLighting(basis.reference, frame, previous) : identity;
  const { gain, offset } = lighting;
  const normalized = gain === 1 && offset === 0 ? frame : frame.map((value) => (value - offset) / gain);
  // Reuse the captured pixel for outliers only when estimating the background.
  // The residual still compares the projection with the actual normalized frame.
  const projectionInput = stabilize && rank > 0
    ? normalized.map((value, index) => Math.abs(value - basis.reference[index]) > Math.max(12, threshold)
      ? basis.reference[index] : value)
    : normalized;
  const background = project(basis, projectionInput, rank);
  const estimate = new Uint8ClampedArray(frame.length);
  const residual = new Float32Array(frame.length);
  const mask = new Uint8ClampedArray(frame.length);
  let foregroundPixels = 0;
  for (let pixel = 0; pixel < frame.length; pixel++) {
    const difference = normalized[pixel] - background[pixel];
    estimate[pixel] = background[pixel];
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
        basis = learnBackground(message.frames, message.pixelCount);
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
        const result = separateBackground(basis, message.frame, message.rank, message.threshold, message.stabilize, lighting);
        lighting = result.lighting;
        self.postMessage({ id, kind, elapsed: performance.now() - started, ...result },
          [result.estimate.buffer, result.residual.buffer, result.mask.buffer]);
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
