import { expect, it } from 'vitest';
import { sideOf } from './fit';
import { carve } from '../grid';
import { paint } from '../paint/paint';
import { placeOf } from '../place';
import { halfTurns, isDoubt, roundAxis, trySides, tryTurns, type Skin } from './rivals';
import { viewOf } from '../shot';
import type { Axis } from './spin';
import { joinDepths, pointsOn } from '../surface/surface';
import { ring, shoot, trueDepths } from '../testBox';
import { add, chain, degreesApart, dot, length, normalize, scale, STILL, subtract, turn, turnAround, type Motion, type Vec3 } from '../vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
const MIDDLE = { centre: [0, 0, 0] as Vec3, reach: 0.65, up: [0, 1, 0] as Vec3 };
const AXIS = { way: [0, 1, 0] as Vec3, through: [0, 0, 0] as Vec3 };
const angleTo = (a: Axis, b: Axis) => (Math.acos(Math.min(1, Math.abs(dot(a.way, b.way)))) * 180) / Math.PI;
const turned = (way: Vec3, degrees: number): Motion => ({ R: turnAround(way, (degrees * Math.PI) / 180), t: [0, 0, 0] });
const off = (motion: Motion, from = STILL) => degreesApart(motion.R, from.R);

/** One position of a box, filmed from `from` to `to` degrees. */
function side(from: number, to: number, grey = false) {
  const shots = ring(10, 1.3, from, to).map((camera, i) => shoot(HALF, camera, camera, i));
  if (grey) for (const { rgba } of shots) for (let q = 0; q < rgba.length; q++) if (q % 4 < 3) rgba[q] = 150;
  const place = placeOf(shots, []);
  const views = shots.map((shot) => viewOf(shot, 128));
  const maps = trueDepths(HALF, views);
  const grid = carve(shots, place, 64);
  const points = pointsOn(joinDepths(maps, place, grid), 1);
  return sideOf(points, paint(points, views, grid.cell), maps, place, 220, 8);
}

/** A can of which 170 degrees were seen, from `from` on. The light comes from where the camera was. */
function can(from: number, print: (angle: number, height: number) => number): Skin {
  const [at, facing, colour]: number[][] = [[], [], []];
  for (let angle = from; angle < from + 170; angle += 1.5) {
    for (let height = -0.5; height < 0.5; height += 0.02) {
      const [x, z] = [Math.sin((angle * Math.PI) / 180), Math.cos((angle * Math.PI) / 180)];
      const light = 0.4 + 0.5 * Math.sin(((angle - from) * Math.PI) / 170);
      at.push(x * 0.3, height, z * 0.3);
      facing.push(x, 0, z);
      for (let c = 0; c < 3; c++) colour.push(light * print(((angle % 360) + 360) % 360, height));
    }
  }
  const count = at.length / 3;
  return { points: { count, at: Float32Array.from(at), facing: Float32Array.from(facing) }, paint: { colour: Float32Array.from(colour), filmed: new Uint8Array(count).fill(1) } };
}
/** Blocks of dark and light that never repeat, with a line all around. */
const label = (angle: number, height: number) => (height > 0.3 ? 0.2 : 0.3 + 0.7 * (((Math.sin(Math.floor(angle / 12) * 12.9898 + Math.floor(height / 0.1) * 78.233) * 43758.5453) % 1) + 1) % 1);
/** Anything fits better than what there is. */
const always = () => { let next = 0; return () => next++; };
const cans = (print: typeof label) => [can(0, print), can(100, print), can(200, print)];

it('turns a can to where its print fits, however far that is', () => {
  const { better, unsure } = tryTurns({ motions: [STILL, turned(AXIS.way, 130), turned(AXIS.way, 130)], bunches: [0, 1, 2] }, cans(label), AXIS, 0.65, always())!;
  expect(unsure).toEqual([]);
  for (const motion of better!) expect(off(motion)).toBeLessThan(6);
});

it('also turns a can that is only a few degrees off', () => {
  const { better } = tryTurns({ motions: [STILL, turned(AXIS.way, 9), turned(AXIS.way, 9)], bunches: [0, 1, 2] }, cans(label), AXIS, 0.65, always())!;
  for (const motion of better!) expect(off(motion)).toBeLessThan(4);
});

it('leaves a can alone that is right', () => {
  expect(tryTurns({ motions: [STILL, STILL, STILL], bunches: [0, 1, 2] }, cans(label), AXIS, 0.65, always())).toEqual({ better: null, unsure: [] });
});

it('is unsure of a can of which the same print returns', () => {
  const twice = (angle: number, height: number) => label(angle % 180, height);
  expect(tryTurns({ motions: [STILL, STILL], bunches: [0, 1] }, [can(0, twice), can(90, twice)], AXIS, 0.65, always())!.unsure).toEqual([1]);
});

it('calls something round when its outlines allow a turn that no corner or handle repeats after', () => {
  const tried: Motion[][] = [];
  const asItWas = (motions: Motion[]) => motions;
  const axis = roundAxis({ motions: [STILL, STILL, STILL], bunches: [0, 1, 0] }, AXIS, (motions) => tried.push(motions) > 0, asItWas);
  expect(angleTo(axis!, AXIS)).toBeCloseTo(0);
  expect(tried.some(([, b]) => off(b) > 100)).toBe(true);
  for (const [a, b, c] of tried) expect([off(a), off(b) > 15, off(c)]).toEqual([0, true, 0]);
  expect(roundAxis({ motions: [STILL, STILL], bunches: [0, 1] }, AXIS, () => false, asItWas)).toBeNull();
});

/** A can that stands askew and a little to one side of where its axis seemed to be. */
function askew(lean: number, aside: number) {
  const R = turnAround([0, 0, 1], (lean * Math.PI) / 180);
  const real = { way: turn(R, AXIS.way), through: [aside, 3, -aside / 2] as Vec3 };
  const start = turned([1, 0, 0], 180);
  const around = (degrees: number): Motion => {
    const spin = turnAround(real.way, (degrees * Math.PI) / 180);
    return chain({ R: spin, t: subtract(real.through, turn(spin, real.through)) }, start);
  };
  const all = Array.from({ length: 720 }, (_, i) => around(i / 2));
  /** The way around the real axis that is closest. */
  const pulled = ([first, second]: Motion[]) => [first, all.reduce((best, one) => (degreesApart(one.R, second.R) < degreesApart(best.R, second.R) ? one : best))];
  const isOnAxis = (motions: Motion[]) => {
    const [, near] = pulled(motions);
    const at = (motion: Motion) => add(turn(motion.R, [0, -3.5, 0]), motion.t);
    return length(subtract(at(near), at(motions[1]))) < 0.04;
  };
  return { real, start, pulled, isOnAxis };
}
const SEEMED = { ...AXIS, through: [0, 3, 0] as Vec3 };

it('finds the exact axis by turning the thing a little and letting the outlines pull it into place', () => {
  const { real, start, pulled, isOnAxis } = askew(2, 0.02);
  const found = roundAxis({ motions: [STILL, start], bunches: [0, 1] }, SEEMED, isOnAxis, pulled)!;
  expect(angleTo(found, real)).toBeLessThan(0.1);
  const beside = subtract(found.through, real.through);
  expect(length(subtract(beside, scale(real.way, dot(beside, real.way))))).toBeLessThan(0.001);
  // Wherever in the room it stands, the place on the axis is still at the can: labels are measured from there.
  expect(length(beside)).toBeLessThan(0.03);
  // Something that is pulled back to where it was is not round.
  expect(roundAxis({ motions: [STILL, start], bunches: [0, 1] }, AXIS, () => true, () => [STILL, start])).toBeNull();
});

it('does so even when a little turn around the axis it seemed to have puts the can beside itself', () => {
  const { real, start, pulled, isOnAxis } = askew(4, 0.15);
  const little = turnAround(SEEMED.way, (20 * Math.PI) / 180);
  expect(isOnAxis([STILL, chain({ R: little, t: [0, 0, 0] }, start)])).toBe(false);
  const found = roundAxis({ motions: [STILL, start], bunches: [0, 1] }, SEEMED, isOnAxis, pulled);
  expect(found && angleTo(found, real)).toBeLessThan(0.5);
});

it('lays a box on its right side when it was put together back to front', () => {
  const sides = [side(0, 200), side(120, 320)];
  const given = (motion: Motion) => ({ motions: [STILL, motion], bunches: [0, 1], middle: MIDDLE });
  const { better } = trySides(given(turned([0, 1, 0], 180)), sides, () => true);
  expect(off(better![1])).toBeLessThan(5);
  expect(trySides(given(STILL), sides, () => true)).toEqual({ better: null, unsure: [] });
  // What the outlines rule out is no rival.
  expect(trySides(given(turned([0, 1, 0], 180)), sides, () => false)).toEqual({ better: null, unsure: [] });
  // What the print put together is not taken apart.
  expect(trySides({ ...given(turned([0, 1, 0], 180)), bunches: [0, 0] }, sides, () => true)).toEqual({ better: null, unsure: [] });
}, 30_000);

it('does not doubt a plain box, which looks the same either way', () => {
  const sides = [side(0, 200, true), side(120, 320, true)];
  const half = chain(turned([0, 1, 0], 180), STILL);
  const possible = (motions: Motion[]) => off(motions[1], half) < 5;
  expect(trySides({ motions: [STILL, STILL], bunches: [0, 1], middle: MIDDLE }, sides, possible)).toEqual({ better: null, unsure: [] });
}, 30_000);

it('half turns lay an object end for end, however it lies', () => {
  // The points of a box that itself lies askew.
  const askew = turnAround(normalize([1, 2, 3]), 0.7);
  const faces: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const facing = new Float32Array(faces.flatMap((face) => Array.from({ length: 20 }, () => turn(askew, face)).flat()));
  const turns = halfTurns({ count: facing.length / 3, facing }, STILL.R);
  expect(turns).toHaveLength(3);
  for (const face of faces.filter((_, i) => i % 2 === 0)) {
    const along = turn(askew, face);
    // Round one of its axes a side stays where it is, round the other two it goes to the opposite one.
    expect(turns.map((R) => Math.round(dot(turn(R, along), along))).sort()).toEqual([-1, -1, 1]);
  }
});

it('does not doubt the best way because of one that is behind and surely shows other colours', () => {
  // A cube filmed from high up: the wrong way was 11 behind, and too close by that alone.
  expect(isDoubt({ cost: 14.5, sure: 0.094 }, { cost: 25.9, sure: 0.373 })).toBe(false);
  // A wire basket looks the same from its other side.
  expect(isDoubt({ cost: -20.5, sure: 0.005 }, { cost: -19.9, sure: 0.001 })).toBe(true);
  // The colours never speak against a way that fits better.
  expect(isDoubt({ cost: 14.5, sure: 0.094 }, { cost: 14, sure: 0.373 })).toBe(true);
  expect(isDoubt({ cost: 14.5, sure: 0.094 }, { cost: 40, sure: 0.1 })).toBe(false);
});

it('does not trust a print whose best turn makes the whole thing fit worse', () => {
  // An apple filmed from high up: joined right, and then turned by 27 degrees, because hardly any print was compared there.
  const given = { motions: [STILL, turned(AXIS.way, 130), turned(AXIS.way, 130)], bunches: [0, 1, 2] };
  const fitsOnlyAsItIs = (motions: Motion[]) => (motions === given.motions ? -23.8 : 0);
  expect(tryTurns(given, cans(label), AXIS, 0.65, fitsOnlyAsItIs)).toBeNull();
  const fitsBetterTurned = (motions: Motion[]) => (motions === given.motions ? -15.4 : -18.6);
  for (const motion of tryTurns(given, cans(label), AXIS, 0.65, fitsBetterTurned)!.better!) expect(off(motion)).toBeLessThan(6);
});
