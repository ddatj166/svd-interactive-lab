import assert from 'node:assert/strict';
import {test} from 'node:test';
import {simulationFrame, simulationPresets} from './webcam-simulation.mjs';
import {learnBackground, separateBackground} from './webcam-worker.mjs';

const width = 64;
const height = 48;
const pixels = width * height;
const capture = (preset, settings) => simulationFrame(width, height, {preset, ...settings});
const gray = ({data}) => Float64Array.from({length: pixels}, (_, p) =>
  0.2126 * data[4 * p] + 0.7152 * data[4 * p + 1] + 0.0722 * data[4 * p + 2]);
const rgb = ({data}) => Float64Array.from({length: 3 * pixels}, (_, i) =>
  data[4 * (i % pixels) + Math.floor(i / pixels)]);

function train(preset, convert = gray, channels = 1) {
  const frames = Array.from({length: 24}, (_, sample) => convert(capture(preset, {sample})));
  return learnBackground(frames, pixels, channels);
}

test('all eight presets supply actual RGBA frames and empty training masks', () => {
  assert.equal(new Set(simulationPresets.map(({id}) => id)).size, 8);
  for (const {id} of simulationPresets) {
    const sample = capture(id, {sample: 4, object: true});
    assert.equal(sample.data.length, 4 * pixels);
    assert.equal(sample.truth.length, pixels);
    assert.ok(sample.data.every((value, i) => i % 4 !== 3 || value === 255));
    assert.equal(sample.truth.some(Boolean), false);
  }
  const view = capture('foreground');
  const hidden = capture('foreground', {object: false});
  assert.ok(view.truth.some(Boolean));
  for (let p = 0; p < pixels; p++) {
    const different = [0, 1, 2].some(channel => view.data[4 * p + channel] !== hidden.data[4 * p + channel]);
    assert.equal(different, Boolean(view.truth[p]));
  }
  assert.deepEqual(capture('foreground', {noise: 7, tick: 9}), capture('foreground', {noise: 7, tick: 9}));
  assert.notDeepEqual(capture('foreground', {noise: 7, tick: 9}), capture('foreground', {noise: 7, tick: 10}));
});

test('training spans global and local illumination that later changes the actual foreground masks', () => {
  const global = train('global');
  const frame = gray(capture('global'));
  assert.ok(frame.some((v, i) => Math.abs(v - global.reference[i]) > 18));
  assert.equal(separateBackground(global, frame, 1, 18).foregroundPixels, 0);

  const local = train('local');
  const changed = gray(capture('local'));
  assert.ok(local.rank >= 4);
  assert.ok(separateBackground(local, changed, 1, 14).foregroundPixels > pixels / 3);
  assert.equal(separateBackground(local, changed, 4, 14).foregroundPixels, 0);

  const moving = train('movement');
  const moved = capture('movement');
  assert.equal(moved.truth.some(Boolean), false);
  assert.ok(separateBackground(moving, gray(moved), 1, 18).foregroundPixels > 0);
});

test('color-detail preset has an object detectable in RGB but not in luminance', () => {
  const frame = capture('rgb');
  assert.ok(frame.truth.some(Boolean));
  assert.equal(separateBackground(train('rgb'), gray(frame), 1, 18).foregroundPixels, 0);
  const color = separateBackground(train('rgb', rgb, 3), rgb(frame), 1, 18);
  assert.deepEqual(color.mask, new Uint8ClampedArray(frame.truth));
});
