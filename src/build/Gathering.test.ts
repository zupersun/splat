import { expect, it } from 'vitest';
import { fitted } from './Gathering';

const at = (all: Float32Array, i: number) => [...all.subarray(i * 9, i * 9 + 3)];
/** Two ends of something 4 high, far from the origin, each with its way out along itself. */
const pole = (up: [number, number, number], middle = [10, 20, 30]) => ({
  up,
  points: new Float32Array([1, -1].flatMap((end) => [...up.map((v, k) => middle[k] + 2 * end * v), ...up.map((v) => end * v), 0.1, 0.2, 0.3])),
});

it('stands the shape upright, around its middle and always as large', () => {
  const slanted = Math.SQRT1_2;
  for (const up of [[0, 1, 0], [0, -1, 0], [0, 0, 1], [1, 0, 0], [slanted, 0, -slanted]] as [number, number, number][]) {
    const all = fitted(pole(up), 2);
    [0, 1.6, 0].forEach((v, k) => expect(at(all, 0)[k], String(up)).toBeCloseTo(v, 5));
    [0, -1.6, 0].forEach((v, k) => expect(at(all, 1)[k], String(up)).toBeCloseTo(v, 5));
    [0, 1, 0].forEach((v, k) => expect(all[3 + k]).toBeCloseTo(v, 5));
    [0.1, 0.2, 0.3].forEach((v, k) => expect(all[6 + k]).toBeCloseTo(v, 5));
  }
});

it('has a place for every dot, however many points there are', () => {
  const all = fitted(pole([0, 1, 0]), 5);
  expect(all).toHaveLength(45);
  expect(at(all, 4)).toEqual(at(all, 0));
  const many = { up: [0, 1, 0] as [number, number, number], points: new Float32Array(9 * 1000).map((_, i) => (i % 9 === 1 ? Math.floor(i / 9) : 0)) };
  const some = fitted(many, 10);
  // From one end to the other, not only the first ones.
  expect(some[1]).toBeCloseTo(-1.6);
  expect(some[9 * 9 + 1]).toBeCloseTo(1.6);
  expect(fitted({ up: [0, 1, 0], points: new Float32Array() }, 3)).toEqual(new Float32Array(27));
});
