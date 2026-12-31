import { expect, it } from 'vitest';
import { disagreement, median } from './agreement';
import { distanceToOutline } from '../grid';
import { viewOf } from '../shot';
import { ring, shoot, trueDepths } from '../testBox';
import type { Vec3 } from '../vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
const maps = trueDepths(HALF, [...ring(12, 0.6), ...ring(8, 2, 10)].map((camera, i) => viewOf(shoot(HALF, camera, camera, i), 96)));
const views = maps.map((m) => m.view);
const edges = views.map(distanceToOutline);
const right = maps.map((m) => m.depth);

it('finds next to nothing between depths that are right', () => {
  expect(disagreement(right, views, edges, 0.7, false)).toBeLessThan(0.005);
});

it('finds more the more they are off, though each picture is smooth', () => {
  const bent = (by: number) => right.map((depth, i) => depth.map((d, q) => (d ? d + by * Math.sin(i * 2.4 + q / 400) : 0)));
  const [little, much] = [bent(0.02), bent(0.08)].map((depths) => disagreement(depths, views, edges, 0.7, false));
  expect(little).toBeGreaterThan(0.01);
  expect(much).toBeGreaterThan(2 * little);
});

it('overlooks that whole pictures are nearer or farther, where that is allowed', () => {
  const shifted = right.map((depth, i) => depth.map((d) => (d ? d + 0.05 * Math.sin(i * 2.4) : 0)));
  expect(disagreement(shifted, views, edges, 0.7, false)).toBeGreaterThan(0.02);
  expect(disagreement(shifted, views, edges, 0.7, true)).toBeLessThan(0.01);
});

it('says nothing about too few spots', () => {
  expect(disagreement(right.slice(0, 1), views.slice(0, 1), edges.slice(0, 1), 0.7, false)).toBe(Infinity);
});

it('finds the same middle as sorting does', () => {
  for (let n = 1; n < 200; n++) {
    const list = Float64Array.from({ length: n }, (_, i) => (n % 3 ? Math.sin(i * 37.7 + n) : Math.round(3 * Math.sin(i * 37.7 + n))));
    expect(median(list.slice())).toBe(list.slice().sort()[n >> 1]);
  }
});
