import { p3pBearings } from 'splat.js/geometry';
import { expect, it } from 'vitest';
import { standsFor } from './threePoints';
import { dice, normalize, type Vec3 } from '../vec';

it('gives the same places as Splat.js, to the last bit', () => {
  const random = dice(3);
  const somewhere = (): Vec3 => [random() - 0.5, random() - 0.5, random() - 0.5];
  let found = 0;
  for (let i = 0; i < 3000; i++) {
    const points = [somewhere(), somewhere(), somewhere()];
    // Half of them can be explained exactly, the others may not.
    const ways = points.map((p) => normalize(i % 2 ? [p[0], p[1], p[2] + 2] : [random() - 0.5, random() - 0.5, 1]));
    const stands = standsFor(points, ways);
    expect(stands).toEqual(p3pBearings(points, ways));
    found += stands.length;
  }
  expect(found).toBeGreaterThan(3000);
});

it('finds nothing for points in line', () => {
  expect(standsFor([[0, 0, 0], [1, 0, 0], [2, 0, 0]], [[0, 0, 1], [0.6, 0, 0.8], [0.8, 0, 0.6]])).toEqual([]);
});
