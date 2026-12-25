import { expect, test } from 'vitest';
import { sideOf } from './fit';
import { carve } from './grid';
import { fallBack, joinParts, looksTheSame, misfitOf, type Part } from './join';
import { paint } from './paint';
import { placeOf } from './place';
import { viewOf } from './shot';
import { joinDepths, pointsOn } from './surface';
import { ring, shoot, trueDepths } from './testBox';
import { degreesApart, STILL, turnAround, type Motion, type Vec3 } from './vec';

test('an object that was never turned needs no joining', async () => {
  const part = { shots: [], place: { centre: [0, 0, 0], reach: 1, up: [0, 0, 1], floor: 0 }, points: { count: 0, at: new Float32Array(), facing: new Float32Array() }, paint: { colour: new Float32Array(), filmed: new Uint8Array() }, maps: [] } as unknown as Part;
  expect(await joinParts([part], () => {})).toEqual({ motions: [STILL], misfit: 0, worst: 0, others: [] });
});

test('two halves of one position are the same, though their rough shapes differ a little', () => {
  // The two halves of a mug, filmed from different sides through smeared pictures.
  expect(looksTheSame({ pattern: 0.48, shape: 0.049, alike: 0.44 })).toBe(true);
  // The most alike that a turned object was, and one that only a few spots speak for.
  expect(looksTheSame({ pattern: 0.68, shape: 0.018, alike: 0.28 })).toBe(false);
  expect(looksTheSame({ pattern: 0.4, shape: 0.03, alike: 0.1 })).toBe(false);
});

test('the next best way is taken only when the best one contradicts itself and that one does not', () => {
  const [best, second, third] = [{ odd: 0, misfit: -12 }, { odd: 1, misfit: 2 }, { odd: -1, misfit: 9 }];
  const tried: unknown[] = [];
  const good = (way: { odd: number; misfit: number }) => { tried.push(way); return way.odd < 0 && way.misfit <= 10; };
  expect(fallBack(best, [() => second, () => third], good)).toBe(third);
  expect(fallBack(best, [() => second], good)).toBe(best);
  expect(fallBack(best, [() => ({ odd: -1, misfit: 30 })], good)).toBe(best);
  expect(fallBack(best, [() => third, () => ({ odd: -1, misfit: 8 })], good)).toBe(best);
  tried.length = 0;
  expect(fallBack(third, [() => second], good)).toBe(third);
  expect(tried).toEqual([third]);
});

const HALF: Vec3 = [0.5, 0.3, 0.2];
/** A box filmed all around. */
function part(from: number): Part {
  const shots = ring(10, 1.3, from, from + 324).map((camera, i) => shoot(HALF, camera, camera, i));
  const place = placeOf(shots, []);
  const views = shots.map((shot) => viewOf(shot, 128));
  const maps = trueDepths(HALF, views);
  const grid = carve(shots, place, 64);
  const points = pointsOn(joinDepths(maps, place, grid, false), 1);
  return { shots, place, points, paint: paint(points, views, grid.cell), maps };
}
const side = ({ points, paint: colours, maps, place }: Part) => sideOf(points, colours, maps, place, 900, 10);
const halfTurn: Motion = { R: turnAround([0, 1, 0], Math.PI), t: [0, 0, 0] };

test('what the print told is not tried again, even where something else would fit', async () => {
  const [a, b] = [part(0), part(12)];
  const angle = async (parts: Part[]) => {
    const [first, second] = (await joinParts(parts, () => {})).motions;
    return degreesApart(first.R, second.R);
  };
  expect(await angle([a, b])).toBeLessThan(5);
  expect(await angle([{ ...a, turned: { bunch: 0, toFirst: STILL, pieced: false } }, { ...b, turned: { bunch: 0, toFirst: halfTurn, pieced: false } }])).toBeGreaterThan(175);
}, 60_000);

test('of two ways that fill the same outline, the one whose print matches fits better', () => {
  const sides = [side(part(0)), side(part(12))];
  expect(misfitOf(sides, [STILL, STILL])).toBeLessThan(misfitOf(sides, [STILL, halfTurn]) - 5);
});

test('a box can also be joined the wrong way round, and that way is kept for later', async () => {
  const { motions, others } = await joinParts([part(0), part(12)], () => {});
  expect(degreesApart(motions[0].R, motions[1].R)).toBeLessThan(5);
  expect(others.length).toBeGreaterThan(0);
  for (const [first, second] of others) expect(degreesApart(first.R, second.R)).toBeGreaterThan(20);
}, 60_000);

test('two positions that the print put together stay together when others join them', async () => {
  const [a, b, c] = [part(0), part(12), part(24)];
  const told = (one: Part, toFirst: Motion): Part => ({ ...one, turned: { bunch: 1, toFirst, pieced: false } });
  // The print is wrong here, so that the two would rather lie otherwise.
  const { motions } = await joinParts([a, told(b, STILL), told(c, halfTurn)], () => {});
  expect(degreesApart(motions[1].R, motions[2].R)).toBeGreaterThan(170);
}, 60_000);
