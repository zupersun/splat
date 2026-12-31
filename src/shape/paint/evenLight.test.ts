import { describe, expect, it } from 'vitest';
import { evenLight } from './evenLight';
import type { Paint } from './paint';
import type { Points } from '../surface/surface';
import { normalize, type Vec3 } from '../vec';

const STEP = 0.02;
const WHITE: Vec3 = [0.8, 0.8, 0.8];

/** A yellow lamp on one side and blue daylight on the other. */
const lamp = ([x]: Vec3): Vec3 => [Math.exp(0.15 * x), 1, Math.exp(-0.25 * x)];

function ball(own: (at: Vec3) => Vec3, light = lamp): { points: Points; paint: Paint } {
  const count = 40_000;
  const at = new Float32Array(count * 3);
  const colour = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const turn = i * Math.PI * (3 - Math.sqrt(5));
    const place: Vec3 = [Math.sqrt(1 - y * y) * Math.cos(turn), y, Math.sqrt(1 - y * y) * Math.sin(turn)];
    at.set(place, i * 3);
    colour.set(own(place).map((v, k) => v * light(place)[k]), i * 3);
  }
  return { points: { count, at, facing: at.slice() }, paint: { colour, filmed: new Uint8Array(count).fill(1) } };
}

/** A cube with a different colour on every side, measured as well as a scan can. */
function cube(): { points: Points; paint: Paint } {
  const n = 80;
  const at: number[] = [];
  const facing: number[] = [];
  const colour: number[] = [];
  const paints: Vec3[] = [[0.8, 0.1, 0.1], [0.9, 0.5, 0.1], [0.9, 0.9, 0.9], [0.8, 0.8, 0.2], [0.1, 0.6, 0.2], [0.1, 0.2, 0.7]];
  paints.forEach((paint, side) => {
    const axis = side >> 1;
    const way = side % 2 ? -1 : 1;
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const place: Vec3 = [0, 0, 0];
        place[axis] = way * 0.8;
        place[(axis + 1) % 3] = (a + 0.5) * STEP - 0.8;
        place[(axis + 2) % 3] = (b + 0.5) * STEP - 0.8;
        at.push(...place);
        // Rounded edges, as measured surfaces have them.
        facing.push(...normalize(place.map((v, k) => (k === axis ? v : Math.sign(v) * Math.max(0, Math.abs(v) - 0.74) * 8)) as Vec3));
        // At the edges, the colours of two sides run into each other.
        const beside = [1, 2].map((k) => ({ side: ((axis + k) % 3) * 2 + (place[(axis + k) % 3] < 0 ? 1 : 0), share: Math.max(0, Math.abs(place[(axis + k) % 3]) - 0.6) * 1.5 }));
        colour.push(...paint.map((v, k) => beside.reduce((mixed, { side: other, share }) => mixed + (paints[other][k] - v) * share, v)));
      }
    }
  });
  const count = at.length / 3;
  return { points: { count, at: Float32Array.from(at), facing: Float32Array.from(facing) }, paint: { colour: Float32Array.from(colour), filmed: new Uint8Array(count).fill(1) } };
}

/** Red over blue, averaged over the points that `which` picks. */
function warmth({ points, paint }: { points: Points; paint: Paint }, which: (at: Vec3) => boolean): number {
  let [red, blue] = [0, 0];
  for (let i = 0; i < points.count; i++) {
    if (!which([points.at[i * 3], points.at[i * 3 + 1], points.at[i * 3 + 2]])) continue;
    red += paint.colour[i * 3];
    blue += paint.colour[i * 3 + 2];
  }
  return red / blue;
}

describe('evenLight', () => {
  it('takes a yellow lamp off a white ball', () => {
    const lit = ball(() => WHITE);
    const sides = () => warmth(lit, ([x]) => x > 0.8) / warmth(lit, ([x]) => x < -0.8);
    expect(sides()).toBeGreaterThan(1.9);
    evenLight(lit.points, lit.paint, STEP);
    expect(sides()).toBeGreaterThan(0.9);
    expect(sides()).toBeLessThan(1.15);
  });

  it('keeps a part that is another colour itself', () => {
    const capped = ball(([, y]) => (y > 0.5 ? [0.8, 0.7, 0.4] : WHITE));
    evenLight(capped.points, capped.paint, STEP);
    const cap = warmth(capped, ([, y]) => y > 0.55);
    const rest = warmth(capped, ([, y]) => y < 0.45);
    expect(cap / rest).toBeGreaterThan(1.7);
    expect(cap / rest).toBeLessThan(2.3);
  });

  it('leaves a cube with a colour for every side alone', () => {
    const { points, paint } = cube();
    const before = paint.colour.slice();
    evenLight(points, paint, STEP);
    expect(Math.max(...paint.colour.map((v, i) => Math.abs(v - before[i])))).toBeLessThan(0.05);
  });

  it('uses no colours that nobody filmed', () => {
    const lit = ball(() => WHITE);
    lit.paint.filmed.fill(0);
    const before = lit.paint.colour.slice();
    evenLight(lit.points, lit.paint, STEP);
    expect(lit.paint.colour).toEqual(before);
  });
});
