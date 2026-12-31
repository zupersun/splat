import { expect, it } from 'vitest';
import { endBehind } from './back';
import type { Grid } from '../grid';
import { pointsOn, type Solid } from '../surface/surface';
import { ring } from '../testBox';
import type { Vec3 } from '../vec';

const SIDE = 40;
const grid: Grid = { side: SIDE, cell: 0.05, origin: [-1, -1, -1] as Vec3, allowed: new Uint8Array() };
/** A bar from z = -0.8 to 0.8, of which only what lies in front of z = 0.2 was filmed. */
function bar() {
  const solid: Solid = { grid, distance: new Float32Array(SIDE ** 3) };
  for (let i = 0; i < SIDE ** 3; i++) {
    const [x, y, z] = [i % SIDE, Math.floor(i / SIDE) % SIDE, Math.floor(i / SIDE / SIDE)].map((v) => Math.abs(-1 + (v + 0.5) * 0.05));
    solid.distance[i] = Math.max(-1, Math.min(1, Math.max(x - 0.4, y - 0.4, z - 0.8) * 5));
  }
  const points = pointsOn(solid, 1);
  const filmed = Uint8Array.from({ length: points.count }, (_, i) => (points.at[i * 3 + 2] > 0.2 ? 1 : 0));
  return { solid, points, paint: { colour: new Float32Array(points.count * 3).fill(0.5), filmed } };
}
const lowest = (at: Float32Array) => Math.min(...Array.from({ length: at.length / 3 }, (_, i) => at[i * 3 + 2]));

it('ends something filmed only from the front behind the last place that was filmed', () => {
  const { solid, points, paint } = bar();
  const out = endBehind(solid, points, paint, ring(12, 0.5, -50, 50), { centre: [0, 0, 0], up: [0, 1, 0] }, 1);
  expect(lowest(points.at)).toBeCloseTo(-0.8);
  // A thin wall is left.
  expect(lowest(out.points.at)).toBeGreaterThan(0.05);
  expect(lowest(out.points.at)).toBeLessThan(0.15);
  // What was filmed keeps its colour, and the back is there but nobody filmed it.
  expect(out.paint.filmed.reduce((a, b) => a + b)).toBe(paint.filmed.reduce((a, b) => a + b));
  const back = Array.from({ length: out.points.count }, (_, i) => i).filter((i) => out.points.facing[i * 3 + 2] < -0.9);
  expect(back.length).toBeGreaterThan(200);
  expect(back.some((i) => out.paint.filmed[i])).toBe(false);
});

it('leaves something alone that was filmed along half a circle or all around', () => {
  for (const cameras of [ring(12, 0.5, -90, 90), ring(12, 0.5)]) {
    const { solid, points, paint } = bar();
    expect(endBehind(solid, points, paint, cameras, { centre: [0, 0, 0], up: [0, 1, 0] }, 1).points).toBe(points);
  }
});
