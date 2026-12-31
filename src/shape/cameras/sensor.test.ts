import { expect, it } from 'vitest';
import { orientationToQuaternion } from '../../capture/motion';
import { turnedAsFelt } from './sensor';
import type { Mat3 } from '../vec';

const [c, s] = [(d: number) => Math.cos((d * Math.PI) / 180), (d: number) => Math.sin((d * Math.PI) / 180)];
/** A phone held upright that turns to the left. The camera's axes are right, down and forward. */
const camera = (degrees: number) => ({ R: [c(degrees), 0, s(degrees), 0, 1, 0, -s(degrees), 0, c(degrees)] as Mat3 });
const felt = (degrees: number) => orientationToQuaternion(degrees, 90, 0);
const angles = (count: number, from = 0) => Array.from({ length: count }, (_, i) => from + i * 10);

it('drops a camera that turned otherwise than the phone', () => {
  const all = angles(12);
  expect(turnedAsFelt(all.map((a, i) => camera(i === 5 ? a + 40 : a)), all.map(felt))).toEqual(all.map((_, i) => i !== 5));
});

it('keeps a few pictures from after a pause, though the phone counts its direction from a new zero', () => {
  const all = angles(16);
  const turns = all.map((a, i) => felt(i < 12 ? a : a + 100));
  expect(turnedAsFelt(all.map(camera), turns, all.map((_, i) => (i < 12 ? 0 : 1)))).toEqual(all.map(() => true));
});
