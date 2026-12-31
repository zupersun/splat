import { expect, it } from 'vitest';
import { carve, distanceToOutline } from '../grid';
import { placeOf } from '../place';
import { viewOf } from '../shot';
import { smoothShape } from './smoothShape';
import { ring, shoot, trueDepths } from '../testBox';
import type { Vec3 } from '../vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];

/** The shape of a box filmed all around, when so many of the pictures show contrast on it, and where it is asked about. */
function shapeOf(pictures: (i: number) => boolean) {
  const shots = [...ring(16, 0.6), ...ring(8, 2, 10)].map((camera, i) => shoot(HALF, camera, camera, i));
  const place = placeOf(shots, []);
  const views = shots.map((shot) => viewOf(shot, 96));
  const grid = carve(shots, place, 64);
  const { distance, print } = smoothShape(trueDepths(HALF, views), views.map(({ size }, i) => new Float32Array(size * size).fill(pictures(i) ? 1 : 0.15)), views.map(distanceToOutline), grid);
  const at = (p: Vec3) => {
    const [a, b, c] = p.map((v, k) => Math.floor((v - grid.origin[k]) / grid.cell));
    return (c * grid.side + b) * grid.side + a;
  };
  return { distance: (p: Vec3) => distance[at(p)] * grid.cell, print: (p: Vec3) => print[at(p)] };
}

it('knows where print is, and follows it', () => {
  const { distance, print } = shapeOf(() => true);
  expect(print([0, 0, 0.2])).toBeGreaterThan(0.5);
  expect(distance([0, 0, 0.12])).toBeCloseTo(-0.08, 1);
  expect(distance([0, 0, 0.28])).toBeCloseTo(0.08, 1);
});

it('finds the shape from the outlines alone', () => {
  const { distance, print } = shapeOf(() => false);
  expect(print([0, 0, 0.2])).toBe(0);
  for (const p of [[0, 0, 0], [0.4, 0, 0], [0, 0.2, 0], [0, 0, 0.15]] as Vec3[]) expect(distance(p)).toBeLessThan(0);
  for (const p of [[0.56, 0, 0], [0, 0.36, 0], [0, 0, 0.27]] as Vec3[]) expect(distance(p)).toBeGreaterThan(0);
});

it('does not take for print what only some pictures show, because that is a highlight', () => {
  expect(shapeOf((i) => i % 2 === 0).print([0, 0, 0.2])).toBe(0);
});
