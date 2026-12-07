import { svd } from './math.mjs';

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

function measureDifference(frame, background, pixelCount, rgb, threshold) {
  const residual = new Float32Array(pixelCount);
  const mask = new Uint8ClampedArray(pixelCount);
  let foregroundPixels = 0;
  let absoluteSum = 0;
  let squareSum = 0;
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const difference = rgb ? rgbResidual(frame, background, pixel, pixelCount) : frame[pixel] - background[pixel];
    const magnitude = Math.abs(difference);
    residual[pixel] = difference;
    absoluteSum += magnitude;
    squareSum += difference ** 2;
    if (magnitude > threshold) {
      mask[pixel] = 255;
      foregroundPixels++;
    }
  }
  return { residual, mask, foregroundPixels, mae: absoluteSum / pixelCount, rmse: Math.sqrt(squareSum / pixelCount) };
}

function projectionCoefficients(basis, frame) {
  const coefficients = new Float64Array(basis.rank);
  for (let row = 0; row < basis.rows; row++) {
    const value = frame[row];
    const offset = row * basis.p;
    for (let i = 0; i < coefficients.length; i++) coefficients[i] += basis.U[offset + i] * value;
  }
  return coefficients;
}

function rankEstimates(basis, coefficients, ranks) {
  const byRank = new Map(ranks.map((rank) => [rank, new Float64Array(basis.rows)]));
  for (let row = 0; row < basis.rows; row++) {
    const offset = row * basis.p;
    let i = 0;
    let sum = 0;
    for (const [rank, estimate] of byRank) {
      while (i < rank) {
        sum += basis.U[offset + i] * coefficients[i];
        i++;
      }
      estimate[row] = sum;
    }
  }
  return byRank;
}

export function separateBackground(basis, frame, requestedRank, threshold, stabilize = false, previous = identity, options = {}) {
  if (!basis || frame.length !== basis.rows) throw new Error('Hãy thu nền ở độ phân giải đang sử dụng.');
  const rgb = basis.channels === 3;
  const pixelCount = rgb ? basis.rows / 3 : basis.rows;
  const clampRank = (rank) => Number.isFinite(rank) ? Math.min(basis.rank, Math.max(0, Math.floor(rank))) : 0;
  const rank = clampRank(requestedRank);
  const requestedRanks = [...new Set((options.ranks ?? []).map(clampRank))];
  const previewRank = Number.isFinite(options.previewRank) ? clampRank(options.previewRank) : undefined;
  const ranks = [...new Set([rank, ...requestedRanks, ...(previewRank === undefined ? [] : [previewRank])])].sort((a, b) => a - b);
  const lighting = stabilize ? estimateLighting(basis.reference, frame, pixelCount, rgb, previous) : identity;
  const { gain, offset } = lighting;
  const normalized = gain === 1 && offset === 0 ? frame : frame.map((value) => (value - offset) / gain);
  // Substitute captured background pixels for outliers only during projection.
  // The residual compares the projection with the actual normalized frame.
  let projectionInput = normalized;
  if (stabilize && basis.rank > 0) {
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
  const coefficients = projectionCoefficients(basis, projectionInput);
  const estimates = rankEstimates(basis, coefficients, ranks);
  const estimateRaw = estimates.get(rank);
  const { residual, mask, ...svdMetrics } = measureDifference(normalized, estimateRaw, pixelCount, rgb, threshold);
  const metrics = { svd: svdMetrics };
  const comparison = {};
  if (options.compareMean !== false) {
    const { residual: meanResidual, mask: meanMask, ...meanMetrics } = measureDifference(
      normalized, basis.reference, pixelCount, rgb, threshold,
    );
    Object.assign(comparison, { meanResidual, meanMask });
    metrics.mean = meanMetrics;
  }
  const estimate = new Uint8ClampedArray(estimateRaw);
  const rankViews = requestedRanks.map((viewRank) => {
    if (viewRank === rank) return { rank, estimate, residual, mask };
    const raw = estimates.get(viewRank);
    const difference = measureDifference(normalized, raw, pixelCount, rgb, threshold);
    return { rank: viewRank, estimate: new Uint8ClampedArray(raw), residual: difference.residual, mask: difference.mask };
  });
  return {
    estimate, estimateRaw, residual, mask, lighting, foregroundPixels: svdMetrics.foregroundPixels,
    analysisFrame: normalized, coefficients, ...comparison, metrics,
    rankViews, previewEstimate: previewRank === undefined ? undefined : new Uint8ClampedArray(estimates.get(previewRank)),
  };
}

function basisMode(basis, index) {
  if (!basis || !Number.isInteger(index) || index < 0 || index >= basis.rank) {
    throw new RangeError('Thành phần cơ sở nền không hợp lệ.');
  }
  return Float32Array.from({ length: basis.rows }, (_, row) => basis.U[row * basis.p + index]);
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
        const { reference: mean, Vt, rows, cols, p } = basis;
        const modes = Array.from({ length: Math.min(3, basis.rank) }, (_, index) => basisMode(basis, index));
        self.postMessage({
          id, kind, elapsed: performance.now() - started, numericalRank: basis.rank,
          spectrum: Array.from(basis.s), modes, mean, Vt, rows, cols, p,
        }, modes.map((mode) => mode.buffer));
      }
      if (kind === 'mode') {
        const { index } = message;
        const mode = basisMode(basis, index);
        self.postMessage({ id, kind, index, mode }, [mode.buffer]);
      }
      if (kind === 'separate') {
        const { frame } = message;
        const result = separateBackground(basis, frame, message.rank, message.threshold, message.stabilize, lighting, message);
        lighting = result.lighting;
        const arrays = [frame, ...Object.values(result), ...result.rankViews.flatMap((view) => Object.values(view))];
        const transfer = [...new Set(arrays.map((value) => value?.buffer).filter((buffer) => buffer instanceof ArrayBuffer))];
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
