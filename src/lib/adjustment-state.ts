/**
 * Pure state transitions for the inspector's adjustment controls.
 *
 * The view owns the DOM; these helpers own the values, so selection, editing,
 * rotation and flip can be unit tested without a browser.
 */

import { DEFAULT_MEDIA_ADJUSTMENTS, type MediaAdjustments } from './media.ts';

export const ADJUSTMENT_MIN = 0;
export const ADJUSTMENT_MAX = 200;

export type AdjustableKey = 'brightness' | 'contrast' | 'saturation';

/** Clamps a UI value; non-finite input falls back to the minimum. */
export function clampAdjustment(value: number): number {
  return Math.max(ADJUSTMENT_MIN, Math.min(ADJUSTMENT_MAX, Number.isFinite(value) ? value : ADJUSTMENT_MIN));
}

/** State after selecting a source or mirroring adjustments from the media pane. */
export function resolveAdjustments(adjustments?: Partial<MediaAdjustments> | null): MediaAdjustments {
  return { ...DEFAULT_MEDIA_ADJUSTMENTS, ...(adjustments ?? {}) };
}

/** State after typing or dragging one numeric control. */
export function editAdjustment(
  current: MediaAdjustments,
  key: AdjustableKey,
  value: number,
): MediaAdjustments {
  return { ...current, [key]: clampAdjustment(value) };
}

/** State after one clockwise 90° rotation. */
export function rotateAdjustment(current: MediaAdjustments): MediaAdjustments {
  return { ...current, rotate: ((current.rotate + 90) % 360) as MediaAdjustments['rotate'] };
}

/** State after toggling the horizontal flip. */
export function flipAdjustment(current: MediaAdjustments): MediaAdjustments {
  return { ...current, flip: !current.flip };
}

/** State after Reset, detached from the shared defaults object. */
export function resetAdjustments(): MediaAdjustments {
  return { ...DEFAULT_MEDIA_ADJUSTMENTS };
}
