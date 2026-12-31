import { expect, it } from 'vitest';
import { judge, mirrors, sideOf } from './fit';
import { carve } from './grid';
import { MIRROR } from './own';
import { paint } from './paint';
import { placeOf } from './place';
import { viewOf } from './shot';
import { joinDepths, pointsOn } from './surface';
import { ring, shoot, trueDepths, type Looks } from './testBox';
import { STILL, turnAround, type Motion, type Vec3 } from './vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
const halfTurn: Motion = { R: turnAround([0, 1, 0], Math.PI), t: [0, 0, 0] };

/** A box filmed from `from` to `to` degrees. */
function side(from: number, to: number, looks: Looks = {}) {
  const shots = ring(14, 1.3, from, to).map((camera, i) => shoot(HALF, camera, camera, i, looks));
  const place = placeOf(shots, []);
  const views = shots.map((shot) => viewOf(shot, 128));
  const maps = trueDepths(HALF, views);
  const grid = carve(shots, place, 64);
  const points = pointsOn(joinDepths(maps, place, grid, false), 1);
  return sideOf(points, paint(points, views, grid.cell), maps, place, 900, 14);
}

it('tells what shows the room from what has colours of its own', () => {
  expect(side(0, 300).own).toBe(1);
  expect(side(0, 300, { mirror: true }).own).toBe(0);
  // From one spot, the room in it stays where it is as well.
  expect(side(0, 15, { mirror: true }).own).toBeNull();
}, 30_000);

it('knows a mirror by two places that show the same part of the room, where little of the room slides over it', () => {
  // Under a dark ceiling its top is black from everywhere, like paint.
  expect(side(0, 300, { mirror: true, darkAbove: true }).own).toBeLessThan(MIRROR);
  // Half paint, half the room: this changes just as much, but a place still looks more like itself than like another.
  expect(side(0, 300, { coat: 0.5 }).own).toBeGreaterThan(MIRROR);
}, 60_000);

it('takes the word of the positions that can tell, and otherwise believes the colours', () => {
  expect(mirrors([{ own: 0 }, { own: null }])).toBe(true);
  expect(mirrors([{ own: 1 }, { own: null }])).toBe(false);
  expect(mirrors([{ own: null }, { own: null }])).toBe(false);
});

it('does not hold the colours of the room for or against a way', () => {
  const [a, b] = [side(0, 300, { mirror: true }), side(12, 312, { mirror: true })];
  for (const way of [STILL, halfTurn]) expect(judge(a, b, way)).toMatchObject({ clash: 0, surelyClash: 0, alike: 0 });
  // Those of the box itself do say how it lies.
  const [c, d] = [side(0, 300), side(12, 312)];
  expect(judge(c, d, STILL).alike).toBeGreaterThan(0.5);
  expect(judge(c, d, halfTurn).clash).toBeGreaterThan(0.2);
}, 60_000);
