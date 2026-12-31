import { expect, it } from 'vitest';
import { carve } from '../grid';
import { paint } from '../paint/paint';
import { placeOf } from '../place';
import { viewOf } from '../shot';
import { evenTurns, gist, isSure, layAll, layer, moments, newlyShown, mostlyFilmed, partsOf, refine, type Known } from './strays';
import { joinDepths, pointsOn } from '../surface/surface';
import { lookAt, ring, shoot, trueDepths } from '../testBox';
import { chain, degreesApart, STILL, turn, turnAround, undo, type Motion, type Vec3 } from '../vec';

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

it('lays each picture by itself when the object was turned in between', () => {
  const box = known();
  const [before, after] = [from([1.6, 1.3, 1.7]), from([1.9, 1.3, -1.7])];
  // The phone stood still, so the room says that nothing changed.
  const laid = layAll(box, [before, after].map((pose, i) => ({ picture: i, view: picture(pose), room: before })));
  expect(degreesApart(laid[0]!.pose.R, before.R)).toBeLessThan(5);
  expect(degreesApart(laid[1]!.pose.R, after.R)).toBeLessThan(5);
}, 60_000);

/** A box that is green towards +x and red towards +y, grey elsewhere, and pictures of it that show only one of the colours. */
function coloured() {
  const box = known();
  // The side towards +x is green and the one towards +y red. The rest is grey.
  const [green, red, grey] = [[0.1, 0.6, 0.1], [0.7, 0.1, 0.1], [0.5, 0.5, 0.5]];
  const { count, facing } = box.points;
  for (let i = 0; i < count; i++) box.paint.colour.set(facing[i * 3] > 0.7 ? green : facing[i * 3 + 1] > 0.7 ? red : grey, i * 3);
  box.paint.filmed.fill(1);
  const shown = (pose: Motion, side: number[], axis: number) => {
    const view = picture(pose);
    const { camera: { f, cx, cy }, size, rgb } = view;
    const eye = undo(pose).t;
    for (let q = 0; q < size * size; q++) {
      const ray = turn(undo(pose).R, [((q % size) - cx) / f, (Math.floor(q / size) - cy) / f, 1]);
      const far = (HALF[axis] - eye[axis]) / ray[axis];
      const hit = ray.map((v, k) => eye[k] + v * far);
      const onSide = hit.every((v, k) => k === axis || Math.abs(v) < HALF[k]);
      rgb.set((onSide ? side : grey).map((v) => v * 255), q * 3);
    }
    return view;
  };
  return { box, shown, red, green };
}

it('asks all pictures of a moment which way the object lay, when each of them allows two', () => {
  const { box, shown, red, green } = coloured();
  const [a, b] = [from([0, 2.2, 1.6]), from([2.2, 0, 1.6])];
  const [redSide, greenSide] = [{ picture: 0, view: shown(a, red, 1), room: a }, { picture: 1, view: shown(b, green, 0), room: b }];
  expect(layAll(box, [redSide])).toEqual([null]);
  expect(layAll(box, [greenSide])).toEqual([null]);
  const laid = layAll(box, [redSide, greenSide]);
  expect(degreesApart(laid[0]!.pose.R, a.R)).toBeLessThan(5);
  expect(degreesApart(laid[1]!.pose.R, b.R)).toBeLessThan(5);
  // Of a longer moment only some are asked. The others follow them.
  const longer = layAll(box, [redSide, redSide, redSide, greenSide, greenSide, greenSide]);
  longer.forEach((way, i) => expect(degreesApart(way!.pose.R, (i < 3 ? a : b).R)).toBeLessThan(5));
}, 60_000);

/** A picture from here of that box, with all the colours it has. */
function painted(pose: Motion) {
  const view = picture(pose);
  const { camera: { f, cx, cy }, size, rgb } = view;
  const eye = undo(pose).t;
  for (let q = 0; q < size * size; q++) {
    const ray = turn(undo(pose).R, [((q % size) - cx) / f, (Math.floor(q / size) - cy) / f, 1]);
    const axis = ray.map((v, k) => (-Math.sign(v) * HALF[k] - eye[k]) / v).reduce((best, far, k, all) => (far > all[best] ? k : best), 0);
    const side = axis === 0 && ray[0] < 0 ? [0.1, 0.6, 0.1] : axis === 1 && ray[1] < 0 ? [0.7, 0.1, 0.1] : [0.5, 0.5, 0.5];
    rgb.set(side.map((v) => v * 255), q * 3);
  }
  return view;
}

it('does not take over how the object lay from before it was turned', () => {
  const { box, shown, red } = coloured();
  const after = from([0, 2.2, 1.6]);
  // The red side looks the same upside down. Before the turn the object lay close to that wrong way.
  const wrong = chain(after, { R: turnAround([0, 1, 0], Math.PI), t: [0, 0, 0] });
  const before = chain(wrong, { R: turnAround([0, 0, 1], 0.5), t: [0, 0, 0] });
  const [sure, unsure] = [{ picture: 0, view: painted(before), room: STILL, lay: 0 }, { picture: 2, view: shown(after, red, 1), room: STILL, lay: 1 }];
  const laid = layAll(box, [sure, { ...sure, picture: 1 }, unsure]);
  expect(degreesApart(laid[0]!.pose.R, before.R)).toBeLessThan(5);
  expect(laid[2]).toBeNull();
}, 60_000);

it('only checks a picture where it was laid before, and drops it when it fits worse there by now', () => {
  const box = known();
  const pose = from([1.6, 1.3, 1.7]);
  const stray = { picture: 0, view: picture(pose) };
  const laid = layer(box)(stray.view)!;
  const again = layAll(box, [{ ...stray, laid }])[0]!;
  expect(degreesApart(again.pose.R, pose.R)).toBeLessThan(3);
  expect(again.lead).toBe(laid.lead);
  // Meanwhile it turned out that the object looks different there.
  const other = { ...box, paint: { ...box.paint, colour: box.paint.colour.map((_, i, all) => all[i - (i % 3) + ((i + 1) % 3)]) } };
  expect(layAll(other, [{ ...stray, laid }])).toEqual([null]);
}, 60_000);

it('shares out the pictures by moment, and tells workers no more than they need', () => {
  expect(moments([3, 4, 7, 9, 10].map((picture) => ({ picture }))).map((some) => some.map(({ picture }) => picture))).toEqual([[3, 4], [7], [9, 10]]);
  const box = known();
  const less = gist(box);
  expect(less.points.count).toBeLessThan(5001);
  const pose = from([1.6, -2, 1.7]);
  expect(degreesApart(layer(less)(picture(pose))!.pose.R, pose.R)).toBeLessThan(3);
}, 60_000);

it('tells apart what was turned from one picture to the next, but not for want of knowing', () => {
  const lay = [1, 1, 2, 2, undefined, 2, undefined, 3, undefined];
  expect(partsOf(lay.map((lay, picture) => ({ picture, lay }))).map((some) => some.map(({ picture }) => picture))).toEqual([[0, 1], [2, 3, 4, 5, 6], [7, 8]]);
});

it('knows whether most of the object was filmed', () => {
  const filmed = (share: number) => ({ filmed: Uint8Array.from({ length: 100 }, (_, i) => (i < share * 100 ? 1 : 0)) });
  expect(mostlyFilmed(filmed(0.6))).toBe(false);
  expect(mostlyFilmed(filmed(0.8))).toBe(true);
  expect(mostlyFilmed({ filmed: new Uint8Array(0) })).toBe(false);
});

it('stops trying once every way was in vain from where it is', () => {
  let asked = 0;
  const { pose, misfit } = refine(({ R, t }) => {
    asked++;
    return Math.abs(t[0] - 0.2) + Math.abs(t[1]) + Math.abs(t[2] - 1) + degreesApart(R, STILL.R);
  }, { ...STILL, t: [0, 0, 1] }, 0.1, 0.1);
  expect(pose.t[0]).toBeCloseTo(0.2, 9);
  expect(misfit).toBeLessThan(1e-6);
  // Two moves, 5 ways in vain before each of them and all 6 after the last, each to both sides. The first move comes after 3.
  expect(asked).toBe(1 + 6 + 1 + 10 + 1 + 12);
});
