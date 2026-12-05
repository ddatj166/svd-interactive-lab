import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareImages, renderImages } from './images-worker.mjs';

const frame = (width, height, values) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < values.length; i++) {
    const channels = Array.isArray(values[i]) ? values[i] : [values[i], values[i], values[i]];
    data.set([...channels, 255], i * 4);
  }
  return { width, height, data };
};
const settings = {
  rank: 1, frame: 0, channel: 0, threshold: 1, matrix: 'A', row: 0, col: 0, rule: 'rank',
};

test('full-rank grayscale reconstruction reproduces rectangular input; RGB channel count is correct', () => {
  const input = frame(3, 2, [40, 15, 80, 0, 60, 13]);
  const gray = prepareImages({ frames: [input], kind: 'compression', color: 'gray' });
  const full = renderImages(gray, { ...settings, rank: 2 });
  assert.deepEqual(full.panes.fit, input.data);
  assert.equal(full.metricAfter.mse, 0);
  assert.equal(full.metricAfter.psnr, Infinity);
  assert.equal(full.savedCount, 12);
  assert.equal(full.frobeniusError, 0);
  assert.ok(full.curve[0] >= full.curve[1]);
  assert.equal(full.curve[2], 0);

  const rgb = prepareImages({ frames: [frame(2, 2, [[0,20,50], [0,60,15], [0,0,30], [0,0,80]])],
    kind: 'compression', color: 'rgb' });
  const view = renderImages(rgb, { ...settings, rule: 'energy', energy: 75, matrix: 'U' });
  assert.equal(view.originalCount, 12);
  assert.ok(view.energy >= 0.75);
  assert.deepEqual(view.ks, Array(3).fill(view.ks[0]));
  assert.equal(view.rank, 0);
  assert.equal(view.matrix.rows, 2);
  assert.equal(view.matrix.cols, 2);
});

test('noise is reproducible and unloaded clean references suppress comparisons', () => {
  const image = frame(6, 4, Array.from({length: 24}, (_, i) => 100 + (i * 19) % 55));
  const run = (noise, seed, enabled = true) => {
    const model = prepareImages({ frames: [image], kind: 'denoise', color: 'gray',
      noise: { enabled, noise, seed, amount: 55 } });
    return renderImages(model, settings);
  };
  for (const noise of ['gaussian', 'uniform', 'impulse']) {
    const first = run(noise, 8);
    const twice = run(noise, 8);
    const other = run(noise, 9);
    assert.deepEqual(first.panes.original, twice.panes.original);
    assert.notDeepEqual(first.panes.original, other.panes.original);
    assert.ok(first.metricBefore.mse > 0);
    assert.equal(first.comparison.at(-1).mse, first.metricBefore.mse);
  }
  const unreferenced = run('gaussian', 8, false);
  assert.equal(unreferenced.metricAfter, null);
  assert.equal(unreferenced.metricBefore, null);
  assert.deepEqual(unreferenced.comparison, []);
});

test('rank-one rectangle defeats single-frame residual masking', () => {
  const rectangle = frame(3, 2, [50,0,50,50,0,50]);
  const model = prepareImages({frames: [rectangle], kind: 'background', color: 'gray'});
  const result = renderImages(model, settings);
  assert.equal(result.maskPercent, 0);
  assert.equal(result.panes.result[3], 0);
  assert.equal(result.rank, 1);
});

test('sequence rows are pixel tracks and residual reveals an independently varying pixel', () => {
  const base = frame(2, 2, [60,60,60,60]);
  const changed = frame(2, 2, [200,60,60,60]);
  const model = prepareImages({frames: [base, base, changed, base], kind: 'background', sequence: true, color: 'gray'});
  const result = renderImages(model, {...settings, frame: 2, threshold: 30});
  assert.deepEqual(result.shape, [4, 4]);
  assert.equal(result.matrix.values[0][2], 200);
  assert.equal(result.panes.result[3], 255);
  assert.ok(result.maskPercent < 1);
  const all = renderImages(model, {...settings, frame: 2, rank: 4});
  assert.equal(all.maskPercent, 0);
});
