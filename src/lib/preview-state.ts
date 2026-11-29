/**
 * Pure decisions behind the timeline preview monitor.
 *
 * Visibility gating, playhead movement and clip coverage are kept DOM-free so
 * the playback state machine can be unit tested without a canvas.
 */

import { mediaKind } from './media.ts';
import { type Clip, clipEnd, type TimelineDoc } from './timeline.ts';

/** Only composite and load media while the monitor is visible or playing. */
export function shouldRender(active: boolean, playing: boolean, disposed = false): boolean {
  return !disposed && (active || playing);
}

/** Clamps a scrub to the document duration at whole milliseconds. */
export function clampPlayhead(ms: number, durationMs: number): number {
  return Math.max(0, Math.min(durationMs, Math.round(ms)));
}

/**
 * Advances the playhead by one animation tick. Playback stops at the end
 * unless looping; a zero-length timeline never loops.
 */
export function advancePlayhead(
  playheadMs: number,
  deltaMs: number,
  durationMs: number,
  loop: boolean,
): { ms: number; ended: boolean } {
  const next = playheadMs + deltaMs;
  if (next < durationMs) return { ms: next, ended: false };
  if (loop && durationMs > 0) return { ms: 0, ended: false };
  return { ms: durationMs, ended: true };
}

/** Whether a clip covers the playhead (start inclusive, end exclusive). */
export function clipContains(clip: Clip, ms: number): boolean {
  return clip.startMs <= ms && ms < clipEnd(clip);
}

/** First clip on a track covering the playhead. */
export function activeClip(clips: readonly Clip[], ms: number): Clip | null {
  for (const clip of clips) {
    if (clipContains(clip, ms)) return clip;
  }
  return null;
}

export interface ActiveMediaClip {
  clip: Clip;
  kind: 'video' | 'audio';
}

/** Media elements that must be synchronised at the current playhead. */
export function activeMediaClips(doc: TimelineDoc, ms: number): ActiveMediaClip[] {
  const result: ActiveMediaClip[] = [];
  for (const track of doc.tracks) {
    for (const clip of track.clips) {
      if (!clipContains(clip, ms)) continue;
      const kind = mediaKind(clip.path);
      if (kind === 'video' || kind === 'audio') result.push({ clip, kind });
    }
  }
  return result;
}

/** Source-relative time in seconds at the playhead. */
export function clipTarget(clip: Clip, ms: number): number {
  return Math.max(0, clip.inMs + (ms - clip.startMs)) / 1000;
}
