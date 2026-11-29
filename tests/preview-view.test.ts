import assert from 'node:assert/strict';
import test from 'node:test';
import { MediaUrlCache } from '../src/lib/media-urls.ts';
import {
  activeClip,
  activeMediaClips,
  advancePlayhead,
  clampPlayhead,
  clipContains,
  clipTarget,
  shouldRender,
} from '../src/lib/preview-state.ts';
import { type Clip, createTimeline, type TimelineDoc } from '../src/lib/timeline.ts';

function recordingCache() {
  const created: Blob[] = [];
  const revoked: string[] = [];
  let next = 0;
  const cache = new MediaUrlCache(
    (blob) => {
      created.push(blob);
      next += 1;
      return `blob:stub/${next}`;
    },
    (url) => {
      revoked.push(url);
    },
  );
  return { cache, created, revoked };
}

test('blob URLs are created once, reused while cached and revoked on dispose', () => {
  const { cache, created, revoked } = recordingCache();
  const blob = new Blob(['pixel']);

  assert.equal(cache.begin('pixel.png'), true);
  const url = cache.resolve('pixel.png', blob);
  assert.equal(url, 'blob:stub/1');
  assert.equal(cache.get('pixel.png'), url);
  assert.equal(created.length, 1);
  assert.equal(created[0], blob);

  assert.equal(cache.begin('pixel.png'), false, 'a cached source is not loaded twice');
  assert.equal(created.length, 1);

  cache.revokeAll();
  assert.deepEqual(revoked, ['blob:stub/1']);
  assert.equal(cache.get('pixel.png'), undefined, 'the cache is empty after dispose');
  assert.equal(cache.begin('pixel.png'), true, 'a disposed cache can be reused');
});

test('parallel and missing loads are suppressed until the document changes', () => {
  const { cache } = recordingCache();
  assert.equal(cache.begin('a.mp4'), true);
  assert.equal(cache.begin('a.mp4'), false, 'a second load while pending is ignored');
  assert.equal(cache.isBusy('a.mp4'), true);

  assert.equal(cache.resolve('a.mp4', null), null, 'a missing blob produces no URL');
  assert.equal(cache.get('a.mp4'), undefined);
  assert.equal(cache.isBusy('a.mp4'), true);
  assert.equal(cache.begin('a.mp4'), false, 'missing sources are not retried immediately');

  cache.clearMissing();
  assert.equal(cache.isBusy('a.mp4'), false);
  assert.equal(cache.begin('a.mp4'), true, 'a new document retries missing sources');
});

test('a failed read releases its reservation', () => {
  const { cache } = recordingCache();
  assert.equal(cache.begin('a.mp4'), true);
  cache.abort('a.mp4');
  assert.equal(cache.isBusy('a.mp4'), false);
  assert.equal(cache.begin('a.mp4'), true);
});

test('hidden and disposed monitors do not load or composite media', () => {
  assert.equal(shouldRender(true, false), true, 'a visible monitor renders');
  assert.equal(shouldRender(false, true), true, 'a playing monitor renders off screen');
  assert.equal(shouldRender(false, false), false, 'an idle hidden monitor suppresses loading');
  assert.equal(shouldRender(true, true, true), false, 'a disposed monitor never renders');
  assert.equal(shouldRender(false, true, true), false);
});

test('scrubbing is clamped to the timeline and rounded to milliseconds', () => {
  assert.equal(clampPlayhead(1500.6, 5000), 1501);
  assert.equal(clampPlayhead(1500.2, 5000), 1500);
  assert.equal(clampPlayhead(-300, 5000), 0);
  assert.equal(clampPlayhead(9999, 5000), 5000);
  assert.equal(clampPlayhead(123, 0), 0, 'an empty timeline stays at zero');
});

test('playback advances, stops at the end and loops back to the start', () => {
  assert.deepEqual(advancePlayhead(1000, 250, 5000, false), { ms: 1250, ended: false });
  assert.deepEqual(advancePlayhead(4800, 400, 5000, false), { ms: 5000, ended: true });
  assert.deepEqual(advancePlayhead(4800, 400, 5000, true), { ms: 0, ended: false });
  assert.deepEqual(advancePlayhead(0, 500, 0, true), { ms: 0, ended: true });
});

function clip(overrides: Partial<Clip> = {}): Clip {
  return { id: 'c1', path: 'a.mp4', startMs: 1000, inMs: 0, durationMs: 2000, ...overrides };
}

test('clip coverage is start inclusive and end exclusive', () => {
  const target = clip();
  assert.equal(clipContains(target, 999), false);
  assert.equal(clipContains(target, 1000), true);
  assert.equal(clipContains(target, 2999), true);
  assert.equal(clipContains(target, 3000), false);

  const first = clip({ id: 'first', startMs: 1000, durationMs: 2000 });
  const second = clip({ id: 'second', startMs: 3000, durationMs: 1000 });
  assert.equal(activeClip([first, second], 2500)?.id, 'first');
  assert.equal(activeClip([first, second], 3000)?.id, 'second');
  assert.equal(activeClip([first, second], 4000), null);
});

test('only covering video and audio clips need a synced media element', () => {
  const doc: TimelineDoc = {
    ...createTimeline(),
    tracks: [
      {
        id: 'video',
        kind: 'video',
        clips: [
          clip({ id: 'still', path: 'c.png', startMs: 0, durationMs: 5000 }),
          clip({ id: 'movie', path: 'a.mp4', startMs: 1000, durationMs: 2000 }),
        ],
      },
      {
        id: 'audio',
        kind: 'audio',
        clips: [clip({ id: 'sound', path: 'b.mp3', startMs: 1000, durationMs: 2000 })],
      },
    ],
  };

  const active = activeMediaClips(doc, 1500);
  assert.deepEqual(
    active.map(({ clip: entry, kind }) => [entry.id, kind]),
    [
      ['movie', 'video'],
      ['sound', 'audio'],
    ],
  );
  assert.deepEqual(activeMediaClips(doc, 500), [], 'a still image needs no media element');
});

test('clip targets translate the playhead into a source time in seconds', () => {
  const target = clip({ startMs: 1000, inMs: 2000, durationMs: 3000 });
  assert.equal(clipTarget(target, 1000), 2);
  assert.equal(clipTarget(target, 2000), 3);
  assert.equal(clipTarget(clip({ startMs: 1000 }), 0), 0, 'a target never goes negative');
});

test('playback sync transitions between clips and stops with the timeline', () => {
  const doc: TimelineDoc = {
    ...createTimeline(),
    tracks: [
      {
        id: 'video',
        kind: 'video',
        clips: [
          clip({ id: 'first', startMs: 0, inMs: 0, durationMs: 1000 }),
          clip({ id: 'second', startMs: 1000, inMs: 500, durationMs: 1000 }),
        ],
      },
    ],
  };

  const seen: Array<[number, string | undefined, number]> = [];
  let playhead = 0;
  for (let tick = 0; tick < 4; tick += 1) {
    const next = advancePlayhead(playhead, 600, 2000, false);
    playhead = next.ms;
    const [active] = activeMediaClips(doc, playhead);
    seen.push([playhead, active?.clip.id, active ? clipTarget(active.clip, playhead) : -1]);
    if (next.ended) break;
  }
  assert.deepEqual(seen, [
    [600, 'first', 0.6],
    [1200, 'second', 0.7],
    [1800, 'second', 1.3],
    [2000, undefined, -1],
  ]);
});
