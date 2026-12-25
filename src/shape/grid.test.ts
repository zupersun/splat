import { expect, it } from 'vitest';
import { carve } from './grid';
import { ring, shoot } from './testBox';
import type { Vec3 } from './vec';

const HALF: Vec3 = [0.4, 0.25, 0.3];
const place = { centre: [0, 0, 0] as Vec3, reach: 0.8, up: [0, -1, 0] as Vec3, floor: null };
const cameras = [...ring(7, -0.8), ...ring(3, -2.2)];
const size = (wrong: number[], among = cameras) =>
  carve(among.map((camera, i) => shoot(HALF, camera, camera, i, { wrong: wrong.includes(i) })), place, 48).allowed.reduce((a, b) => a + b, 0);

it('keeps the object as tight as the outlines say when they are all right', () => {
  const box = (8 * HALF[0] * HALF[1] * HALF[2]) / (1.6 / 48) ** 3;
  expect(size([])).toBeLessThan(box * 1.35);
});

it('excuses one outline that would cut away most of the object', () => {
  const without = size([], cameras.filter((_, i) => i !== 4));
  expect(size([4])).toBeGreaterThan(without * 0.95);
  expect(size([4])).toBeLessThan(without * 1.05);
});
