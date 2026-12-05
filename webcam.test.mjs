import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { learnBackground, separateBackground } from './webcam-worker.mjs';

const base = Float64Array.of(40, 60, 100, 120);
const frames = [base, base.map((value) => value * 2), base.map((value) => value * 1.3)];
const changed = () => Float64Array.of(40, 60, 136, 90);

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

    const frame = changed();
    const result = await request({ id: 2, kind: 'separate', frame, rank: 1, threshold: 20 }, [frame.buffer]);
    assert.equal(frame.byteLength, 0);
    assert.equal(result.id, 2);
    checkSeparation(result);

    worker.postMessage({ id: 3, kind: 'reset' });
    const missingBasis = await request({ id: 4, kind: 'separate', frame: base, rank: 1, threshold: 20 });
    assert.equal(missingBasis.kind, 'error');
    assert.equal(missingBasis.id, 4);
  } finally {
    await worker.terminate();
  }
});
