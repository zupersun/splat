import { describe, expect, test } from 'vitest';
import { findRims, type Look } from './rims';
import type { Points } from '../surface/surface';
import type { Vec3 } from '../vec';

const STEP = 0.02;
const WIDE = 0.5;

/** A strip that is flat, bends by a quarter turn around a rounding, and is flat again. A negative bend goes inwards. */
function bent(round: number, inwards = false): { points: Points; along: number[] } {
  const [at, facing, along]: number[][] = [[], [], []];
  const curve = (round * Math.PI) / 2;
  for (let s = -WIDE; s < WIDE + curve; s += STEP) {
    const angle = Math.max(0, Math.min(1, s / curve)) * (Math.PI / 2);
    const x = Math.min(s, 0) + round * Math.sin(angle);
    const down = round * (1 - Math.cos(angle)) + Math.max(0, s - curve);
    for (let y = -WIDE; y < WIDE; y += STEP) {
      at.push(x, y, inwards ? down : -down);
      facing.push(inwards ? -Math.sin(angle) : Math.sin(angle), 0, Math.cos(angle));
      along.push(s - curve / 2);
    }
  }
  return { points: { count: along.length, at: Float32Array.from(at), facing: Float32Array.from(facing) }, along };
}

/** The facings once a picture was seen in which the colour changes this many steps beyond the middle of the bend. */
function seen({ points, along }: ReturnType<typeof bent>, first: Vec3, second: Vec3, beyond = 0): Float32Array {
  const rims = findRims(points, STEP);
  const look: Look = (i, out, to) => {
    out.set(along[i] < beyond * STEP ? first : second, to);
    return 1;
  };
  rims.addPicture(Int32Array.from({ length: points.count }, (_, i) => i), look);
  return rims.facings(points);
}

/** How far the points between two distances from the middle of the bend face from a direction, at most, in degrees. */
function off({ points, along }: ReturnType<typeof bent>, facings: Float32Array, from: number, to: number, [x, , z]: Vec3): number {
  let most = 0;
  for (let i = 0; i < points.count; i++) {
    if (along[i] < from * STEP || along[i] > to * STEP || Math.abs(points.at[i * 3 + 1]) > WIDE / 2) continue;
    most = Math.max(most, (Math.acos(Math.min(1, facings[i * 3] * x + facings[i * 3 + 2] * z)) * 180) / Math.PI);
  }
  return most;
}

const [ORANGE, BLUE]: Vec3[] = [[230, 110, 20], [30, 60, 200]];

describe('findRims', () => {
  test('lets both sides count as flat up to where the colour changes', () => {
    const strip = bent(8 * STEP);
    expect(off(strip, strip.points.facing, -20, -3.5, [0, 0, 1])).toBeGreaterThan(10);
    const facings = seen(strip, ORANGE, BLUE);
    expect(off(strip, facings, -20, -3.5, [0, 0, 1])).toBeLessThan(3);
    expect(off(strip, facings, 3.5, 20, [1, 0, 0])).toBeLessThan(3);
  });

  test('follows the colour when it changes beside the bend', () => {
    const strip = bent(6 * STEP);
    const facings = seen(strip, ORANGE, BLUE, 3);
    expect(off(strip, facings, -20, 0, [0, 0, 1])).toBeLessThan(10);
  });

  test('leaves what the pictures show in one colour as it is', () => {
    const strip = bent(6 * STEP);
    expect(seen(strip, ORANGE, ORANGE)).toEqual(strip.points.facing);
  });

  test('leaves round things as they are', () => {
    const strip = bent(40 * STEP);
    expect(seen(strip, ORANGE, BLUE)).toEqual(strip.points.facing);
  });

  test('leaves corners that go inwards as they are', () => {
    const strip = bent(6 * STEP, true);
    expect(seen(strip, ORANGE, BLUE)).toEqual(strip.points.facing);
  });

  test('has nothing to say about a surface without points', () => {
    const none = { count: 0, at: new Float32Array(0), facing: new Float32Array(0) };
    expect(findRims(none, STEP).facings(none)).toHaveLength(0);
  });
});
