import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADJUSTMENT_MAX,
  ADJUSTMENT_MIN,
  clampAdjustment,
  editAdjustment,
  flipAdjustment,
  resetAdjustments,
  resolveAdjustments,
  rotateAdjustment,
} from '../src/lib/adjustment-state.ts';
import { DEFAULT_MEDIA_ADJUSTMENTS } from '../src/lib/media.ts';

test('adjustment values are clamped to the slider range', () => {
  assert.equal(ADJUSTMENT_MIN, 0);
  assert.equal(ADJUSTMENT_MAX, 200);
  assert.equal(clampAdjustment(120.5), 120.5, 'fractional values survive');
  assert.equal(clampAdjustment(-20), 0, 'negative input falls back to the minimum');
  assert.equal(clampAdjustment(250), 200, 'large input falls back to the maximum');
  assert.equal(clampAdjustment(Number.NaN), 0, 'NaN falls back to the minimum');
  assert.equal(clampAdjustment(Number.POSITIVE_INFINITY), 0, 'infinity falls back to the minimum');
});

test('selecting a source merges stored values over the defaults', () => {
  assert.deepEqual(resolveAdjustments(), DEFAULT_MEDIA_ADJUSTMENTS);
  assert.deepEqual(resolveAdjustments(null), DEFAULT_MEDIA_ADJUSTMENTS);
  assert.deepEqual(resolveAdjustments({ brightness: 120, flip: true }), {
    ...DEFAULT_MEDIA_ADJUSTMENTS,
    brightness: 120,
    flip: true,
  });
  const stored = { brightness: 90 };
  const resolved = resolveAdjustments(stored);
  resolved.brightness = 200;
  assert.equal(stored.brightness, 90, 'the stored adjustments are not mutated');
});

test('editing one control clamps its value and leaves the other values alone', () => {
  const selected = resolveAdjustments({ contrast: 80, rotate: 90 });
  const brightened = editAdjustment(selected, 'brightness', 500);
  assert.equal(brightened.brightness, 200);
  assert.equal(brightened.contrast, 80);
  assert.equal(brightened.rotate, 90);
  assert.equal(selected.brightness, 100, 'the previous state is preserved');

  const darkened = editAdjustment(brightened, 'brightness', -5);
  assert.equal(darkened.brightness, 0);
  const fractional = editAdjustment(darkened, 'saturation', 137.25);
  assert.equal(fractional.saturation, 137.25);
});

test('rotation walks through four states and wraps back to zero', () => {
  let state = resolveAdjustments();
  const seen: number[] = [];
  for (let step = 0; step < 5; step += 1) {
    seen.push(state.rotate);
    state = rotateAdjustment(state);
  }
  assert.deepEqual(seen, [0, 90, 180, 270, 0]);
  assert.equal(resolveAdjustments({ rotate: 270 }).rotate, 270);
});

test('flip is a toggle that keeps the other adjustments', () => {
  const original = resolveAdjustments({ brightness: 150 });
  const flipped = flipAdjustment(original);
  assert.equal(original.flip, false);
  assert.equal(flipped.flip, true);
  assert.equal(flipped.brightness, 150);
  assert.equal(flipAdjustment(flipped).flip, false);
});

test('reset returns a fresh default object', () => {
  const reset = resetAdjustments();
  assert.deepEqual(reset, DEFAULT_MEDIA_ADJUSTMENTS);
  reset.brightness = 1;
  assert.equal(resetAdjustments().brightness, 100);
});

test('the inspector follows the select, edit, mirror, reset lifecycle', () => {
  // Open a clip with persisted adjustments.
  let state = resolveAdjustments({ brightness: 120, flip: true });
  assert.equal(state.brightness, 120);
  assert.equal(state.flip, true);

  // Drag the slider past the maximum; it lands on the clamp.
  state = editAdjustment(state, 'brightness', 999);
  assert.equal(state.brightness, ADJUSTMENT_MAX);

  // The media pane changes the same source; the inspector mirrors it.
  state = resolveAdjustments({ brightness: 75, flip: true });
  assert.equal(state.brightness, 75);
  assert.equal(state.flip, true);

  // Two toggles restore the original flip state, then Reset clears everything.
  state = flipAdjustment(flipAdjustment(state));
  assert.equal(state.flip, true);
  state = resetAdjustments();
  assert.deepEqual(state, DEFAULT_MEDIA_ADJUSTMENTS);
});
