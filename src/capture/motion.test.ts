import { expect, it } from 'vitest';
import { orientationToQuaternion, type Quaternion } from './motion';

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
