import { describe, expect, test } from 'vitest';
import { fromAbove, missingAt, tintAt, type Lit } from './fromAbove';
import { dot, type Vec3 } from '../vec';

const SIDES: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const EACH = 200;
const count = SIDES.length * EACH;
const facing = Float32Array.from({ length: count * 3 }, (_, q) => SIDES[Math.floor(q / 3 / EACH)][q % 3]);
/** Every point has a colour of its own. */
const own = Float32Array.from({ length: count }, (_, i) => -1 + 0.8 * Math.sin(i * 12.9898));

/** What a picture shows of an object that has `up` upwards: all but the side it stands on. What faces up is `top` times as bright. */
function picture(up: Vec3, top: number, brighter = 0, window?: { from: Vec3; twice: number; colour?: Vec3 }): Lit {
  const height = (i: number) => facing[i * 3] * up[0] + facing[i * 3 + 1] * up[1] + facing[i * 3 + 2] * up[2];
  const point = Int32Array.from({ length: count }, (_, i) => i).filter((i) => height(i) > -0.5);
  const log = new Float32Array(point.length * 3);
  point.forEach((i, j) => {
    const towards = window ? window.twice * dot([facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]], window.from) : 0;
    for (let k = 0; k < 3; k++) log[j * 3 + k] = own[i] + brighter + (height(i) > 0.5 ? Math.log(top) : 0) + towards * (window?.colour?.[k] ?? 1);
  });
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

  test('finds the colour of a lamp beside the object, and makes a white side white again', () => {
    const warm: Vec3 = [1, 0.4, -0.8];
    const [before, after] = [{ from: [1, 0, 0] as Vec3, twice: 0.2, colour: warm }, { from: [-1, 0, 0] as Vec3, twice: 0.2, colour: warm }];
    const light = fromAbove(facing, count, [picture(STANDING, 1.6, 0, before), picture(STANDING, 1.6, 0.2, before), picture([0, -1, 0], 1.6, 0.1, after)]);
    // Red has 0.2 too much on the side of the lamp, blue 0.16 too little.
    expect(tintAt(light, 0, 0, 1) - tintAt(light, 2, 0, 1)).toBeCloseTo(-0.36, 1);
    expect(tintAt(light, 0, 0, -1) - tintAt(light, 2, 0, -1)).toBeCloseTo(0.36, 1);
    // A lamp without a colour leaves none.
    const plain = fromAbove(facing, count, [picture(STANDING, 1.6), picture(TIPPED, 1.6)]);
    for (const k of [0, 1, 2]) expect(tintAt(plain, k, 0)).toBeCloseTo(0, 2);
  });

  test('takes no red or green out, because lamps are only warmer or cooler', () => {
    // Seen when the tiles of a cube were laid a little wrong.
    const red: Vec3 = [1, -0.8, 0.1];
    const [before, after] = [{ from: [1, 0, 0] as Vec3, twice: 0.3, colour: red }, { from: [-1, 0, 0] as Vec3, twice: 0.3, colour: red }];
    const light = fromAbove(facing, count, [picture(STANDING, 1.6, 0, before), picture(STANDING, 1.6, 0.2, before), picture([0, -1, 0], 1.6, 0.1, after)]);
    for (const k of [0, 1, 2]) for (const side of [1, -1]) expect(tintAt(light, k, 0, side)).toBeCloseTo(0, 2);
  });

  test('lets the sides meet in the middle when only the top has a tint, so that the object as a whole keeps its colour', () => {
    const blueTop = (up: Vec3, brighter: number) => {
      const seen = picture(up, 1.6, brighter);
      seen.point.forEach((i, j) => { if (dot([facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]], up) > 0.5) seen.log[j * 3 + 2] += 0.3; });
      return seen;
    };
    const light = fromAbove(facing, count, [blueTop(STANDING, 0), blueTop(STANDING, 0.2), blueTop(TIPPED, 0), blueTop(TIPPED, -0.3)]);
    // Most of it: a cooler lamp would also have had less red.
    expect(tintAt(light, 2, 0) - tintAt(light, 2, 1)).toBeCloseTo(0.22, 1);
    expect(tintAt(light, 2, 1)).toBeLessThan(-0.05);
    expect(tintAt(light, 2, 0)).toBeGreaterThan(0.02);
  });

  test('never makes the top darker than the sides, and never more than a room can', () => {
    const none = fromAbove(facing, count, [picture(STANDING, 0.6), picture(TIPPED, 0.6)]);
    expect(missingAt(none, 0)).toBe(0);
    const most = fromAbove(facing, count, [picture(STANDING, 9), picture(TIPPED, 9)]);
    expect(Math.exp(missingAt(most, 0))).toBeLessThan(1.6);
  });
});
