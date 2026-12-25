import { expect, it } from 'vitest';
import { oddOneOut, outlinesAgree } from './check';
import { sideOf } from './fit';
import { carve } from './grid';
import { paint } from './paint';
import { placeOf } from './place';
import { viewOf, type Shot } from './shot';
import { joinDepths, pointsOn } from './surface';
import { ring, shoot, trueDepths } from './testBox';
import { chain, turnAround, undo, type Motion, type Vec3 } from './vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
const turned = (degrees: number): Motion => ({ R: turnAround([0, 1, 0], (degrees * Math.PI) / 180), t: [0, 0, 0] });

/** A position, and the same in the place where joining it wrongly by so many degrees puts it. */
function position(count: number, from: number, wrong = 0) {
  const shots = ring(count, 1.3, from, from + 300).map((camera, i) => shoot(HALF, camera, camera, i));
  const place = placeOf(shots, []);
  const views = shots.map((shot) => viewOf(shot, 128));
  const maps = trueDepths(HALF, views);
  const grid = carve(shots, place, 64);
  const points = pointsOn(joinDepths(maps, place, grid), 1);
  const motion = turned(wrong);
  const moved: Shot[] = shots.map((shot) => ({ ...shot, camera: { ...shot.camera, ...chain(shot.camera, undo(motion)) } }));
  return { shots: moved, side: sideOf(points, paint(points, views, grid.cell), maps, place, 900, 10), motion, place };
}
const odd = (...all: ReturnType<typeof position>[]) => oddOneOut(all.map((p) => p.shots), all.map((p) => p.side), all.map((p) => p.motion), all[0].place);

it('finds the position that was joined the wrong way', () => {
  expect(odd(position(10, 0), position(12, 15, 60), position(10, 30))).toBe(1);
  // Of two that contradict each other, the smaller one goes.
  expect(odd(position(10, 0), position(14, 15, 60))).toBe(0);
}, 30_000);

it('has nothing against positions that fit', () => {
  expect(odd(position(10, 0), position(12, 15), position(10, 30))).toBe(-1);
}, 30_000);

it('sees from outlines alone that something is a few degrees off, but not that it is back to front', () => {
  const [a, right, off, back] = [position(12, 0), position(12, 15), position(12, 15, 8), position(12, 15, 180)];
  expect(outlinesAgree(a.shots, right.shots, a.place)).toBe(true);
  expect(outlinesAgree(a.shots, off.shots, a.place)).toBe(false);
  expect(outlinesAgree(a.shots, back.shots, a.place)).toBe(true);
}, 30_000);
