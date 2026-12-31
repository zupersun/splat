import { describe, expect, test } from 'vitest';
import { fromAbove, missingAt, type Lit } from './fromAbove';
import { dot, type Vec3 } from './vec';

const SIDES: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const EACH = 200;
const count = SIDES.length * EACH;
const facing = Float32Array.from({ length: count * 3 }, (_, q) => SIDES[Math.floor(q / 3 / EACH)][q % 3]);
/** Every point has a colour of its own. */
const own = Float32Array.from({ length: count }, (_, i) => -1 + 0.8 * Math.sin(i * 12.9898));

/** What a picture shows of an object that has `up` upwards: all but the side it stands on. What faces up is `top` times as bright. */
function picture(up: Vec3, top: number, brighter = 0, window?: { from: Vec3; twice: number }): Lit {
  const height = (i: number) => facing[i * 3] * up[0] + facing[i * 3 + 1] * up[1] + facing[i * 3 + 2] * up[2];
  const point = Int32Array.from({ length: count }, (_, i) => i).filter((i) => height(i) > -0.5);
  const log = new Float32Array(point.length * 3);
  point.forEach((i, j) => log.fill(own[i] + brighter + (height(i) > 0.5 ? Math.log(top) : 0) + (window ? window.twice * dot([facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]], window.from) : 0), j * 3, j * 3 + 3));
  return { up, across: window?.from, point, square: new Float32Array(point.length).fill(1), log };
}
const [STANDING, TIPPED]: Vec3[] = [[0, 1, 0], [1, 0, 0]];

describe('fromAbove', () => {
  test('finds how much brighter the room lights what faces up, once the object was turned over, and leaves a third of that', () => {
    const light = fromAbove(facing, count, [picture(STANDING, 1.6), picture(STANDING, 1.6, 0.2), picture(TIPPED, 1.6), picture(TIPPED, 1.6, -0.3)]);
    expect(missingAt(light, 0) / Math.log(1.6)).toBeCloseTo(0.65, 1);
  });

  test('says nothing about an object that was never turned', () => {
    const light = fromAbove(facing, count, [picture(STANDING, 1.6), picture(STANDING, 1.6, 0.1)]);
    for (const height of [-1, 0, 1]) expect(missingAt(light, height)).toBe(0);
  });

  test('finds none where there is none', () => {
    const light = fromAbove(facing, count, [picture(STANDING, 1), picture(TIPPED, 1, 0.2)]);
    expect(Math.abs(missingAt(light, 0))).toBeLessThan(0.02);
  });

  test('finds the light of a window, once the object was turned over', () => {
    // Turned over, the side that faced the window faces away from it.
    const [before, after] = [{ from: [1, 0, 0] as Vec3, twice: 0.3 }, { from: [-1, 0, 0] as Vec3, twice: 0.3 }];
    const light = fromAbove(facing, count, [picture(STANDING, 1.6, 0, before), picture(STANDING, 1.6, 0.2, before), picture([0, -1, 0], 1.6, 0.1, after)]);
    expect(light.across).toBeCloseTo(0.3, 1);
    expect(light.beside).toBeCloseTo(0, 1);
    // What faces away from the window gains, and by much more than the lit side changes.
    expect(missingAt(light, 0, 1) - missingAt(light, 0)).toBeCloseTo(-light.across, 5);
    expect(missingAt(light, 0, -1) - missingAt(light, 0)).toBeCloseTo(light.across, 5);
    // Never turned, nobody can tell it from the object's own colours.
    const still = fromAbove(facing, count, [picture(STANDING, 1.6, 0, before), picture(STANDING, 1.6, 0.2, before)]);
    expect(still.across).toBe(0);
  });

  test('never makes the top darker than the sides, and never more than a room can', () => {
    const none = fromAbove(facing, count, [picture(STANDING, 0.6), picture(TIPPED, 0.6)]);
    expect(missingAt(none, 0)).toBe(0);
    const most = fromAbove(facing, count, [picture(STANDING, 9), picture(TIPPED, 9)]);
    expect(Math.exp(missingAt(most, 0))).toBeLessThan(1.6);
  });
});
