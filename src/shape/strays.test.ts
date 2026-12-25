import { expect, it } from 'vitest';
import { carve } from './grid';
import { paint } from './paint';
import { placeOf } from './place';
import { viewOf } from './shot';
import { evenTurns, gist, isSure, layAll, layer, moments, newlyShown, type Known } from './strays';
import { joinDepths, pointsOn } from './surface';
import { lookAt, ring, shoot, trueDepths } from './testBox';
import { chain, degreesApart, turnAround, type Motion, type Vec3 } from './vec';

const HALF: Vec3 = [0.5, 0.4, 0.3];

/** A box filmed all around from above, so that nobody knows its underside. */
function known(half = HALF): Known {
  const shots = ring(14, 1.3).map((camera, i) => shoot(half, camera, camera, i));
  const place = placeOf(shots, []);
  const views = shots.map((shot) => viewOf(shot, 128));
  const grid = carve(shots, place, 64);
  const points = pointsOn(joinDepths(trueDepths(half, views), place, grid), 1);
  return { points, paint: paint(points, views, grid.cell), middle: place };
}
/** Seen from here, and with the phone rolled a little. */
const from = (at: Vec3): Motion => chain({ R: turnAround([0, 0, 1], 0.4), t: [0, 0, 0] }, lookAt(at));
const picture = (pose: Motion, half = HALF) => viewOf(shoot(half, pose, { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] }, 0), 128);

it('tries turns that leave no large gap', () => {
  const turns = evenTurns(3000);
  for (const R of [turnAround([1, 0, 0], 2), turnAround([0, 1, 0], -1.2), turnAround([0, 0, 1], 3)]) {
    expect(Math.min(...turns.map((other) => degreesApart(other, R)))).toBeLessThan(13);
  }
});

it('sees how the object lay in a single picture, even of a side that was never filmed', () => {
  const box = known();
  for (const at of [[1.6, -2, 1.7], [-2, -1.8, 1.1], [2.2, 1.3, -1.6]] as Vec3[]) {
    const pose = from(at);
    const laid = layer(box)(picture(pose))!;
    expect(degreesApart(laid.pose.R, pose.R)).toBeLessThan(3);
    expect(Math.hypot(...laid.pose.t.map((v, k) => v - pose.t[k]))).toBeLessThan(0.2); // Lining up the outlines does the rest.
    expect(laid.lead).toBeGreaterThan(0.05);
  }
}, 60_000);

it('knows when a picture shows something new', () => {
  const box = known();
  expect(newlyShown(box, lookAt([1.6, -2, 1.7]))).toBeGreaterThan(0.1);
  expect(newlyShown(box, lookAt([1.6, 2, 1.7]))).toBeLessThan(0.01);
}, 60_000);

it('does not take something else for the object', () => {
  const box = known();
  const pose = from([1.6, -2, 1.7]);
  const right = layer(box)(picture(pose))!;
  const wrong = layer(box)(picture(pose, [0.5, 0.1, 0.1]))!;
  expect(wrong.misfit).toBeGreaterThan(right.misfit * 2);
}, 60_000);

it('believes the fits that were right in scans with known answers, and none that were wrong', () => {
  // A box, a figure, a sneaker and a real cube, all at most 3 degrees off.
  for (const [misfit, lead] of [[0.41, 0.07], [0.57, 0.63], [0.53, Infinity], [0.51, 0.08]]) expect(isSure({ misfit, lead })).toBe(true);
  // Two of a basket and one of a mug, 134, 32 and 147 degrees off.
  for (const [misfit, lead] of [[0.57, 0.06], [0.66, 0.06], [0.7, 0.08]]) expect(isSure({ misfit, lead })).toBe(false);
});

/** Every side the same grey, except one that nobody filmed: then a picture says too little. */
const plain = (box: Known): Known => ({ ...box, paint: { ...box.paint, colour: box.paint.colour.map(() => 0.5) } });

it('leaves out what fits in more than one way', () => {
  const cube: Vec3 = [0.4, 0.4, 0.4];
  const grey = plain(known(cube));
  const view = picture(from([1.6, 2, 1.7]), cube);
  view.rgb.fill(128);
  expect(layAll(grey, [{ picture: 0, view }])).toEqual([null]);
}, 60_000);

/** Only the green side keeps its colour. */
function onlyGreen<C extends ArrayLike<number> & { [i: number]: number }>(colours: C, grey: number): C {
  for (let i = 0; i < colours.length; i += 3) {
    if (colours[i + 1] > 1.4 * Math.max(colours[i], colours[i + 2])) continue;
    colours[i] = colours[i + 1] = colours[i + 2] = grey;
  }
  return colours;
}

it('lets a sure picture help the one beside it, but not when the object was turned in between', () => {
  const box = known();
  onlyGreen(box.paint.colour, 0.5);
  box.paint.filmed.fill(1); // Or the side that nobody filmed would tell.
  const [green, other] = [from([1.6, 1.3, 1.7]), from([1.9, 1.3, -1.7])];
  const shown = (pose: Motion) => {
    const view = picture(pose);
    onlyGreen(view.rgb, 128);
    return view;
  };
  expect(layAll(box, [{ picture: 0, view: shown(other), room: other }])).toEqual([null]);
  const [a, b] = [{ picture: 0, view: shown(green), room: green }, { picture: 1, view: shown(other), room: other }];
  expect(degreesApart(layAll(box, [a, b])[1]!.pose.R, other.R)).toBeLessThan(5);
  expect(degreesApart(layAll(box, [b, a])[0]!.pose.R, other.R)).toBeLessThan(5);
  // The phone stood still, so the room says that nothing changed.
  expect(layAll(box, [a, { ...b, room: green }])[1]).toBeNull();
}, 60_000);

it('shares out the pictures by moment, and tells workers no more than they need', () => {
  expect(moments([3, 4, 7, 9, 10].map((picture) => ({ picture }))).map((some) => some.map(({ picture }) => picture))).toEqual([[3, 4], [7], [9, 10]]);
  const box = known();
  const less = gist(box);
  expect(less.points.count).toBeLessThan(5001);
  const pose = from([1.6, -2, 1.7]);
  expect(degreesApart(layer(less)(picture(pose))!.pose.R, pose.R)).toBeLessThan(3);
}, 60_000);
