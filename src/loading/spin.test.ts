import { describe, expect, it } from 'vitest';
import { rotate, Spin } from './spin';
import type { Vector } from './splats';

const FRAME = 1 / 60;
const run = (spin: Spin, seconds: number) => {
  for (let t = 0; t < seconds; t += FRAME) spin.step(FRAME);
};
const flick = (spin: Spin, right: number, down: number) => {
  spin.grab();
  for (let i = 0; i < 5; i++) {
    spin.drag(right / 5, down / 5);
    spin.step(FRAME);
  }
  spin.release();
};
const up = (spin: Spin) => rotate(spin.rotation, [0, 1, 0]);
const near = (a: Vector, b: Vector, digits = 2) => a.forEach((value, i) => expect(value).toBeCloseTo(b[i]!, digits));

describe('Spin', () => {
  it('turns by itself, about its own upright', () => {
    const spin = new Spin();
    const [front, top] = [rotate(spin.rotation, [0, 0, 1]), up(spin)];
    run(spin, 5);
    near(up(spin), top);
    expect(rotate(spin.rotation, [0, 0, 1])[0]).toBeGreaterThan(front[0] + 0.3);
  });

  it('follows the finger: the near side moves right and down with it', () => {
    const spin = new Spin();
    const start = rotate(spin.rotation, [0, 0, 1]);
    spin.grab();
    spin.drag(0.3, 0);
    expect(rotate(spin.rotation, [0, 0, 1])[0]).toBeGreaterThan(start[0]);
    const before = up(spin)[2];
    spin.drag(0, 0.3);
    expect(up(spin)[2]).toBeGreaterThan(before);
  });

  it('stands still while it is held', () => {
    const spin = new Spin();
    spin.grab();
    const held = up(spin);
    const front = rotate(spin.rotation, [0, 0, 1]);
    run(spin, 1);
    near(up(spin), held, 6);
    near(rotate(spin.rotation, [0, 0, 1]), front, 6);
  });

  it('keeps going after a flick, faster than by itself, and calms down again', () => {
    const spin = new Spin();
    run(spin, 1);
    const calm = spin.speed;
    flick(spin, 0.8, 0);
    expect(spin.speed).toBeGreaterThan(calm * 4);
    run(spin, 6);
    expect(spin.speed).toBeCloseTo(calm, 1);
  });

  it('rights itself after any flick, also one that leaves it upside down', () => {
    const top = up(new Spin());
    for (const down of [-3.1, -1, 1.5, Math.PI, 5]) {
      const spin = new Spin();
      flick(spin, 0.2, down);
      run(spin, 14);
      near(up(spin), top, 1);
    }
  });

  it('only moves when asked to for people who want less motion', () => {
    const spin = new Spin(true);
    const front = rotate(spin.rotation, [0, 0, 1]);
    run(spin, 3);
    near(rotate(spin.rotation, [0, 0, 1]), front, 6);
    flick(spin, 0.5, 0);
    const left = rotate(spin.rotation, [0, 0, 1]);
    run(spin, 3);
    near(rotate(spin.rotation, [0, 0, 1]), left, 6);
  });

  it('shows the front of the next object, unless somebody holds it', () => {
    const spin = new Spin();
    const front = rotate(spin.rotation, [0, 0, 1]);
    flick(spin, 0.5, 0);
    run(spin, 1);
    const turned = rotate(spin.rotation, [0, 0, 1]);
    spin.grab();
    spin.startAgain();
    near(rotate(spin.rotation, [0, 0, 1]), turned, 6);
    spin.release();
    spin.startAgain();
    near(rotate(spin.rotation, [0, 0, 1]), front, 6);
  });

  it('goes as far on a slow phone as on a fast one', () => {
    const [fast, slow] = [new Spin(), new Spin()];
    for (let i = 0; i < 120; i++) fast.step(1 / 60);
    for (let i = 0; i < 40; i++) slow.step(1 / 20);
    near(rotate(fast.rotation, [0, 0, 1]), rotate(slow.rotation, [0, 0, 1]));
  });
});
