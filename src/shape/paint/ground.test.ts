import { describe, expect, test } from 'vitest';
import { withoutGround } from './ground';
import type { View } from '../shot';
import type { Vec3 } from '../vec';

const SIZE = 60;
const UPRIGHT: Vec3 = [0, -1, 0];
const [DOWN, UP, SIDE] = [2, 3, 0]; // y, -y and x, with y down as cameras have it.

/** An object in the middle, on ground of one colour. */
function viewOn(ground: Vec3, beside = 0): View {
  const rgb = new Uint8ClampedArray(SIZE * SIZE * 3);
  const outline = new Uint8Array(SIZE * SIZE).fill(beside);
  for (let q = 0; q < SIZE * SIZE; q++) {
    const inside = Math.abs((q % SIZE) - SIZE / 2) < 15 && Math.abs(Math.floor(q / SIZE) - SIZE / 2) < 15;
    if (inside) outline[q] = 255;
    rgb.set(inside ? [255, 255, 255] : ground, q * 3);
  }
  return { size: SIZE, rgb, outline, camera: { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 5], f: 60, cx: 30, cy: 30 } } as View;
}
const on = (light: Float32Array, side: number) => [...light.subarray(side * 3, side * 3 + 3)];

describe('withoutGround', () => {
  test('takes the yellow of a wooden desk out of the sides, more so where they face it', () => {
    const light = withoutGround(viewOn([165, 125, 90]), UPRIGHT);
    const [red, green, blue] = on(light, SIDE);
    expect(red).toBeLessThan(green);
    expect(blue).toBeGreaterThan(green);
    expect(on(light, DOWN)[2]).toBeGreaterThan(blue);
  });

  test('leaves what faces up as it was filmed', () => {
    for (const change of on(withoutGround(viewOn([165, 125, 90]), UPRIGHT), UP)) expect(change).toBeCloseTo(0, 5);
  });

  test('keeps the brightness', () => {
    const [red, green, blue] = on(withoutGround(viewOn([165, 125, 90]), UPRIGHT), SIDE);
    expect(0.3 * red + 0.6 * green + 0.1 * blue).toBeCloseTo(0, 5);
  });

  test('changes nothing on a white, a grey or a black table', () => {
    for (const grey of [250, 120, 5]) for (const change of withoutGround(viewOn([grey, grey, grey]), UPRIGHT)) expect(change).toBeCloseTo(0, 5);
  });

  test('hardly changes anything on a dark brown one, which sends little light back', () => {
    const [red, , blue] = on(withoutGround(viewOn([45, 34, 25]), UPRIGHT), SIDE);
    expect(blue - red).toBeLessThan(0.06);
  });

  test('changes nothing when the ground is not in the picture', () => {
    expect([...withoutGround(viewOn([165, 125, 90], 128), UPRIGHT)].every((change) => change === 0)).toBe(true);
  });

  test('knows where up is when the phone has no motion sensor', () => {
    const light = withoutGround(viewOn([165, 125, 90]));
    expect(on(light, DOWN)[2]).toBeGreaterThan(on(light, UP)[2]);
  });
});
