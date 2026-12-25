import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ZOOM_MIN } from './framing';
import { IDLE_AFTER, ObjectMotion } from './objectMotion';

const FRAME = 1 / 60;
const upright = () => new Quaternion();
const up = (motion: ObjectMotion) => new Vector3(0, 1, 0).applyQuaternion(motion.orientation);
const front = (motion: ObjectMotion) => new Vector3(0, 0, 1).applyQuaternion(motion.orientation);

function run(motion: ObjectMotion, seconds: number) {
  for (let t = 0; t < seconds; t += FRAME) motion.step(FRAME);
}

/** Drags in small moves, as a finger does, at 60 moves a second. */
function drag(motion: ObjectMotion, x: number, y: number, moves = 20) {
  motion.grab();
  for (let i = 0; i < moves; i++) {
    motion.turn(x / moves, y / moves);
    motion.step(FRAME);
  }
}

describe('turning with a finger', () => {
  it('follows the finger: dragging right brings the left side round to the front', () => {
    const motion = new ObjectMotion(upright());
    drag(motion, 0.5, 0);
    expect(front(motion).x).toBeCloseTo(Math.sin(0.5));
    // A level drag leaves an upright object upright.
    expect(up(motion).y).toBeCloseTo(1);
  });

  it('dragging down tips the top towards the viewer', () => {
    const motion = new ObjectMotion(upright());
    drag(motion, 0, 0.5);
    expect(up(motion).z).toBeCloseTo(Math.sin(0.5));
  });

  it('has no poles: it goes over the top, upside down and all the way round', () => {
    const motion = new ObjectMotion(upright());
    drag(motion, 0, Math.PI);
    expect(up(motion).y).toBeCloseTo(-1);
    drag(motion, 0, Math.PI);
    expect(up(motion).y).toBeCloseTo(1);
  });

  it('turns the same way on screen when upside down', () => {
    const motion = new ObjectMotion(upright());
    drag(motion, 0, Math.PI);
    const before = front(motion);
    drag(motion, 0.3, 0);
    const after = front(motion);
    expect(before.z).toBeCloseTo(-1);
    // The back of the object now, so its far side moves left while the near side moves right.
    expect(after.x).toBeCloseTo(-Math.sin(0.3));
  });

  it('stays a clean rotation after thousands of moves', () => {
    const motion = new ObjectMotion(upright());
    motion.grab();
    for (let i = 0; i < 20_000; i++) motion.turn(0.013, 0.007, 0.002);
    expect(motion.orientation.length()).toBeCloseTo(1, 6);
  });
});

describe('letting go', () => {
  it('keeps turning the same way, then comes to rest', () => {
    const motion = new ObjectMotion(upright());
    drag(motion, 0.6, 0);
    const released = front(motion).x;
    motion.release();
    run(motion, 0.1);
    expect(front(motion).x).toBeGreaterThan(released);
    run(motion, 5);
    const rested = motion.orientation.clone();
    run(motion, 1);
    expect(motion.orientation.angleTo(rested)).toBe(0);
  });

  it('does not fly off when the finger stopped before lifting', () => {
    const motion = new ObjectMotion(upright());
    drag(motion, 0.6, 0);
    run(motion, 0.2);
    motion.release();
    const held = motion.orientation.clone();
    run(motion, 1);
    expect(motion.orientation.angleTo(held)).toBeCloseTo(0);
  });

  it('stops dead when touched again', () => {
    const motion = new ObjectMotion(upright());
    drag(motion, 0.6, 0);
    motion.release();
    motion.step(FRAME);
    motion.grab();
    const held = motion.orientation.clone();
    run(motion, 1);
    expect(motion.orientation.angleTo(held)).toBe(0);
  });

  it('a wild flick is held to a speed the eye can follow', () => {
    const motion = new ObjectMotion(upright());
    drag(motion, 50, 0, 5);
    motion.release();
    const before = motion.orientation.clone();
    motion.step(FRAME);
    expect(motion.orientation.angleTo(before)).toBeLessThan(0.25);
  });
});

describe('idle turn', () => {
  it('turns slowly from the start, staying upright', () => {
    const motion = new ObjectMotion(upright());
    run(motion, 3);
    expect(front(motion).x).toBeGreaterThan(0.2);
    expect(up(motion).y).toBeCloseTo(1);
  });

  it('stops at a touch and comes back after a quiet while', () => {
    const motion = new ObjectMotion(upright());
    motion.grab();
    motion.release();
    run(motion, IDLE_AFTER - 0.5);
    expect(motion.orientation.angleTo(upright())).toBe(0);
    run(motion, 4);
    expect(motion.orientation.angleTo(upright())).toBeGreaterThan(0.1);
  });

  it('never starts under a resting finger', () => {
    const motion = new ObjectMotion(upright());
    motion.grab();
    run(motion, IDLE_AFTER * 2);
    expect(motion.orientation.angleTo(upright())).toBe(0);
  });
});

describe('going back to the start', () => {
  it('returns to the starting side and size, smoothly', () => {
    const start = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1);
    const motion = new ObjectMotion(start);
    drag(motion, 1, 2);
    motion.release();
    motion.zoomBy(0.5);
    motion.goBack();
    const before = motion.orientation.clone();
    motion.step(FRAME);
    expect(motion.orientation.angleTo(before)).toBeLessThan(0.1);
    run(motion, 1.5);
    expect(motion.orientation.angleTo(start)).toBeCloseTo(0);
    expect(motion.zoom).toBeCloseTo(1);
  });

  it('gives way to a finger', () => {
    const motion = new ObjectMotion(upright());
    drag(motion, 0, 2);
    motion.release();
    motion.goBack();
    run(motion, 0.2);
    motion.grab();
    const held = motion.orientation.clone();
    run(motion, 1);
    expect(motion.orientation.angleTo(held)).toBeCloseTo(0);
  });
});

describe('two fingers', () => {
  it('twisting turns the object flat against the screen', () => {
    const motion = new ObjectMotion(upright());
    motion.grab();
    motion.turn(0, 0, 0.4);
    expect(front(motion).z).toBeCloseTo(1);
    expect(up(motion).x).toBeCloseTo(-Math.sin(0.4));
  });

  it('pinching moves in and out within limits', () => {
    const motion = new ObjectMotion(upright());
    motion.zoomBy(0.8);
    run(motion, 1);
    expect(motion.zoom).toBeCloseTo(0.8);
    motion.zoomBy(0.001);
    run(motion, 1);
    expect(motion.zoom).toBeCloseTo(ZOOM_MIN);
    // Pushing past the limit is not saved up.
    motion.zoomBy(1.5);
    run(motion, 1);
    expect(motion.zoom).toBeCloseTo(ZOOM_MIN * 1.5);
  });
});

describe('keys', () => {
  it('a push glides by the asked angle', () => {
    const motion = new ObjectMotion(upright());
    motion.push(0.3, 0);
    run(motion, 5);
    expect(front(motion).x).toBeCloseTo(Math.sin(0.3), 1);
  });
});

describe('reduced motion', () => {
  it('moves only when asked to, and at once', () => {
    const motion = new ObjectMotion(upright(), true);
    run(motion, IDLE_AFTER * 2);
    expect(motion.orientation.angleTo(upright())).toBe(0);
    motion.push(0.3, 0);
    expect(front(motion).x).toBeCloseTo(Math.sin(0.3));
    drag(motion, 0.6, 0);
    motion.release();
    const released = motion.orientation.clone();
    run(motion, 1);
    expect(motion.orientation.angleTo(released)).toBe(0);
    motion.goBack();
    motion.step(FRAME);
    expect(motion.orientation.angleTo(upright())).toBeCloseTo(0);
  });
});
