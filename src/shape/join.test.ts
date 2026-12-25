import { expect, test } from 'vitest';
import { sideOf } from './fit';
import { carve } from './grid';
import { fallBack, hintedByPrint, joinParts, looksTheSame, weightOf, type Part } from './join';
import { paint } from './paint';
import { placeOf } from './place';
import { viewOf } from './shot';
import { joinDepths, pointsOn } from './surface';
import { ring, shoot, trueDepths } from './testBox';
import { chain, degreesApart, STILL, turnAround, undo, type Motion, type Vec3 } from './vec';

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

test('when the best way contradicts itself, the one that fits best once lined up is taken', () => {
  const pick = (best: { price: number; good: boolean }, ...others: { price: number; good: boolean }[]) => fallBack(best, others.map((way) => () => way), ({ good }) => good, ({ price }) => price);
  // The back of a real carton looks like its front, so before lining up one folded onto the other was best.
  const [folded, right] = [{ price: 60.6, good: false }, { price: 12.6, good: true }];
  expect(pick(folded, right)).toBe(right);
  // Mugs turned in six steps. In the right way one position stuck out by a hair, and in the wrong one nothing did.
  const [hair, turned] = [{ price: -1.2, good: false }, { price: 6.9, good: true }];
  expect(pick(hair, turned)).toBe(hair);
  const [wrong, second, third] = [{ price: 14.7, good: false }, { price: -0.6, good: false }, { price: 2.8, good: false }];
  expect(pick(wrong, third, second)).toBe(second);
});

test('no other way is lined up while the best one is good', () => {
  const best = { price: 9 };
  expect(fallBack(best, [() => { throw new Error('not needed'); }], () => true, ({ price }) => price)).toBe(best);
});

const HALF: Vec3 = [0.5, 0.3, 0.2];
/** A box filmed all around. */
function part(from: number, round = 324): Part {
  const shots = ring(10, 1.3, from, from + round).map((camera, i) => shoot(HALF, camera, camera, i));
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
  expect(weightOf(sides, [STILL, STILL]).misfit).toBeLessThan(weightOf(sides, [STILL, halfTurn]).misfit - 5);
});

test('two positions that share nothing do not fit better than two that do', () => {
  /** The same box, seen from one side only. */
  const front = part(0, 30);
  const [together, apart] = [STILL, halfTurn].map((motion) => weightOf([side(front), side(front)], [STILL, motion]).price);
  expect(apart).toBeGreaterThan(together + 10);
  // Many right ones have as much, so nothing may be won by hiding from each other.
  expect(apart).toBeGreaterThan(12);
});

/** A box filmed from further up, with only this share of its colour, that lay as `lay` says. */
function laid(half: Vec3, height: number, lay: Motion, from: number, colour = 1): Part {
  const shots = ring(14, height, from, from + 324).map((camera, i) => shoot(half, chain(camera, lay), camera, i + from * 100));
  for (const { rgba } of shots) {
    for (let q = 0; q < rgba.length; q += 4) {
      const gray = (rgba[q] + rgba[q + 1] + rgba[q + 2]) / 3;
      for (let c = 0; c < 3; c++) rgba[q + c] = gray + (rgba[q + c] - gray) * colour;
    }
  }
  const place = placeOf(shots, []);
  const views = shots.map((shot) => viewOf(shot, 128));
  const maps = trueDepths(half, views);
  const points = pointsOn(joinDepths(maps, place, carve(shots, place, 48), false), 1);
  return { shots, place, points, paint: paint(points, views, 0), maps };
}
const upsideDown: Motion = { R: turnAround([1, 0, 0], Math.PI), t: [0, 0, 0] };

test('a flat thing filmed from above and turned over is right, though nearly nothing shows in both', async () => {
  const { motions, misfit } = await joinParts([laid([0.5, 0.06, 0.35], 4, STILL, -162), laid([0.5, 0.06, 0.35], 4, upsideDown, -161)], () => {});
  expect(degreesApart(motions[1].R, upsideDown.R)).toBeLessThan(6);
  // Nothing contradicts it. That little speaks for it only matters while there is another way.
  expect(misfit).toBeLessThan(8);
}, 60_000);

test('a wrong hint from the print does not keep the right way from being tried', async () => {
  const box: Vec3 = [0.5, 0.3, 0.2];
  const [a, b] = [laid(box, 1.3, STILL, 0, 0.35), laid(box, 1.3, upsideDown, 5, 0.35)];
  const parts = [{ ...a, turned: { bunch: 0, toFirst: STILL, pieced: false } }, { ...b, turned: { bunch: 1, toFirst: STILL, pieced: false, likely: [{ bunch: 0, motion: halfTurn, matching: 60 }] } }];
  expect(degreesApart((await joinParts(parts, () => {})).motions[1].R, upsideDown.R)).toBeLessThan(3);
}, 60_000);

test('the same hint is tried once, though both bunches know it', () => {
  const likely = (bunch: number, degrees: number) => ({ bunch, motion: { R: turnAround([0, 1, 0], (degrees * Math.PI) / 180), t: [0, 0, 0] as Vec3 }, matching: 50 + degrees });
  const one = { turned: { bunch: 0, toFirst: STILL, pieced: false, likely: [likely(1, -60)] } };
  const other = { turned: { bunch: 1, toFirst: STILL, pieced: false, likely: [likely(0, 60), likely(0, 61), likely(0, 180)] } };
  expect(hintedByPrint(one, other).map(({ matches }) => matches)).toEqual([230, 111]);
});

test('what the print makes likely is known from both sides, wherever the position lay in its bunch', () => {
  const [a, b] = [turnAround([0, 1, 0], 0.3), turnAround([0, 1, 0], 0.5)].map((R): Motion => ({ R, t: [0, 0, 0] }));
  const way: Motion = { R: turnAround([0, 1, 0], 1), t: [0, 0, 0] };
  const likely = [{ bunch: 0, motion: way, matching: 80 }];
  const one = { turned: { bunch: 0, toFirst: a, pieced: false, likely: [] } };
  const other = { turned: { bunch: 1, toFirst: b, pieced: false, likely } };
  // Into its own bunch, over to the other, and out to where that one lay.
  const expected = turnAround([0, 1, 0], 0.5 + 1 - 0.3);
  const [found, ...more] = hintedByPrint(one, other);
  expect(more).toHaveLength(0);
  expect(found).toMatchObject({ matches: 80, printed: true });
  expect(degreesApart(found.R, expected)).toBeLessThan(0.01);
  expect(degreesApart(hintedByPrint(other, one)[0].R, undo({ R: expected, t: [0, 0, 0] }).R)).toBeLessThan(0.01);
  expect(hintedByPrint(one, { turned: { ...other.turned, likely: [{ ...likely[0], bunch: 5 }] } })).toEqual([]);
  expect(hintedByPrint({}, other)).toEqual([]);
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

