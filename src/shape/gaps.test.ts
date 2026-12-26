import { expect, it } from 'vitest';
import { fillGaps } from './gaps';

/** An upright square sheet of points one step apart. Only its left side was filmed, and is red. */
function sheet(side: number, filmed: number) {
  const count = side * side;
  const points = { count, at: new Float32Array(count * 3), facing: new Float32Array(count * 3) };
  const paint = { colour: new Float32Array(count * 3), filmed: new Uint8Array(count) };
  for (let i = 0; i < count; i++) {
    points.at.set([i % side, Math.floor(i / side), 0], i * 3);
    points.facing.set([0, 0, 1], i * 3);
    if (i % side < filmed) {
      paint.filmed[i] = 1;
      paint.colour.set([1, 0, 0], i * 3);
    }
  }
  return { points, paint };
}

it('fills a small gap with the colour beside it', () => {
  const { points, paint } = sheet(30, 29);
  expect(fillGaps(points, paint, { up: [0, 1, 0] }, 1)).toBe(0);
  expect(paint.colour[29 * 3 + 0]).toBeCloseTo(1);
  expect(paint.colour[29 * 3 + 1]).toBeCloseTo(0);
});

it('closes a side that nobody filmed with one calm colour that the rest fades into, without taking minutes over it', () => {
  const { points, paint } = sheet(450, 3);
  const started = performance.now();
  expect(fillGaps(points, paint, { up: [0, 1, 0] }, 1)).toBeGreaterThan(0.9);
  expect(performance.now() - started).toBeLessThan(3000);
  const at = (x: number, y = 200) => Array.from(paint.colour.subarray((y * 450 + x) * 3, (y * 450 + x) * 3 + 3));
  const red = [4, 10, 16, 22, 100].map((x) => at(x)[0]);
  expect(red[0]).toBeGreaterThan(0.9);
  for (let k = 1; k < red.length; k++) expect(red[k]).toBeLessThan(red[k - 1]);
  // Muted, but still a colour of the object, and the same all over.
  const [r, g] = at(100);
  expect(r).toBeLessThan(0.5);
  expect(r).toBeGreaterThan(g);
  expect(at(449, 10)).toEqual(at(100));
});

/** A drum with a flat bottom and a round rim. Its top and side were filmed, and in places a bit of the rim. */
function drum() {
  const [at, facing, filmed]: number[][] = [[], [], []];
  const add = (r: number, y: number, a: number, down: number, seen: boolean) => {
    at.push(r * Math.cos(a), y, r * Math.sin(a));
    const out = Math.sqrt(1 - down * down);
    facing.push(out * Math.cos(a), -down, out * Math.sin(a));
    filmed.push(seen ? 1 : 0);
  };
  for (let n = 0; n < 200; n++) {
    const a = (n / 200) * 2 * Math.PI;
    for (let y = 4; y < 30; y++) add(30, y, a, 0, true);
    for (let e = 0; e < 5; e++) add(26 + 4 * Math.cos((e * Math.PI) / 10), 4 - 4 * Math.sin((e * Math.PI) / 10), a, Math.sin((e * Math.PI) / 10), n % 7 < 3 && e < 2);
    for (let r = 26; r > 0; r--) add(r, 0, a, 1, false);
    for (let r = 30; r > 0; r--) add(r, 30, a, -1, true);
  }
  const count = filmed.length;
  const colour = new Float32Array(count * 3);
  filmed.forEach((v, i) => { if (v) colour.set([0.8, 0.4, 0.4], i * 3); });
  return { points: { count, at: Float32Array.from(at), facing: Float32Array.from(facing) }, paint: { colour, filmed: Uint8Array.from(filmed) } };
}

it('gives only the flat underside a plain colour, a shadow of the colours around it', () => {
  const { points, paint } = drum();
  expect(fillGaps(points, paint, { up: [0, 1, 0] }, 1)).toBe(0);
  for (let i = 0; i < points.count; i++) {
    const [r, g, b] = paint.colour.subarray(i * 3, i * 3 + 3);
    if (points.facing[i * 3 + 1] > -0.7) expect(r).toBeCloseTo(0.8);
    if (points.facing[i * 3 + 1] > -0.99) continue;
    expect(r).toBeLessThan(0.4);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeCloseTo(b);
  }
});

it('gives a gap along the edge of a filmed underside the colour beside it', () => {
  const { points, paint } = drum();
  for (let i = 0; i < points.count; i++) {
    // The underside but for a strip along half of its edge, and the rim on the other half.
    const inside = points.facing[i * 3 + 1] < -0.99 && Math.hypot(points.at[i * 3], points.at[i * 3 + 2]) < 24;
    if (!inside && points.at[i * 3 + 2] > 0) continue;
    paint.filmed[i] = 1;
    paint.colour.set([0.8, 0.4, 0.4], i * 3);
  }
  fillGaps(points, paint, { up: [0, 1, 0] }, 1);
  for (let i = 0; i < points.count; i++) expect(paint.colour[i * 3]).toBeCloseTo(0.8);
});
