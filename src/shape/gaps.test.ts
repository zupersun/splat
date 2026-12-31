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

it('lets two sides meet in a clean line along a rim that nobody filmed', () => {
  // A red side and a green one, and a round rim between them. It runs aslant, as objects hardly ever lie straight in the grid.
  const [at, facing, filmed, colour, place]: number[][] = [[], [], [], [], []];
  const [ALONG, RADIUS] = [80, 6];
  // What pictures only just see is mixed with what is behind it.
  const DIRT = [0.6, 0.6, 0.6];
  const add = (x: number, y: number, z: number, down: number, seen?: number[]) => {
    const [c, s] = [Math.cos(0.3), Math.sin(0.3)];
    at.push(c * x - s * y, s * x + c * y, z);
    facing.push(-s * -down, c * -down, Math.sqrt(1 - down * down));
    filmed.push(seen ? 1 : 0);
    colour.push(...(seen ?? [0, 0, 0]));
    place.push(down);
  };
  for (let x = 0; x < ALONG; x++) {
    for (let y = RADIUS; y < 110; y++) add(x, y, 0, 0, y < RADIUS + 2 ? DIRT : [1, 0, 0]);
    for (let e = 1; e < 10; e++) add(x, RADIUS - RADIUS * Math.sin((e * Math.PI) / 20), RADIUS * (Math.cos((e * Math.PI) / 20) - 1), Math.sin((e * Math.PI) / 20));
    for (let z = RADIUS; z < 110; z++) add(x, 0, -z, 1, z < RADIUS + 2 ? DIRT : [0, 1, 0]);
  }
  const count = filmed.length;
  const paint = { colour: Float32Array.from(colour), filmed: Uint8Array.from(filmed) };
  fillGaps({ count, at: Float32Array.from(at), facing: Float32Array.from(facing) }, paint, { up: [-Math.sin(0.3), Math.cos(0.3), 0] }, 1);
  const [reds, greens]: number[][] = [[], []];
  for (let i = 0; i < count; i++) {
    if (filmed[i]) continue;
    const [r, g] = paint.colour.subarray(i * 3, i * 3 + 2);
    if (r > 0.9) reds.push(place[i]);
    else if (g > 0.9) greens.push(place[i]);
  }
  // All but the two steps in which one runs into the other.
  expect(reds.length + greens.length).toBeGreaterThan(0.75 * ALONG * 9);
  // Everywhere along the rim the colour changes at about the same place.
  expect(Math.max(...reds) - Math.min(...greens)).toBeLessThan(0.15);
});

it('does not draw small differences out into streaks', () => {
  // A plain side whose brightness wavers a little along the edge, and a gap below it.
  const [WIDE, HIGH, GAP] = [90, 120, 8];
  const count = WIDE * HIGH;
  const points = { count, at: new Float32Array(count * 3), facing: new Float32Array(count * 3) };
  const paint = { colour: new Float32Array(count * 3), filmed: new Uint8Array(count) };
  for (let i = 0; i < count; i++) {
    const [x, y] = [i % WIDE, Math.floor(i / WIDE)];
    points.at.set([x, y, 0], i * 3);
    points.facing.set([0, 0, 1], i * 3);
    if (y < GAP) continue;
    paint.filmed[i] = 1;
    paint.colour.fill(0.7 + 0.06 * Math.sin(x / 1.6), i * 3, i * 3 + 3);
  }
  fillGaps(points, paint, { up: [0, 1, 0] }, 1);
  const lowest = Array.from({ length: WIDE - 20 }, (_, k) => paint.colour[(k + 10) * 3]);
  expect(Math.max(...lowest) - Math.min(...lowest)).toBeLessThan(0.03);
});

it('lets strong differences along one side run into each other', () => {
  // One side with dark and light patches along the edge, as on a chain, and a gap below it.
  const [WIDE, HIGH, GAP] = [90, 120, 14];
  const count = WIDE * HIGH;
  const points = { count, at: new Float32Array(count * 3), facing: new Float32Array(count * 3) };
  const paint = { colour: new Float32Array(count * 3), filmed: new Uint8Array(count) };
  for (let i = 0; i < count; i++) {
    const [x, y] = [i % WIDE, Math.floor(i / WIDE)];
    points.at.set([x, y, 0], i * 3);
    points.facing.set([0, 0, 1], i * 3);
    if (y < GAP) continue;
    paint.filmed[i] = 1;
    paint.colour.fill(Math.floor(x / 15) % 2 ? 0.7 : 0.2, i * 3, i * 3 + 3);
  }
  fillGaps(points, paint, { up: [0, 1, 0] }, 1);
  const lowest = Array.from({ length: WIDE }, (_, x) => paint.colour[x * 3]);
  expect(Math.max(...lowest.slice(1).map((v, x) => Math.abs(v - lowest[x])))).toBeLessThan(0.15);
});

it('does not trust colours that are mixed with what is behind the object', () => {
  // A red side whose last steps before the gap were only seen at the very edge of the object, where grey shows through.
  const { points, paint } = sheet(200, 192);
  const sure = new Float32Array(points.count);
  for (let i = 0; i < points.count; i++) {
    const beside = 191 - (i % 200);
    if (beside < 0) continue;
    sure[i] = Math.min(1, 0.1 + beside * 0.3);
    if (beside < 3) paint.colour.set([0.6, 0.6, 0.6], i * 3);
  }
  fillGaps(points, { ...paint, sure }, { up: [0, 1, 0] }, 1);
  const [r, g] = paint.colour.subarray((100 * 200 + 191) * 3, (100 * 200 + 191) * 3 + 2);
  expect(r).toBeGreaterThan(0.9);
  expect(g).toBeLessThan(0.1);
  expect(paint.colour[(100 * 200 + 196) * 3]).toBeCloseTo(1);
  // And whoever asks later hears that this was filled in.
  expect(paint.filmed[100 * 200 + 191]).toBe(0);
});

it('leaves a thin part its colour, though it was only seen near the edge of the object', () => {
  const { points, paint } = sheet(40, 32);
  const sure = new Float32Array(points.count).fill(0.2);
  fillGaps(points, { ...paint, sure }, { up: [0, 1, 0] }, 1);
  for (let y = 0; y < 40; y++) expect(paint.colour[(y * 40 + 31) * 3]).toBeCloseTo(1);
});

it('draws a line between two sides that shows neither their ragged ends nor the steps of the grid', () => {
  const side = 240;
  const { points, paint } = sheet(side, side);
  const line = (y: number) => 100 + y * 0.2;
  const teeth = (y: number, by: number) => Math.round(2 * Math.sin(Math.floor(y / 3) * by));
  for (let i = 0; i < points.count; i++) {
    const [x, y] = [i % side, Math.floor(i / side)];
    if (x > line(y)) paint.colour.set([0, 0, 1], i * 3);
    if (Math.abs(x - line(y)) < 5 + teeth(y, x > line(y) ? 2.3 : 5.1)) paint.filmed[i] = 0;
  }
  fillGaps(points, paint, { up: [0, 1, 0] }, 1);
  // How far the red reaches in every row, to a fraction of a step.
  const ends = Array.from({ length: 200 }, (_, k) => Array.from({ length: side }, (_, x) => paint.colour[((k + 20) * side + x) * 3]).reduce((a, b) => a + b));
  const steps = ends.slice(1).map((v, k) => Math.abs(v - ends[k]));
  expect(Math.max(...steps)).toBeLessThan(1.25);
});

it('keeps what was filmed beside a side that nobody filmed, however close to the edge of the object it was seen', () => {
  // Nothing surer comes from over there. A port in the last steps would be drawn out over the rim instead.
  const { points, paint } = drum();
  const sure = new Float32Array(points.count).fill(1);
  for (let i = 0; i < points.count; i++) {
    if (!paint.filmed[i] || points.at[i * 3 + 1] > 7) continue;
    sure[i] = 0.2;
    if (points.at[i * 3] > 29) paint.colour.fill(0.1, i * 3, i * 3 + 3);
  }
  const before = paint.colour.slice();
  const filmed = paint.filmed.slice();
  fillGaps(points, { ...paint, sure }, { up: [0, 1, 0] }, 1);
  for (let i = 0; i < points.count; i++) if (filmed[i]) expect(paint.colour.slice(i * 3, i * 3 + 3)).toEqual(before.slice(i * 3, i * 3 + 3));
  expect(paint.filmed).toEqual(filmed);
});
