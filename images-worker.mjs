import {svd, reconstruct} from './math.mjs';

const clip = value => Math.min(255, Math.max(0, value));

function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let bits = Math.imul(state ^ (state >>> 15), 1 | state);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), 61 | bits);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

function perturb(channels, options) {
  const random = randomSource(options.seed);
  return channels.map(channel => Float64Array.from(channel, value => {
    const sample = random();
    if (options.noise === 'impulse') {
      return sample < options.amount / 100 ? (random() < 0.5 ? 0 : 255) : value;
    }
    const amplitude = options.noise === 'uniform'
      ? 2 * sample - 1
      : Math.sqrt(-2 * Math.log(Math.max(sample, 1e-12))) * Math.cos(2 * Math.PI * random());
    return clip(value + options.amount * amplitude);
  }));
}

function split(frame, rgb) {
  const {width, height, data} = frame;
  const channels = Array.from({length: rgb ? 3 : 1}, () => new Float64Array(width * height));
  for (let p = 0; p < width * height; p++) {
    const i = 4 * p;
    if (rgb) {
      for (let channel = 0; channel < 3; channel++) channels[channel][p] = data[i + channel];
    } else {
      channels[0][p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
  }
  return channels;
}

function frameImage(channels, width, height, alpha) {
  const result = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    for (let c = 0; c < 3; c++) result[4 * p + c] = channels[c % channels.length][p];
    result[4 * p + 3] = alpha ? alpha[p] : 255;
  }
  return result;
}

function sequenceMatrix(frames, c, pixels) {
  const result = new Float64Array(pixels * frames.length);
  for (let p = 0; p < pixels; p++) {
    for (let t = 0; t < frames.length; t++) result[p * frames.length + t] = frames[t][c][p];
  }
  return result;
}

function approximateFrame(f, k, frame) {
  const result = new Float64Array(f.rows);
  for (let p = 0; p < f.rows; p++) {
    for (let i = 0; i < k; i++) result[p] += f.U[p * f.p + i] * f.s[i] * f.Vt[i * f.cols + frame];
  }
  return result;
}

function componentValue(f, index, row, col) {
  return f.s[index] * f.U[row * f.p + index] * f.Vt[index * f.cols + col];
}

function componentPreviews(f, first) {
  const scale = Math.min(1, 48 / Math.max(f.rows, f.cols));
  const width = Math.max(1, Math.round(f.cols * scale));
  const height = Math.max(1, Math.round(f.rows * scale));
  const items = [];
  for (let index = first; index < Math.min(f.p, first + 4); index++) {
    const values = new Float64Array(width * height);
    let max = 0;
    for (let y = 0; y < height; y++) {
      const row = Math.floor((y + 0.5) * f.rows / height);
      for (let x = 0; x < width; x++) {
        const col = Math.floor((x + 0.5) * f.cols / width);
        const value = componentValue(f, index, row, col);
        values[y * width + x] = value;
        max = Math.max(max, Math.abs(value));
      }
    }
    const pixels = new Uint8ClampedArray(values.length * 4);
    const neutral = [47, 51, 58];
    const negative = [105, 170, 246];
    const positive = [251, 163, 99];
    for (let i = 0; i < values.length; i++) {
      const end = values[i] < 0 ? negative : positive;
      const amount = max ? Math.abs(values[i]) / max : 0;
      for (let c = 0; c < 3; c++) pixels[4 * i + c] = neutral[c] + (end[c] - neutral[c]) * amount;
      pixels[4 * i + 3] = 255;
    }
    items.push({index, pixels});
  }
  return {first, width, height, items};
}

function matrixWindow(f, matrix, k, type, row, col) {
  let rows = f.rows;
  let cols = f.cols;
  let at = (i, j) => matrix[i * f.cols + j];
  if (type === 'U') {
    cols = f.p;
    at = (i, j) => f.U[i * f.p + j];
  } else if (type === 'Sigma') {
    rows = f.p;
    cols = f.p;
    at = (i, j) => i === j ? f.s[i] : 0;
  } else if (type === 'Vt') {
    rows = f.p;
    at = (i, j) => f.Vt[i * f.cols + j];
  } else if (['Ak', 'residual', 'component'].includes(type)) {
    at = (i, j) => {
      let value = 0;
      const selected = Math.max(0, Math.min(f.p - 1, k - 1));
      if (type === 'component') return componentValue(f, selected, i, j);
      for (let p = 0; p < k; p++) value += f.s[p] * f.U[i * f.p + p] * f.Vt[p * f.cols + j];
      return type === 'residual' ? matrix[i * f.cols + j] - value : value;
    };
  }
  const startRow = Math.max(0, Math.min(rows - 1, row));
  const startCol = Math.max(0, Math.min(cols - 1, col));
  const visibleRows = Math.min(5, rows - startRow);
  const visibleCols = Math.min(6, cols - startCol);
  const values = Array.from({length: visibleRows}, (_, i) =>
    Array.from({length: visibleCols}, (_, j) => at(startRow + i, startCol + j)));
  return {rows, cols, startRow, startCol, values};
}

function scores(reference, candidate) {
  let sum = 0;
  let count = 0;
  for (let j = 0; j < reference.length; j++) {
    for (let i = 0; i < reference[j].length; i++) {
      const difference = Math.round(clip(reference[j][i])) - Math.round(clip(candidate[j][i]));
      sum += difference * difference;
    }
    count += reference[j].length;
  }
  const mse = sum / count;
  return {mse, psnr: mse === 0 ? Infinity : 10 * Math.log10(255 ** 2 / mse)};
}

function squaredEnergy(factors, ks) {
  let retained = 0;
  let total = 0;
  let discarded = 0;
  for (let j = 0; j < factors.length; j++) {
    for (let i = 0; i < factors[j].s.length; i++) {
      const power = factors[j].s[i] ** 2;
      total += power;
      if (i < ks[j]) retained += power;
      else discarded += power;
    }
  }
  return {total, discarded, fraction: total ? Math.min(1, retained / total) : null};
}

export function prepareImages({frames, kind, sequence, color, noise}) {
  const {width, height} = frames[0];
  const channelFrames = frames.map(frame => split(frame, color === 'rgb'));
  const clean = kind === 'denoise' && noise.enabled ? channelFrames[0] : null;
  if (clean) channelFrames[0] = perturb(clean, noise);
  const matrices = sequence
    ? channelFrames[0].map((_, channel) => sequenceMatrix(channelFrames, channel, width * height))
    : channelFrames[0];
  const rows = sequence ? width * height : height;
  const cols = sequence ? frames.length : width;
  const factors = matrices.map(matrix => svd(matrix, rows, cols));
  let comparison = [];
  if (clean) {
    const max = factors[0].p;
    const testedRanks = [...new Set([Math.min(2, max), Math.min(12, max), max])];
    comparison = testedRanks.map(k => ({
      k, ...scores(clean, k === max ? channelFrames[0] : factors.map(f => reconstruct(f, k))),
    }));
  }
  const cleanSpectra = clean ? clean.map(matrix => svd(matrix, height, width).s) : null;
  return {frames, kind, sequence, width, height, channelFrames, clean, cleanSpectra, matrices, factors, comparison};
}

export function renderImages(model, parameters) {
  const {frames, kind, sequence, width, height, channelFrames, clean, cleanSpectra, matrices, factors, comparison} = model;
  const frame = Math.max(0, Math.min(frames.length - 1, parameters.frame));
  const actual = channelFrames[frame];
  let ks = factors.map(f => Math.min(f.p, Math.max(0, parameters.rank)));
  if (parameters.rule === 'sigma') {
    ks = factors.map(f => Array.from(f.s).filter(value => value > parameters.sigma).length);
  } else if (parameters.rule === 'energy') {
    const {total} = squaredEnergy(factors, ks);
    const desired = total * parameters.energy / 100;
    let retained = 0;
    let k = 0;
    while (k < factors[0].p && retained < desired) {
      let addition = 0;
      for (const f of factors) addition += f.s[k] ** 2;
      retained += addition;
      k++;
    }
    ks = factors.map(() => k);
  }
  const fit = factors.map((f, i) => sequence
    ? approximateFrame(f, ks[i], frame)
    : reconstruct(f, ks[i]));
  const pixels = width * height;
  const residual = new Float64Array(pixels);
  const signed = new Float64Array(pixels);
  for (let p = 0; p < pixels; p++) {
    let sumSquare = 0;
    let sum = 0;
    for (let c = 0; c < actual.length; c++) {
      const difference = actual[c][p] - fit[c][p];
      sumSquare += difference ** 2;
      sum += difference;
    }
    residual[p] = Math.sqrt(sumSquare / actual.length);
    signed[p] = sum / actual.length;
  }
  const gain = kind === 'background' ? 3 : 4;
  const error = parameters.signed
    ? Float64Array.from(signed, v => 128 + gain * v)
    : Float64Array.from(residual, v => gain * v);
  const original = kind === 'background' ? frames[frame].data : frameImage(actual, width, height);
  const panes = {
    original,
    fit: frameImage(fit, width, height),
    error: frameImage([error], width, height),
  };
  if (kind === 'background') {
    const alpha = Uint8Array.from(residual, value => value > parameters.threshold ? 255 : 0);
    panes.mask = frameImage([alpha], width, height);
    const result = new Uint8ClampedArray(original);
    for (let p = 0; p < pixels; p++) result[4 * p + 3] = Math.min(alpha[p], original[4 * p + 3]);
    panes.result = result;
  }
  if (clean) {
    panes.clean = frameImage(clean, width, height);
    const fromClean = new Float64Array(pixels);
    for (let p = 0; p < pixels; p++) {
      let sum = 0;
      for (let c = 0; c < clean.length; c++) sum += (fit[c][p] - clean[c][p]) ** 2;
      fromClean[p] = 4 * Math.sqrt(sum / clean.length);
    }
    panes.cleanError = frameImage([fromClean], width, height);
  }
  const energy = squaredEnergy(factors, ks);
  let curve;
  if (kind === 'compression') {
    const length = factors[0].p;
    curve = new Float64Array(length + 1);
    const sampleCount = pixels * factors.length;
    for (let k = length - 1; k >= 0; k--) {
      let omittedAtRank = 0;
      for (const f of factors) omittedAtRank += f.s[k] ** 2;
      curve[k] = curve[k + 1] + omittedAtRank / sampleCount;
    }
  }
  const channel = Math.min(parameters.channel, factors.length - 1);
  const f = factors[channel];
  const metricBefore = clean ? scores(clean, actual) : null;
  const metricAfter = kind === 'compression' ? scores(actual, fit) : clean ? scores(clean, fit) : null;
  return {
    width, height, panes, ks, channel, maxRank: f.p, frames: frames.length,
    rank: f.rank, shape: [f.rows, f.cols], spectrum: f.s,
    cleanSpectrum: cleanSpectra?.[channel],
    components: kind === 'compression' && Number.isInteger(parameters.componentStart)
      ? componentPreviews(f, Math.max(0, Math.min(parameters.componentStart, 4 * Math.floor((f.p - 1) / 4))))
      : undefined,
    curve, sigmaMax: Math.max(...factors.map(factor => factor.s[0] || 0)),
    frobeniusError: Math.sqrt(energy.discarded),
    energy: energy.fraction, metricBefore, metricAfter, comparison,
    originalCount: width * height * factors.length,
    savedCount: ks.reduce((sum, k) => sum + k * (width + height + 1), 0),
    maskPercent: kind === 'background' ? residual.reduce((n, v) => n + Number(v > parameters.threshold), 0) / pixels : null,
    matrix: matrixWindow(f, matrices[channel], ks[channel], parameters.matrix, parameters.row, parameters.col),
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  let model;
  globalThis.onmessage = ({data}) => {
    const {action, id} = data;
    try {
      const start = performance.now();
      if (action === 'prepare') {
        model = prepareImages(data);
        globalThis.postMessage({id, action, milliseconds: performance.now() - start});
      } else if (action === 'render' && model) {
        const result = renderImages(model, data.parameters);
        globalThis.postMessage({id, action, result, milliseconds: performance.now() - start});
      }
    } catch (error) {
      globalThis.postMessage({id, action, error: error.message});
    }
  };
}
