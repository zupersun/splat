import { describe, expect, it } from 'vitest';
import type { BlockMotion, FrameStats } from './frameAnalysis';
import { FramePicker } from './framePicker';
import { orientationToQuaternion } from './motion';

const uniform = (dx: number, dy = 0): BlockMotion[] => Array.from({ length: 16 }, () => ({ dx, dy }));

const stats = (blocks: (BlockMotion | null)[], focus = 100): FrameStats => ({
  focus,
  brightness: 0.5,
  texturedFraction: 1,
  blocks,
});

/** Between two looks at the camera picture, in milliseconds. */
const STEP = 60;

/** Runs a scan and returns the index of the frame kept each time one is kept. */
function run(frames: FrameStats[], picker = new FramePicker()): number[] {
  const kept: number[] = [];
  let candidate = -1;
  frames.forEach((frame, i) => {
    const { isBestSoFar, keep } = picker.add(frame, i * STEP);
    if (isBestSoFar) candidate = i;
    if (keep) kept.push(candidate);
  });
  return kept;
}

describe('FramePicker', () => {
  it('keeps one frame per 10% of picture movement', () => {
    // 41 frames, 2% each: 80% of the width in total.
    const kept = run([stats(Array(16).fill(null)), ...Array.from({ length: 40 }, () => stats(uniform(0.02)))]);
    expect(kept).toHaveLength(8);
  });

  it('keeps nothing while the phone is held still', () => {
    expect(run(Array.from({ length: 200 }, () => stats(uniform(0))))).toEqual([]);
  });

  it('keeps pictures of a still view at the pace that is asked for', () => {
    const picker = new FramePicker();
    const still = Array.from({ length: 50 }, () => stats(uniform(0)));
    // 3 seconds, a picture every 0.35.
    const kept = still.filter((frame, i) => picker.add(frame, i * STEP, undefined, { every: 350 }).keep);
    expect(kept.length).toBeGreaterThanOrEqual(7);
    expect(kept.length).toBeLessThanOrEqual(9);
  });

  it('takes sparing pictures of what is covered, but sees a hand at the object as soon as ever', () => {
    const count = (frames: FrameStats[], sparing: number, turn?: (i: number) => number) => {
      const picker = new FramePicker();
      return frames.filter((frame, i) => picker.add(frame, i * STEP, orientationToQuaternion(turn?.(i) ?? 0, 60, 0), { sparing }).keep).length;
    };
    const going = Array.from({ length: 200 }, () => stats(uniform(0.02)));
    expect(count(going, 3, (i) => i)).toBeLessThan(count(going, 1, (i) => i) / 2);
    const hand = Array.from({ length: 100 }, () => stats(uniform(0).map((b, i) => ([5, 6, 9, 10].includes(i) ? { dx: 0.01, dy: 0 } : b))));
    expect(count(hand, 3)).toBe(count(hand, 1));
  });

  it('does not count hand shake as movement', () => {
    const shake = Array.from({ length: 200 }, (_, i) => stats(uniform(i % 2 ? 0.02 : -0.02)));
    expect(run(shake)).toEqual([]);
  });

  it('counts walking towards the object, where opposite sides move opposite ways', () => {
    const outward = Array.from({ length: 16 }, (_, i) => ({
      dx: i % 4 < 2 ? -0.02 : 0.02,
      dy: i < 8 ? -0.02 : 0.02,
    }));
    expect(run(Array.from({ length: 12 }, () => stats(outward))).length).toBeGreaterThan(1);
  });

  it('keeps the sharpest frame of each stretch', () => {
    const focus = [50, 60, 90, 70, 65];
    expect(run(focus.map((f) => stats(uniform(0.02), f)))).toEqual([2]);
  });

  it('waits a little longer for a sharp frame when the whole stretch is blurred', () => {
    const picker = new FramePicker();
    run(Array.from({ length: 25 }, () => stats(uniform(0.02), 100)), picker);
    const blurredThenSharp = [30, 30, 30, 30, 30, 95].map((f) => stats(uniform(0.02), f));
    expect(run(blurredThenSharp, picker)).toEqual([5]);
  });

  it('settles for a blurred frame rather than leaving a gap', () => {
    const picker = new FramePicker();
    run(Array.from({ length: 25 }, () => stats(uniform(0.02), 100)), picker);
    const allBlurred = Array.from({ length: 8 }, () => stats(uniform(0.02), 30));
    expect(run(allBlurred, picker)).toHaveLength(1);
  });

  it('keeps up with walking around a centred object, where near and far slide opposite ways', () => {
    // Two degrees a frame, half a circle. The picture as a whole goes nowhere.
    const frame = (i: number) => stats(uniform(i % 2 ? 0.02 : -0.02));
    const picker = new FramePicker();
    let kept = 0;
    for (let i = 0; i <= 90; i++) if (picker.add(frame(i), i * STEP, orientationToQuaternion(i * 2, 70, 0)).keep) kept++;
    expect(kept).toBeGreaterThanOrEqual(20);
    expect(kept).toBeLessThanOrEqual(30);
  });

  it('keeps up without a motion sensor, when only what is far away seems to move', () => {
    // As on test videos of a plain table: the wall slides by, the table and the object hardly do.
    const wall = Array.from({ length: 16 }, (_, i) => ({ dx: i < 6 ? 0.02 : 0, dy: 0 }));
    const kept = run(Array.from({ length: 60 }, () => stats(wall)));
    expect(kept.length).toBeGreaterThanOrEqual(8);
  });

  it('keeps a picture now and then while the phone moves slowly', () => {
    // Three seconds, 0.4% each time: 20% of the width in total.
    const kept = run(Array.from({ length: 50 }, () => stats(uniform(0.004))));
    expect(kept.length).toBeGreaterThanOrEqual(3);
  });

  it('never leaves two stretches between two pictures', () => {
    // Sharp only at the start of one stretch and at the end of the next.
    const focus = [90, 50, 50, 50, 50, 50, 50, 50, 50, 90, 50, 50];
    const kept = run(focus.map((f) => stats(uniform(0.02), f)));
    expect(kept[1] - kept[0]).toBeLessThanOrEqual(7);
  });

  it('films the same places again on a second lap, because the object may have been turned', () => {
    const lap = Array.from({ length: 180 }, (_, i) => orientationToQuaternion(i * 2, 70, 0));
    const count = (path: typeof lap) => {
      const picker = new FramePicker();
      return path.filter((turn, i) => picker.add(stats(uniform(0)), i * STEP, turn).keep).length;
    };
    expect(count([...lap, ...lap])).toBeGreaterThanOrEqual(count(lap) * 2);
  });

  it('keeps pictures while a hand turns the object in front of a still phone', () => {
    // Only the lower middle moves, which is 4 of the 16 parts.
    const turning = Array.from({ length: 16 }, (_, i) => ({ dx: [9, 10, 13, 14].includes(i) ? 0.01 : 0, dy: 0 }));
    const picker = new FramePicker();
    const keep = (place: { x: number; y: number }) =>
      Array.from({ length: 50 }, (_, i) => picker.add(stats(turning), i * STEP, undefined, {}, place).keep).filter(Boolean).length;
    expect(keep({ x: 0.5, y: 0.75 })).toBeGreaterThanOrEqual(3);
  });

  it('takes pictures faster the faster a hand turns the object, so that one shows what the next one does', () => {
    // A bottle that filled a third of the picture was turned by 45 degrees within 0.6 seconds: its front moves by about 12% of the picture.
    const picker = new FramePicker();
    const turning = (dx: number) => stats(uniform(0).map((b, i) => ([5, 6, 9, 10].includes(i) ? { dx, dy: 0 } : b)));
    const count = (dx: number) => Array.from({ length: 50 }, (_, i) => picker.add(turning(dx), i * STEP).keep).filter(Boolean).length;
    // 3 seconds each.
    expect(count(0.012)).toBeGreaterThanOrEqual(9);
    expect(count(0.004)).toBeLessThanOrEqual(6);
    // However fast, the phone has to keep up, and the pictures have to last.
    expect(count(0.05)).toBeLessThanOrEqual(15);
  });

  it('does not mind somebody moving at the edge of the picture', () => {
    const passer = Array.from({ length: 16 }, (_, i) => ({ dx: i % 4 === 0 ? 0.01 : 0, dy: 0 }));
    expect(run(Array.from({ length: 50 }, () => stats(passer)))).toEqual([]);
  });

  it('keeps pictures while sliding past a poster without turning', () => {
    const picker = new FramePicker();
    let kept = 0;
    for (let i = 0; i < 60; i++) if (picker.add(stats(uniform(0.02)), i * STEP, orientationToQuaternion(0, 90, 0)).keep) kept++;
    expect(kept).toBeGreaterThanOrEqual(10);
  });

  it('ignores blocks with nothing to track', () => {
    const half = uniform(0.02).map((b, i) => (i < 8 ? null : b));
    expect(run(Array.from({ length: 5 }, () => stats(half)))).toHaveLength(1);
  });
});
