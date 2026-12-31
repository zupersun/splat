import { expect, it } from 'vitest';
import { ROUGH_POINTS, roughOf } from './rough';
import type { Vec3 } from '../vec';

/** A plate of `side` by `side` points at height 2, where z is up. Its right half was never filmed. */
function plate(side: number) {
  const count = side * side;
  const [at, facing, colour] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3)];
  const filmed = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const [x, y] = [(i % side) / side, Math.floor(i / side) / side];
    at.set([x, y, 2], i * 3);
    facing.set([0, 0, 1], i * 3);
    colour.set([x, y, 0.5], i * 3);
    filmed[i] = Number(x < 0.5);
  }
  return { points: { count, at, facing }, paint: { colour, filmed } };
}
const UP: Vec3 = [0, 0, 1];
const rows = (points: Float32Array) => Array.from({ length: points.length / 9 }, (_, i) => [...points.subarray(i * 9, i * 9 + 9)]);

it('gives so many points of what was filmed, spread evenly', () => {
  const all = rows(roughOf(plate(200), UP).points);
  expect(all).toHaveLength(ROUGH_POINTS);
  const quarters = [0, 0, 0, 0];
  for (const [, , , , , , x, y] of all) quarters[Number(x >= 0.25) + 2 * Number(y >= 0.5)]++;
  expect(all.every((row) => row[6] < 0.5)).toBe(true);
  for (const some of quarters) expect(some).toBeGreaterThan(ROUGH_POINTS / 5);
});

it('stands upright, as in the finished file, with each colour where it belongs', () => {
  const { points, up } = roughOf(plate(20), UP);
  expect(up).toEqual([0, 1, 0]);
  // Fewer than asked for, so each of them once.
  expect(rows(points)).toHaveLength(200);
  for (const [, height, , nx, ny, nz, , , blue] of rows(points)) {
    expect(height).toBeCloseTo(2);
    expect([nx, ny, nz].map((v) => Math.round(v * 1000) / 1000 + 0)).toEqual([0, 1, 0]);
    expect(blue).toBeCloseTo(0.5);
  }
});
