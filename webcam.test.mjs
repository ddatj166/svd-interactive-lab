import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { learnBackground, separateBackground } from './webcam-worker.mjs';

const base = Float64Array.of(40, 60, 100, 120);
const frames = [base, base.map((value) => value * 2), base.map((value) => value * 1.3)];
const changed = () => Float64Array.of(40, 60, 136, 90);

const rgbBase = Float64Array.of(100, 50, 100, 90, 100, 150);
const rgbChanged = () => Float64Array.of(164.3, 50, 85.96, 90, 49.74, 150);
const expectedColorResidual = Math.sqrt((64.3 ** 2 + 14.04 ** 2 + 50.26 ** 2) / 3);

function checkSeparation(result) {
  assert.deepEqual([...result.estimate], [...base]);
  assert.deepEqual([...result.mask], [0, 0, 255, 255]);
  const expected = [0, 0, 36, -30];
  result.residual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-10));
  assert.equal(result.foregroundPixels, 2);
}

test('fixed background has rank one and a known residual yields an exact mask', () => {
  const model = learnBackground(frames, base.length);
  assert.equal(model.rank, 1);
  const blank = separateBackground(model, base, 1, 20);
  assert.equal(blank.foregroundPixels, 0);
  checkSeparation(separateBackground(model, changed(), 1, 20));
  const highThreshold = separateBackground(model, changed(), 1, 120);
  assert.equal(highThreshold.foregroundPixels, 0);
  assert.throws(() => learnBackground([base], base.length), /hai khung nền/);
  assert.throws(() => separateBackground(model, Float64Array.of(1), 1, 20), /độ phân giải/);
});

test('direct SVD models learned brightness variation while the fixed mean remains unchanged', () => {
  const model = learnBackground([Float64Array.of(40, 60), Float64Array.of(80, 120)], 2);
  assert.deepEqual([...model.reference], [60, 90]);
  assert.equal(model.rows, 2);
  assert.equal(model.cols, 2);
  assert.equal(model.rank, 1);
  const frame = Float64Array.of(80, 120);
  const result = separateBackground(model, frame, 1, 15, false, undefined, { ranks: [0, 1, 99], previewRank: 0 });
  assert.deepEqual([...result.analysisFrame], [80, 120]);
  assert.deepEqual([...result.meanResidual], [20, 30]);
  assert.deepEqual([...result.meanMask], [255, 255]);
  assert.deepEqual(result.metrics.mean, { mae: 25, rmse: Math.sqrt(650), foregroundPixels: 2 });
  assert.deepEqual([...result.mask], [0, 0]);
  assert.ok(result.metrics.svd.rmse < 1e-10);
  assert.ok(Math.abs(Math.abs(result.coefficients[0]) - Math.hypot(80, 120)) < 1e-10);
  assert.deepEqual(result.rankViews.map(({ rank }) => rank), [0, 1]);
  assert.deepEqual([...result.rankViews[0].estimate], [0, 0]);
  assert.deepEqual([...result.rankViews[0].mask], [255, 255]);
  assert.deepEqual(result.previewEstimate, result.rankViews[0].estimate);
});

test('prefix rank projections retain orthogonality and rebuild stored coordinates', () => {
  const model = learnBackground([Float64Array.of(2, 0, 0), Float64Array.of(0, 3, 0)], 3);
  const frame = Float64Array.of(4, 5, 8);
  const result = separateBackground(model, frame, 2, 6, false, undefined, { ranks: [1, 2], previewRank: 1 });
  const vectors = Array.from({ length: 2 }, (_, column) => Array.from({ length: 3 }, (_, row) => model.U[row * model.p + column]));
  const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
  assert.ok(Math.abs(dot(vectors[0], vectors[1])) < 1e-10);
  assert.deepEqual(vectors.map((u) => dot(u, u)), [1, 1]);
  assert.deepEqual([...result.coefficients], vectors.map((u) => dot(u, frame)));
  assert.deepEqual([...result.estimateRaw], [4, 5, 0]);
  assert.deepEqual([...result.residual], [0, 0, 8]);
  assert.deepEqual(vectors.map((u) => dot(u, result.residual)), [0, 0]);
  assert.deepEqual([...result.mask], [0, 0, 255]);
  assert.deepEqual([...result.previewEstimate], [0, 5, 0]);
  assert.deepEqual(result.previewEstimate, result.rankViews[0].estimate);
});

test('RGB detects a chromatic change that preserves luminance', () => {
  const rgbFrames = [rgbBase, rgbBase];
  const model = learnBackground(rgbFrames, 2, 3);
  const gray = (frame) => Float64Array.from({ length: 2 }, (_, pixel) =>
    0.2126 * frame[pixel] + 0.7152 * frame[pixel + 2] + 0.0722 * frame[pixel + 4]);
  const grayModel = learnBackground(rgbFrames.map(gray), 2);
  const unchanged = separateBackground(model, rgbBase, 1, 20);
  assert.equal(model.rows, 6);
  assert.equal(model.rank, 1);
  assert.deepEqual([...unchanged.mask], [0, 0]);
  assert.equal(separateBackground(grayModel, gray(rgbChanged()), 1, 20).foregroundPixels, 0);
  const result = separateBackground(model, rgbChanged(), 1, 20);
  assert.deepEqual([...result.estimate], [...rgbBase]);
  assert.deepEqual([...result.mask], [255, 0]);
  assert.equal(result.foregroundPixels, 1);
  assert.ok(Math.abs(result.residual[0] - expectedColorResidual) < 1e-5);
  assert.ok(result.residual[1] < 1e-5);
  assert.deepEqual([...separateBackground(model, rgbChanged(), 1, 60).mask], [0, 0]);
  assert.throws(() => learnBackground(rgbFrames, 2), /cùng kích thước/);
});

test('stabilization keeps the same captured background as a person enters and exits', () => {
  const width = 160;
  const height = 120;
  const reference = Float64Array.from({ length: width * height }, (_, i) => 35 + (17 * i) % 118);
  const model = learnBackground([reference, reference], reference.length);
  const foreground = (i) => i % width >= 45 && i % width < 115 &&
    Math.floor(i / width) >= 25 && Math.floor(i / width) < 95;
  const entered = reference.map((value, i) => 0.8 * (foreground(i) ? 240 : value) - 18);
  const left = reference.map((value) => 1.12 * value + 40);
  const before = separateBackground(model, reference, 1, 18, true);
  const during = separateBackground(model, entered, 1, 18, true, before.lighting);
  const after = separateBackground(model, left, 1, 18, true, during.lighting);
  assert.ok(separateBackground(model, left, 1, 18).foregroundPixels > 1000);
  assert.equal(during.foregroundPixels, 70 * 70);
  assert.equal(after.foregroundPixels, 0);
  assert.ok(after.metrics.mean.rmse < 1e-8);
  assert.equal(during.metrics.mean.foregroundPixels, 70 * 70);
  assert.ok(after.analysisFrame.every((value, index) => Math.abs(value - reference[index]) < 1e-8));
  for (const [result, input] of [[before, reference], [during, entered], [after, left]]) {
    assert.equal(result.lighting.confident, true);
    assert.deepEqual(result.estimate, Uint8ClampedArray.from(reference));
    assert.ok(input.every((value, i) => result === during && foreground(i) ||
      Math.abs((value - result.lighting.offset) / result.lighting.gain - reference[i]) < 1e-8));
  }

  const obscured = reference.map((_, i) => i % 2 ? 255 : 0);
  const held = separateBackground(model, obscured, 1, 18, true, during.lighting);
  assert.deepEqual(held.lighting, { ...during.lighting, confident: false });
});

test('RGB stabilization removes an exposure change while retaining equal-luminance foreground', () => {
  const pixelCount = 1200;
  const reference = Float64Array.from({ length: 3 * pixelCount }, (_, index) =>
    45 + (17 * (index % pixelCount)) % 108 + 10 * Math.floor(index / pixelCount));
  const model = learnBackground([reference, reference], pixelCount, 3);
  const foreground = reference.slice();
  const foregroundCount = 240;
  for (let pixel = 0; pixel < foregroundCount; pixel++) {
    foreground[pixel] += 60;
    foreground[pixel + pixelCount] -= 60 * 0.2126 / 0.7152;
  }

  const dimmed = foreground.map((value) => 0.86 * value - 30);
  const brightened = reference.map((value) => 1.08 * value + 60);
  const during = separateBackground(model, dimmed, 1, 20, true);
  const after = separateBackground(model, brightened, 1, 20, true, during.lighting);

  assert.equal(during.lighting.confident, true);
  assert.equal(after.lighting.confident, true);
  assert.ok(Math.abs(during.lighting.gain - 0.86) < 1e-10);
  assert.ok(Math.abs(during.lighting.offset + 30) < 1e-10);
  assert.equal(during.foregroundPixels, foregroundCount);
  assert.ok(during.mask.every((value, index) => value === (index < foregroundCount ? 255 : 0)));
  assert.deepEqual(during.estimate, Uint8ClampedArray.from(reference));
  assert.equal(after.foregroundPixels, 0);
  assert.ok(separateBackground(model, brightened, 1, 20).foregroundPixels > foregroundCount);
});

test('webcam Worker learns and returns frame results across transferable buffers', async () => {
  const moduleUrl = new URL('./webcam-worker.mjs', import.meta.url).href;
  const worker = new Worker(`
    import { parentPort, workerData } from 'node:worker_threads';
    globalThis.self = {
      postMessage: (payload, transfer) => parentPort.postMessage(payload, transfer),
    };
    await import(workerData);
    parentPort.on('message', (data) => self.onmessage({ data }));
  `, { eval: true, workerData: moduleUrl, execArgv: ['--input-type=module'] });
  async function request(message, transfer) {
    const pending = once(worker, 'message');
    worker.postMessage(message, transfer);
    return (await pending)[0];
  }
  try {
    const trainingFrames = frames.map((frame) => frame.slice());
    const learned = await request({
      id: 1, kind: 'learn', frames: trainingFrames, pixelCount: base.length,
    }, trainingFrames.map((frame) => frame.buffer));
    assert.ok(trainingFrames.every((frame) => frame.byteLength === 0));
    assert.equal(learned.numericalRank, 1);
    assert.equal(learned.spectrum[1], 0);
    assert.equal(learned.modes.length, 1);
    assert.equal(learned.modes[0].length, base.length);
    assert.equal(learned.rows, base.length);
    assert.equal(learned.cols, frames.length);
    assert.equal(learned.p, frames.length);
    assert.equal(learned.Vt.length, learned.p * learned.cols);
    assert.ok(learned.mean.every((value, index) => Math.abs(value - (4.3 / 3) * base[index]) < 1e-10));
    const response = await request({ id: 7, kind: 'mode', index: 0 });
    assert.equal(response.kind, 'mode');
    assert.equal(response.index, 0);
    assert.deepEqual(response.mode, learned.modes[0]);

    const frame = changed();
    const result = await request({ id: 2, kind: 'separate', frame, rank: 1, threshold: 20, ranks: [0, 1], previewRank: 1 }, [frame.buffer]);
    assert.equal(frame.byteLength, 0);
    assert.equal(result.id, 2);
    checkSeparation(result);
    assert.deepEqual(result.frame, changed());
    assert.deepEqual(result.frame, result.analysisFrame);
    assert.deepEqual(result.rankViews[1].estimate, result.estimate);
    assert.deepEqual(result.previewEstimate, result.estimate);

    worker.postMessage({ id: 3, kind: 'reset' });
    const missingBasis = await request({ id: 4, kind: 'separate', frame: base, rank: 1, threshold: 20 });
    assert.equal(missingBasis.kind, 'error');
    assert.equal(missingBasis.id, 4);

    const rgbFrames = [rgbBase.slice(), rgbBase.slice()];
    const rgbLearned = await request({
      id: 5, kind: 'learn', frames: rgbFrames, pixelCount: 2, channels: 3,
    }, rgbFrames.map((frame) => frame.buffer));
    assert.equal(rgbLearned.numericalRank, 1);
    assert.equal(rgbLearned.modes[0].length, 6);
    const rgbFrame = rgbChanged();
    const rgbResult = await request({
      id: 6, kind: 'separate', frame: rgbFrame, rank: 1, threshold: 20,
    }, [rgbFrame.buffer]);
    assert.equal(rgbFrame.byteLength, 0);
    assert.deepEqual(rgbResult.frame, rgbChanged());
    assert.deepEqual([...rgbResult.estimate], [...rgbBase]);
    assert.deepEqual([...rgbResult.mask], [255, 0]);
    assert.equal(rgbResult.residual.length, 2);
  } finally {
    await worker.terminate();
  }
});
