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
      Array.from({ length: 50 }, (_, i) => picker.add(stats(turning), i * STEP, undefined, 1, place).keep).filter(Boolean).length;
    expect(keep({ x: 0.5, y: 0.75 })).toBeGreaterThanOrEqual(3);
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
