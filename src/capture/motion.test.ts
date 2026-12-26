import { expect, it } from 'vitest';
import { orientationToQuaternion, quarterOf, rollAt, upFrom, type Quaternion } from './motion';

function turn([x, y, z, w]: Quaternion, [a, b, c]: number[]): number[] {
  const t = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
  return [a + w * t[0] + y * t[2] - z * t[1], b + w * t[1] + z * t[0] - x * t[2], c + w * t[2] + x * t[1] - y * t[0]];
}
const expectVector = (actual: number[], expected: number[]) => actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 6));

it('leaves a phone lying flat and facing north alone', () => {
  expectVector(orientationToQuaternion(0, 0, 0), [0, 0, 0, 1]);
});

it('points the back camera at the horizon when the phone is held upright', () => {
  expectVector(turn(orientationToQuaternion(0, 90, 0), [0, 0, -1]), [0, 1, 0]);
});

it('turns left as alpha grows', () => {
  expectVector(turn(orientationToQuaternion(90, 90, 0), [0, 0, -1]), [-1, 0, 0]);
});

it('applies gamma about the phone, after the other two', () => {
  expectVector(turn(orientationToQuaternion(0, 90, 90), [0, 0, -1]), [-1, 0, 0]);
});

/** The phone turned clockwise about its own screen, as the person sees it. */
const rolled = ([x, y, z, w]: Quaternion, degrees: number): Quaternion => {
  const [s, c] = [Math.sin((-degrees * Math.PI) / 360), Math.cos((-degrees * Math.PI) / 360)];
  return [x * c + y * s, y * c - x * s, z * c + w * s, w * c - z * s];
};
const inDegrees = (radians: number) => (radians * 180) / Math.PI;

it('knows where up is in the picture', () => {
  // The camera counts right, down and forward.
  expectVector(upFrom(orientationToQuaternion(40, 90, 0)), [0, -1, 0]);
  expectVector(upFrom(orientationToQuaternion(40, 0, 0)), [0, 0, -1]);
  expectVector(upFrom(rolled(orientationToQuaternion(40, 90, 0), 90)), [-1, 0, 0]);
});

it.each([0, 30, -90, 90, 175])('says how far a phone is rolled, whichever way it faces: %s', (degrees) => {
  for (const [alpha, beta] of [[0, 90], [200, 60], [75, 35], [310, 15]]) expect(inDegrees(rollAt(upFrom(rolled(orientationToQuaternion(alpha, beta, 0), degrees)), [0, 0, 1]))).toBeCloseTo(degrees, 4);
});

it('does not take a phone that swings to the side for one that is rolled', () => {
  // It looks down steeply, and the object goes to the side of the picture.
  const swung = orientationToQuaternion(0, 20, 12);
  const back = turn(swung.map((v, i) => (i < 3 ? -v : v)) as Quaternion, turn(orientationToQuaternion(0, 20, 0), [0, 0, -1]));
  const toObject = [back[0], -back[1], -back[2]] as [number, number, number];
  expect(Math.abs(inDegrees(rollAt(upFrom(swung), toObject)))).toBeLessThan(5);
  expect(Math.abs(inDegrees(rollAt(upFrom(swung), [0, 0, 1])))).toBeGreaterThan(20);
});

it('says how to turn a picture upright, unless it was taken from above', () => {
  const quarters = (beta: number) => [0, 30, 90, 200, -80].map((roll) => quarterOf(upFrom(rolled(orientationToQuaternion(20, beta, 0), roll))));
  expect(quarters(60)).toEqual([0, 0, 90, 180, 270]);
  expect(quarters(5)).toEqual([0, 0, 0, 0, 0]);
  expect(quarterOf(undefined)).toBe(0);
});
