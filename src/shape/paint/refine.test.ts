import { expect, it } from 'vitest';
import type { Paint } from './paint';
import { evenFacings } from './facings';
import { refine } from './refine';
import { pointsOn, type Points, type Solid } from '../surface/surface';
import { layTiles } from './tiles';

const [SIDE, CELL, FINER, HALF] = [40, 0.05, 3, 0.62];
/** A cube with sharp edges in the middle of the grid. */
const solid: Solid = {
  grid: { side: SIDE, cell: CELL, origin: [-1, -1, -1], allowed: new Uint8Array(SIDE ** 3).fill(1) },
  distance: Float32Array.from({ length: SIDE ** 3 }, (_, i) => {
    const at = [i % SIDE, Math.floor(i / SIDE) % SIDE, Math.floor(i / SIDE / SIDE)].map((v) => Math.abs(-1 + (v + 0.5) * CELL) - HALF);
    return Math.max(-1, Math.min(1, Math.max(...at) / CELL / 4));
  }),
};
/** White, with a black stripe across the front. */
const print = ({ at }: Points, i: number) => (at[i * 3 + 2] > HALF - 0.01 && Math.abs(at[i * 3 + 1] - 0.1) < 0.08 ? 0 : 0.8);
const paintOf = (points: Points): Paint => ({ colour: Float32Array.from({ length: points.count * 3 }, (_, i) => print(points, Math.floor(i / 3))), filmed: new Uint8Array(points.count).fill(1) });

const points = pointsOn(solid, FINER);
const { top, under } = refine(solid, points, paintOf(points), FINER, paintOf);

it('lays small splats along print and edges, and large ones where it is plain', () => {
  const sizesAt = (x: number, y: number) => {
    const sizes: number[] = [];
    for (let i = 0; i < top.points.count; i++) if (top.points.at[i * 3 + 2] > HALF - 0.01 && Math.hypot(top.points.at[i * 3] - x, top.points.at[i * 3 + 1] - y) < 0.02) sizes.push(top.size[i]);
    return sizes;
  };
  expect(sizesAt(0, 0.18).every((size) => size === 0.5)).toBe(true);
  expect(sizesAt(0, -0.3).every((size) => size === 1.5)).toBe(true);
  expect(sizesAt(0, -0.3).length).toBeGreaterThan(0);
  // Something plain needs fewer than before, even with the small ones.
  expect(top.points.count + under.points.count).toBeLessThan(points.count * 2);
});

it('sees print on something dark as well as on something bright', () => {
  const dark = (points: Points): Paint => ({ ...paintOf(points), colour: paintOf(points).colour.map((v) => 0.06 + v * 0.05) });
  const { top } = refine(solid, points, dark(points), FINER, dark);
  let small = 0;
  for (let i = 0; i < top.points.count; i++) if (top.points.at[i * 3 + 2] > HALF - 0.01 && Math.hypot(top.points.at[i * 3], top.points.at[i * 3 + 1] - 0.18) < 0.02 && top.size[i] === 0.5) small++;
  expect(small).toBeGreaterThan(0);
});

it('keeps to about the most splats there may be, and gives the small ones to what differs most', () => {
  const most = Math.round((top.points.count + under.points.count) * 0.9);
  const less = refine(solid, points, paintOf(points), FINER, paintOf, most).top;
  const smallIn = (layer: typeof top, where: (i: number) => boolean) => {
    let count = 0;
    for (let i = 0; i < layer.points.count; i++) if (layer.size[i] === 0.5 && where(i)) count++;
    return count;
  };
  const nearPrint = (layer: typeof top) => (i: number) => layer.points.at[i * 3 + 2] > HALF - 0.01 && Math.abs(Math.abs(layer.points.at[i * 3 + 1] - 0.1) - 0.08) < 0.02 && Math.abs(layer.points.at[i * 3]) < 0.4;
  expect(less.points.count + under.points.count).toBeLessThan(most * 1.05);
  expect(smallIn(less, () => true)).toBeLessThan(smallIn(top, () => true));
  expect(smallIn(less, nearPrint(less))).toBe(smallIn(top, nearPrint(top)));
});

/** What the front of the cube shows, by place. The other sides are plain. */
const front = (shows: (x: number, y: number) => number) => (points: Points): Paint => ({ colour: Float32Array.from({ length: points.count * 3 }, (_, i) => (points.at[Math.floor(i / 3) * 3 + 2] > HALF - 0.01 ? shows(points.at[Math.floor(i / 3) * 3], points.at[Math.floor(i / 3) * 3 + 1]) : 0.5)), filmed: new Uint8Array(points.count).fill(1) });
const sizesOn = (layer: typeof top, where: (x: number, y: number) => boolean) => [...layer.size].filter((_, i) => layer.points.at[i * 3 + 2] > HALF - 0.01 && where(layer.points.at[i * 3], layer.points.at[i * 3 + 1]));

it('takes a gentle change of colour for plain, since large splats show it as well', () => {
  const gentle = front((x) => 0.5 + x * 0.5);
  const sizes = sizesOn(refine(solid, points, gentle(points), FINER, gentle).top, (x, y) => Math.max(Math.abs(x), Math.abs(y)) < 0.4);
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes.every((size) => size === 1.5)).toBe(true);
});

it('gives small print the small splats before a border, even if the border differs by more', () => {
  const dots = (x: number, y: number) => (Math.floor(x / 0.02) + Math.floor(y / 0.02)) & 1;
  const both = front((x, y) => (x < 0 ? 0.3 + 0.4 * dots(x, y) : y > 0.013 ? 0.25 : 0.75));
  const all = refine(solid, points, both(points), FINER, both);
  const short = refine(solid, points, both(points), FINER, both, Math.round((all.top.points.count + all.under.points.count) * 0.73)).top;
  const share = (sizes: number[]) => sizes.filter((size) => size === 0.5).length / sizes.length;
  expect(share(sizesOn(short, (x, y) => x > -0.45 && x < -0.1 && Math.abs(y) < 0.4))).toBeGreaterThan(0.9);
  expect(share(sizesOn(short, (x, y) => x > 0.1 && x < 0.45 && Math.abs(y - 0.013) < 0.02))).toBeLessThan(0.5);
});

it('lays large splats under print, but not near an edge, where they would stick out', () => {
  const sizes = (where: (x: number, y: number) => boolean) => [...under.size].filter((_, i) => under.points.at[i * 3 + 2] > HALF - 0.01 && where(under.points.at[i * 3], under.points.at[i * 3 + 1]));
  const onPrint = sizes((x, y) => Math.abs(x) < 0.4 && Math.abs(y - 0.1) < 0.1);
  const byTheEdge = sizes((x) => Math.abs(x) > HALF - 0.05);
  expect(onPrint.length).toBeGreaterThan(0);
  expect(onPrint.every((size) => size === 1.5)).toBe(true);
  expect(byTheEdge.length).toBeGreaterThan(0);
  expect(byTheEdge.every((size) => size === 1)).toBe(true);
});

it('covers the surface as before, without holes or doubles', () => {
  const area = (sizes: Float32Array) => sizes.reduce((sum, size) => sum + size ** 2, 0);
  expect(area(top.size) / points.count).toBeCloseTo(1, 1);
  expect(area(under.size) / points.count).toBeCloseTo(1, 1);
});

it('keeps the colours where they were', () => {
  // The two sides of a border may run into each other by one large splat.
  let wrong = 0;
  for (let i = 0; i < top.points.count; i++) if (Math.abs(top.colour[i * 3] - print(top.points, i)) > 0.05) wrong++;
  expect(wrong / top.points.count).toBeLessThan(0.02);
});

it('uses the colour around it where no picture shows the small ones', () => {
  const blind = refine(solid, points, paintOf(points), FINER, ({ count }) => ({ colour: new Float32Array(count * 3).fill(9), filmed: new Uint8Array(count) }));
  expect(Math.max(...blind.top.colour)).toBeLessThan(0.81);
});

it('says where the upper layer will be before the small ones are painted', () => {
  let told: Points | undefined;
  const { top: made } = refine(solid, points, paintOf(points), FINER, (fine, all) => {
    told = { count: all.count, at: all.at.slice(), facing: all.facing.slice() };
    return paintOf(fine);
  });
  expect(told).toEqual(made.points);
  expect(made).toEqual(top);
});

it('puts what lies under the surface after what lies on it', () => {
  const { splats } = layTiles(top, under, solid, CELL / FINER, [0, 1, 0], 1);
  expect(splats.count).toBe(top.points.count + under.points.count);
  expect(splats.opacity.findIndex((v) => v === 1)).toBe(top.points.count);
});

it('evens out dents in how a side faces, and leaves its edges alone', () => {
  const dented = points.facing.slice();
  for (let i = 0; i < points.count; i++) dented[i * 3] += 0.12 * Math.sin(points.at[i * 3 + 1] * 40);
  const roughness = (facing: Float32Array) => {
    let [sum, count] = [0, 0];
    for (let i = 0; i < points.count; i++) if (points.at[i * 3 + 2] > HALF - 0.01 && Math.max(Math.abs(points.at[i * 3]), Math.abs(points.at[i * 3 + 1])) < 0.4) {
      sum += facing[i * 3] ** 2;
      count++;
    }
    return Math.sqrt(sum / count);
  };
  const even = evenFacings(solid.grid, { ...points, facing: dented });
  expect(roughness(even)).toBeLessThan(roughness(dented) / 3);
  // Right up to the edge, the front still faces forwards and the side sideways.
  const clean = evenFacings(solid.grid, points);
  for (let i = 0; i < points.count; i++) {
    const sides = [0, 1, 2].filter((k) => Math.abs(points.at[i * 3 + k]) > HALF - 1.5 * CELL);
    if (sides.length === 1) expect(Math.abs(clean[i * 3 + sides[0]])).toBeGreaterThan(0.98);
  }
});

it('lets the facing change without jumps, which a reflection would show', () => {
  const MIDDLE = [0.013, -0.007, 0.021];
  const ball: Solid = { ...solid, distance: solid.distance.map((_, i) => Math.max(-1, Math.min(1, (Math.hypot(...[i % SIDE, Math.floor(i / SIDE) % SIDE, Math.floor(i / SIDE / SIDE)].map((v, k) => -1 + (v + 0.5) * CELL - MIDDLE[k])) - HALF) / CELL / 4))) };
  const dots = pointsOn(ball, FINER);
  for (let i = 0; i < dots.facing.length; i++) dots.facing[i] += 0.05 * Math.sin(dots.at[i] * 90);
  const even = evenFacings(ball.grid, dots);
  // Neighbours on a ball differ by as much as they lie apart. What is more than that is a jump.
  let worst = 0;
  for (let i = 0; i < dots.count; i += 7) {
    for (let j = i + 1; j < Math.min(dots.count, i + 40); j++) {
      const apart = Math.hypot(...[0, 1, 2].map((k) => dots.at[i * 3 + k] - dots.at[j * 3 + k]));
      if (apart > 1.2 * (CELL / FINER)) continue;
      worst = Math.max(worst, Math.hypot(...[0, 1, 2].map((k) => even[i * 3 + k] - even[j * 3 + k])) - apart / HALF);
    }
  }
  expect((worst * 180) / Math.PI).toBeLessThan(1.5);
});
