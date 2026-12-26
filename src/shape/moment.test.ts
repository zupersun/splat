import { expect, it } from 'vitest';
import { layTogether } from './moment';
import { lookAt, ring, shoot } from './testBox';
import { chain, degreesApart, length, move, normalize, subtract, turnAround, undo, type Motion, type Vec3 } from './vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
const MIDDLE = { centre: [0, 0, 0] as Vec3, reach: 0.65, up: [0, 1, 0] as Vec3 };
const known = ring(12, 1.3).map((camera, i) => shoot(HALF, camera, camera, i));
/** The object was laid on another side. What the room says about the cameras does not know of that. */
const turned: Motion = { R: turnAround(normalize([1, 0.2, 0.1]), 1.5), t: [0.1, 0.05, -0.2] };
const spots: Vec3[] = [[0.9, 1.2, 1.6], [0.7, 1.3, 1.7], [1.1, 1.1, 1.5], [0.8, 1.2, 1.6]];
const small = (i: number, degrees: number): Motion => ({ R: turnAround(normalize([Math.sin(i * 5), Math.cos(i * 3), Math.sin(i * 7 + 1)]), (degrees * Math.PI) / 180), t: [0.012 * Math.sin(i * 11), 0.012 * Math.cos(i * 13), 0.01] });
/** Pictures from about one spot, each laid on the object a little wrong, `odd` far off. */
const moment = (degrees: number, odd = -1, lay = () => turned) => spots.map((spot, i) => {
  const room = lookAt(spot);
  const truth = chain(room, i < 2 ? turned : lay());
  return { truth, room, shot: shoot(HALF, truth, chain(truth, small(i, i === odd ? 25 : degrees)), 20 + i) };
});
const off = (found: Motion, truth: Motion) => {
  const now = chain(undo(truth), found);
  return { degrees: degreesApart(now.R, [1, 0, 0, 0, 1, 0, 0, 0, 1]), apart: length(subtract(move(now, MIDDLE.centre), MIDDLE.centre)) / MIDDLE.reach };
};

it('lays pictures of one moment on the object as one, and closer to where they belong', () => {
  for (const odd of [-1, 2]) {
    const some = moment(2.5, odd);
    const laid = layTogether(known, some, MIDDLE)!;
    expect(laid.map(({ picture }) => picture)).toEqual([20, 21, 22, 23]);
    laid.forEach(({ camera }, i) => {
      expect(off(camera, some[i].truth).degrees).toBeLessThan(0.6);
      expect(off(camera, some[i].truth).apart).toBeLessThan(0.01);
    });
  }
});

it('does not when the object was moved in between', () => {
  const other: Motion = { R: turnAround([0, 1, 0], 0.9), t: [0.1, 0, 0.1] };
  expect(layTogether(known, moment(1, -1, () => chain(other, turned)), MIDDLE)).toBeNull();
});

it('does not without knowing where the cameras were', () => {
  expect(layTogether(known, moment(1).map((one) => ({ ...one, room: undefined })), MIDDLE)).toBeNull();
  expect(layTogether(known, moment(1).slice(0, 1), MIDDLE)).toBeNull();
});
