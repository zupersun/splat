import { expect, it } from 'vitest';
import { cameraEye, front, placesOn, summarise } from './page/holes.js';

/** A tube standing up, closed at both ends, as triangles or as splats. `radiusAt` may make it narrower somewhere. */
const N = 72, H = 0.1;
function tube(radiusAt = () => 0.04) {
  const ring = (a, y) => { const r = radiusAt(a % N, y); return [r * Math.cos((a / N) * 2 * Math.PI), y, r * Math.sin((a / N) * 2 * Math.PI)]; };
  const triangles = [];
  for (let a = 0; a < N; a++) {
    for (let k = 0; k < 40; k++) {
      const [y0, y1] = [(k / 40 - 0.5) * H, ((k + 1) / 40 - 0.5) * H], [p, q, r, s] = [ring(a, y0), ring(a + 1, y0), ring(a, y1), ring(a + 1, y1)];
      triangles.push(...p, ...r, ...q, ...q, ...r, ...s);
    }
    for (const y of [-H / 2, H / 2]) triangles.push(0, y, 0, ...ring(a, y), ...ring(a + 1, y));
  }
  return Float32Array.from(triangles);
}
const truth = tube();
/** Cameras all around, a little from above, that look at the middle. */
const cameras = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * 2 * Math.PI, e = 0.4, ahead = [-Math.sin(a) * Math.cos(e), -Math.sin(e), -Math.cos(a) * Math.cos(e)];
  const right = [Math.cos(a), 0, -Math.sin(a)], down = [ahead[1] * right[2] - ahead[2] * right[1], ahead[2] * right[0] - ahead[0] * right[2], ahead[0] * right[1] - ahead[1] * right[0]];
  return { R: [...right, ...down, ...ahead], t: [0, 0, 0.4], f: 1600 };
});
/** Fewer places than the bench looks at, for speed. */
const FEW = 6000;
const places = placesOn(truth, cameras, FEW);
/** Splats on another tube, as close together as the app lays them, and a second layer under them. */
function splatsOn(triangles, leaveOut = () => false) {
  const { at, facing } = placesOn(triangles, []), out = { at: [], facing: [] };
  at.forEach((p, i) => {
    if (leaveOut(p)) return;
    const [x, y, z] = facing[i], level = Math.hypot(x, z) || 1, along = Math.abs(y) > 0.9 ? [1, 0, 0] : [z / level, 0, -x / level];
    const up = [y * along[2] - z * along[1], z * along[0] - x * along[2], x * along[1] - y * along[0]];
    for (const a of [-0.0004, 0, 0.0004]) for (const b of [-0.0004, 0, 0.0004]) for (const sink of [0, 0.0008]) {
      out.at.push(...p.map((v, k) => v + a * along[k] + b * up[k] - sink * facing[i][k]));
      out.facing.push(...facing[i]);
    }
  });
  return out;
}
const measure = (splats) => summarise(places, splats);

it('finds nothing wrong with the true surface, and knows what was not filmed', () => {
  const { dented, holes, swollen, filled, open } = measure(splatsOn(truth));
  for (const share of [dented, holes, swollen, filled, open]) expect(share).toBeLessThan(0.002);
  const under = places.filmed.filter((_, i) => places.facing[i][1] < -0.9);
  expect(under.length).toBeGreaterThan(50);
  expect(under.some(Boolean)).toBe(false);
});

it('measures how much of the surface is dented, though the outline is the same', () => {
  // A twelfth of the way around, half as high as the tube: 4% of its side.
  const isIn = (a, y) => a >= 6 && a < 12 && Math.abs(y) < H / 4;
  const dent = measure(splatsOn(tube((a, y) => (isIn(a, y) ? 0.037 : 0.04))));
  expect(dent.dented).toBeGreaterThan(0.02);
  expect(dent.dented).toBeLessThan(0.045);
  expect(dent.holes).toBeLessThan(0.002);
  expect(dent.deepest).toBeCloseTo(0.03, 2);
  expect(measure(splatsOn(tube((a, y) => (isIn(a, y) ? 0.02 : 0.04)))).holes).toBeGreaterThan(0.02);
});

it('tells a hollow that was filled up from a hole', () => {
  // Without its lid the tube is a cup, here with a wall 4 mm thick. The result still has the lid.
  const open = (tri) => tri.filter((_, i) => { const t = i - (i % 9); return !(tri[t + 1] > 0.049 && tri[t + 4] > 0.049 && tri[t + 7] > 0.049); });
  const cup = Float32Array.from([...open(truth), ...open(tube(() => 0.036))]);
  const { filled, holes } = summarise(placesOn(cup, cameras, FEW), splatsOn(truth));
  expect(filled).toBeGreaterThan(0.05);
  expect(holes).toBeLessThan(0.02);
});

it('sees an opening and a swelling', () => {
  expect(measure(splatsOn(truth, ([x, y]) => x > 0.03 && Math.abs(y) < 0.02)).open).toBeGreaterThan(0.03);
  expect(measure(splatsOn(tube((_, y) => (y > 0 ? 0.042 : 0.04)))).swollen).toBeGreaterThan(0.25);
});

it('measures the true depth in the middle of a large slanted triangle', () => {
  // On the plane z = x, seen from 0.4 away. Straight ahead it is 0.4 deep, though its near corners are far closer than its far one.
  const depth = front(Float32Array.from([-0.1, -0.1, -0.1, -0.1, 0.1, -0.1, 0.2, 0, 0.2]), cameraEye({ R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0.4], f: 1600 }, 0.3));
  const middle = Math.sqrt(depth.length) / 2;
  // Half a pixel is a millimetre here. Without perspective it came out as 0.45.
  expect(Math.abs(depth[middle * 2 * middle + middle] - 0.4)).toBeLessThan(0.003);
});
