import { expect, it } from 'vitest';
import { sideOf } from './fit';
import { carve } from '../grid';
import { paint } from '../paint/paint';
import { placeOf } from '../place';
import { viewOf } from '../shot';
import { spinByPrint } from './spin';
import { joinDepths, pointsOn } from '../surface/surface';
import { ring, shoot, trueDepths } from '../testBox';
import { chain, degreesApart, STILL, turnAround, undo, type Motion, type Vec3 } from '../vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
const MIDDLE = { centre: [0, 0, 0] as Vec3, reach: 0.65, up: [0, 1, 0] as Vec3 };

function side(from: number) {
  const shots = ring(10, 1.3, from, from + 324).map((camera, i) => shoot(HALF, camera, camera, i));
  const place = placeOf(shots, []);
  const views = shots.map((shot) => viewOf(shot, 128));
  const maps = trueDepths(HALF, views);
  const grid = carve(shots, place, 64);
  const points = pointsOn(joinDepths(maps, place, grid), 1);
  return sideOf(points, paint(points, views, grid.cell), maps, place, 900, 10);
}
const sides = [side(0), side(12), side(25)];
const spun = (degrees: number): Motion => ({ R: turnAround([0, 1, 0], (degrees * Math.PI) / 180), t: [0, 0, 0] });
/** Certainty of the outlines, with the turn around the axis as the first way to move of each position. */
const sure = (ofTheTurn: number) => {
  const out = new Float64Array(144);
  for (let a = 0; a < 12; a++) out[a * 13] = a % 6 ? 100 : ofTheTurn;
  return out;
};

it('finds the turn that outlines leave open by the print, for all positions together', () => {
  const better = spinByPrint(sides, [STILL, spun(7), spun(8)], MIDDLE, sure(0.5))!;
  for (const motion of better) expect(degreesApart(chain(undo(motion), STILL).R, STILL.R)).toBeLessThan(1.5);
});

it('leaves alone what is right already, and what the outlines are sure of', () => {
  expect(spinByPrint(sides, [STILL, STILL, STILL], MIDDLE, sure(0.5))).toBeNull();
  expect(spinByPrint(sides, [STILL, spun(7), spun(8)], MIDDLE, sure(50))).toBeNull();
});
