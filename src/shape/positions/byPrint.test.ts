import { describe, expect, it } from 'vitest';
import { clearlyBest, gatherByPrint, isLikely, sureWay, SURELY, together, type Gathered, type Pictures, type PrintView } from './byPrint';
import { FEWER, lookAlikes, type ObjectFeatures } from '../cameras/features';
import { add, chain, degreesApart, dice, dot, move, multiply, normalize, positionOf, scale, STILL, subtract, turn, turnAround, undo, type Motion, type Vec3 } from '../vec';

// A carton with the same print on its front and back, but for the lower part.

const [WIDTH, HEIGHT, FOCAL] = [240, 320, 380];
const HALF: Vec3 = [0.45, 0.65, 0.3];
const SPOTS = 70;
/** Below this the back is not like the front. */
const SAME_ABOVE = 0.4;

/** Front, right, back and left: which way it faces, which way its print runs, and half its width. */
const SIDES = [
  { out: [0, 0, 1], along: [1, 0, 0], far: HALF[2], wide: HALF[0] },
  { out: [1, 0, 0], along: [0, 0, -1], far: HALF[0], wide: HALF[2] },
  { out: [0, 0, -1], along: [-1, 0, 0], far: HALF[2], wide: HALF[0] },
  { out: [-1, 0, 0], along: [0, 0, 1], far: HALF[0], wide: HALF[2] },
] as { out: Vec3; along: Vec3; far: number; wide: number }[];

/** Whose print is at a height on a side, from 0 to 1. */
const printOf = (side: number, v: number) => (side === 2 && v < SAME_ABOVE ? 0 : side);

const random = dice(11);
const lattice = Array.from({ length: 4 * 64 * 64 }, () => random());
/** Smooth blots about as large as letters. */
function shade(side: number, u: number, v: number): number {
  const print = printOf(side, v);
  const [x, y] = [u * 24, v * 34];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const at = (a: number, b: number) => lattice[print * 4096 + (b & 63) * 64 + (a & 63)];
  const [p, q] = [x - i, y - j];
  return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q;
}

const looks = SIDES.map(() => Array.from({ length: SPOTS }, () => ({ u: 0.05 + random() * 0.9, v: 0.05 + random() * 0.9, look: Array.from({ length: 128 }, () => Math.floor(random() * 256)) })));
const spots = SIDES.flatMap(({ out, along, far, wide }, side) =>
  looks[side].map((own, k) => {
    const { u, v, look } = printOf(side, looks[0][k].v) === 0 ? looks[0][k] : own.v < SAME_ABOVE && side === 2 ? { ...own, v: 1 - own.v } : own;
    return { at: add(add(scale(out, far), scale(along, (u * 2 - 1) * wide)), [0, (v * 2 - 1) * HALF[1], 0]), out, look };
  }),
);

/** `camera` looks at the carton as it stands in the room, where `lay` put it. */
function picture(camera: Motion, lay: Motion = STILL): PrintView {
  const real = chain(camera, lay);
  const from = positionOf(real);
  const gray = new Uint16Array(WIDTH * HEIGHT).fill(32768);
  const mask = new Uint8Array(WIDTH * HEIGHT);
  const back = undo(real).R;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const way = turn(back, [(x + 0.5 - WIDTH / 2) / FOCAL, (y + 0.5 - HEIGHT / 2) / FOCAL, 1]);
      SIDES.forEach(({ out, along, far, wide }, side) => {
        if (dot(way, out) >= 0) return;
        const hit = add(from, scale(way, (far - dot(from, out)) / dot(way, out)));
        const [u, v] = [(dot(hit, along) / wide + 1) / 2, (hit[1] / HALF[1] + 1) / 2];
        if (u < 0 || u > 1 || v < 0 || v > 1) return;
        gray[y * WIDTH + x] = Math.round(shade(side, u, v) * 65535);
        mask[y * WIDTH + x] = 255;
      });
    }
  }
  const seen = spots.filter(({ at, out }) => dot(normalize(subtract(from, at)), out) > 0.35);
  const rays = seen.map(({ at }) => {
    const [x, y, z] = move(real, at);
    return [x / z + ((random() - 0.5) * 0.6) / FOCAL, y / z + ((random() - 0.5) * 0.6) / FOCAL, 1] as Vec3;
  });
  const object: ObjectFeatures = {
    n: seen.length,
    x: Float32Array.from(rays, ([x]) => x * FOCAL + WIDTH / 2),
    y: Float32Array.from(rays, ([, y]) => y * FOCAL + HEIGHT / 2),
    scale: new Float32Array(seen.length),
    angle: new Float32Array(seen.length),
    look: Uint8Array.from(seen.flatMap(({ look }) => look)),
    tint: new Float32Array(seen.length * 3),
  };
  const colours = new Uint8Array(Math.floor(WIDTH / FEWER) * Math.floor(HEIGHT / FEWER) * 3).fill(120);
  return { camera, object, rays, gray, colours, outline: { mask, width: WIDTH, height: HEIGHT } };
}

function all(views: PrintView[]): Pictures {
  return { views, matches: (i, j) => lookAlikes(views[i].object, views[j].object), focal: FOCAL, width: WIDTH, height: HEIGHT, lens: { k1: 0, k2: 0 } };
}

const about = (degrees: number): Motion => ({ R: turnAround([0, 1, 0], (degrees * Math.PI) / 180), t: [0, 0, 0] });
/** On a ring around the carton, a little above it. */
const cameraAt = (degrees: number): Motion => chain({ R: turnAround([1, 0, 0], 0.35 + Math.PI), t: [0, 0, 2.6] }, about(degrees));
const numbers = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/** Pictures of the carton turned by `step` degrees `count` times, `each` from places 10 degrees apart. */
function turnedBy(step: number, count: number, each: number) {
  const lay = numbers(0, count).map((n) => about(n * step));
  const views = lay.flatMap((motion) => numbers(0, each).map((k) => picture(cameraAt((k - (each - 1) / 2) * 10), motion)));
  return { lay, pictures: all(views), groups: lay.map((_, n) => numbers(n * each, (n + 1) * each)) };
}

/** The furthest that any group is from how it really lay, in degrees. */
function worst({ groups }: Gathered, lay: Motion[], each: number): number {
  const real = (view: number) => lay[Math.floor(view / each)];
  const first = groups[0];
  return Math.max(...groups.map(({ views, motion }) => degreesApart(multiply(motion.R, undo(first.motion).R), multiply(real(views[0]).R, undo(real(first.views[0])).R))));
}

describe('gatherByPrint', () => {
  it('puts together a carton turned round in many small steps, without folding the back onto the front', () => {
    const { lay, pictures, groups } = turnedBy(45, 8, 3);
    const found = gatherByPrint(pictures, groups);
    expect(found).toHaveLength(1);
    expect(found[0].groups.flatMap(({ views }) => views)).toHaveLength(24);
    expect(worst(found[0], lay, 3)).toBeLessThan(2);
  }, 30_000);

  it('does not take the back for the front when nothing in between was seen', () => {
    const { pictures, groups } = turnedBy(180, 2, 3);
    expect(gatherByPrint(pictures, groups).map(({ groups: one }) => one.length)).toEqual([1, 1]);
  });

  it('passes on what is likely, when too much contradicts it to be sure', () => {
    const { lay, pictures, groups } = turnedBy(40, 2, 8);
    // Glare hides the lower part of the print once it is turned.
    const blots = Array.from({ length: 4096 }, dice(3));
    for (const i of groups[1]) {
      const { gray, outline: { mask } } = pictures.views[i];
      for (let q = Math.floor(HEIGHT * 0.6) * WIDTH; q < gray.length; q++) if (mask[q] > 127) gray[q] = Math.round(65535 * blots[(Math.floor(q / WIDTH / 5) % 64) * 64 + Math.floor((q % WIDTH) / 5)]);
    }
    const [{ likely: there }, { likely: back }] = gatherByPrint(pictures, groups);
    expect(there.length).toBeGreaterThan(0);
    expect(back).toHaveLength(there.length);
    const real = chain(lay[1], undo(lay[0])).R;
    for (const { other, motion } of there) expect([other, degreesApart(motion.R, real) < 2]).toEqual([1, true]);
    for (const { other, motion } of back) expect([other, degreesApart(motion.R, undo({ R: real, t: [0, 0, 0] }).R) < 2]).toEqual([0, true]);
  }, 30_000);

  it('adds single pictures to what is known', () => {
    const lay = [STILL, about(25), about(-20)];
    const views = [...numbers(0, 5).map((k) => picture(cameraAt(k * 10 - 20))), picture(cameraAt(0), lay[1]), picture(cameraAt(0), lay[2])];
    const [found, ...more] = gatherByPrint(all(views), [numbers(0, 5), [5], [6]]);
    expect(more).toHaveLength(0);
    for (const { views: [view], motion } of found.groups) expect(degreesApart(motion.R, view < 5 ? STILL.R : lay[view - 4].R)).toBeLessThan(1.5);
    expect(found.groups).toHaveLength(3);
  });

  it('checks cameras found in another way, and drops a wrong one', () => {
    const cameras = numbers(0, 8).map((k) => cameraAt(k * 8));
    const views = cameras.map((camera) => picture(camera));
    const start = new Map(cameras.map((camera, i) => [i, i === 3 ? chain(camera, about(20)) : camera]));
    const pictures = all(views.map((view) => ({ ...view, camera: STILL })));
    const [found] = gatherByPrint(pictures, numbers(0, 8).map((i) => [i]), start);
    expect(found.inRoom).toBe(false);
    const placed = new Map(found.groups.map(({ views: [view], motion }) => [view, motion]));
    for (const [view, motion] of placed) expect(degreesApart(multiply(motion.R, undo(placed.get(0)!).R), multiply(cameras[view].R, undo(cameras[0]).R))).toBeLessThan(2);
    expect(placed.size).toBeGreaterThanOrEqual(7);
  });
});

describe('which way is sure', () => {
  // As measured on the real juice box, whose front and back look nearly the same.
  const folded = { motion: STILL, matching: 702, score: 7.05, fits: false, right: 147, wrong: 41, unknown: 0, agree: 89, differ: 12 };
  const true_ = { motion: STILL, matching: 69, score: 1.44, fits: true, right: 22, wrong: 10, unknown: 0, agree: 34, differ: 3 };
  const nothing = { motion: STILL, matching: 9, score: 0, fits: true, right: 0, wrong: 0, unknown: 0, agree: 0, differ: 0 };

  it('believes print that agrees in many places, even when each picture alone tells little', () => {
    expect(sureWay([folded, true_])).toBe(true_);
    expect(sureWay([folded, true_, nothing])).toBe(true_);
  });
  it('does so before single pictures are added, because one of those on the wrong side hides it', () => {
    expect(sureWay([folded, true_], 3)).toBe(true_);
    expect(sureWay([folded, { ...true_, agree: 14 }], 3)).toBeNull();
  });
  it('doubts it when another way agrees nearly as much, or when few places do', () => {
    expect(sureWay([true_, { ...true_, score: 1.2, agree: 25 }])).toBeNull();
    // The most that a wrong way reached in 17 test scans was 10 places.
    expect(sureWay([{ ...true_, agree: 10 }])).toBeNull();
    expect(sureWay([{ ...true_, score: -1 }])).toBeNull();
  });
});

describe('which way is worth a closer look', () => {
  // A mug turned in steps of 60 degrees. With many pictures of each, a few places contradict even the right way.
  it('is one that far more speaks for than against', () => {
    expect(isLikely({ score: 7.2, agree: 36, differ: 11 })).toBe(true);
    expect(isLikely({ score: 8.8, agree: 44, differ: 5 })).toBe(true);
  });

  it('is not one with as much against it, or with next to nothing for it', () => {
    expect(isLikely({ score: -5.8, agree: 30, differ: 49 })).toBe(false);
    expect(isLikely({ score: 5.1, agree: 37, differ: 15 })).toBe(false);
    expect(isLikely({ score: 3.3, agree: 6, differ: 0 })).toBe(false);
  });
});

describe('what pictures say together', () => {
  const say = (...values: number[]) => together(new Map(values.map((value, i) => [i, value])));

  it('is not outvoted by many from the same side that each say a little', () => {
    expect(Math.abs(say(-0.5, -0.5, -0.6, -0.7, -0.7, -0.5, -0.5))).toBeLessThan(SURELY);
    expect(say(-0.5, -0.5, -0.6, -0.7, -0.5, 6)).toBeGreaterThan(0);
  });

  it('counts what two say clearly', () => {
    expect(say(-4, -4)).toBeLessThan(-SURELY);
    expect(say(4, 4)).toBeGreaterThan(SURELY);
  });

  it('leaves out those that say next to nothing', () => {
    expect(say(-3, 0, 0.1, 0, -0.1)).toBe(-3);
  });
});

describe('where a picture belongs that goes with two bunches', () => {
  // Pictures 8 and 31 of a scan of the juice box whose halves could not be joined by print.
  const way = { motion: STILL, matching: 40, fits: true, wrong: 0, unknown: 1, differ: 0 };
  const [there, elsewhere] = [{ ...way, score: 21, right: 14, agree: 48 }, { ...way, score: 10.7, right: 7, agree: 8, unknown: 7 }];

  it('is with the one it agrees with in far more places', () => {
    expect(clearlyBest([elsewhere, there])).toBe(there);
    expect(clearlyBest([there])).toBe(there);
  });

  it('stays open when it agrees with both, or when much of it is unknown', () => {
    expect(clearlyBest([there, { ...there, agree: 30 }])).toBeNull();
    expect(clearlyBest([{ ...there, unknown: 9 }])).toBeNull();
    expect(clearlyBest([{ ...there, wrong: 3 }])).toBeNull();
    expect(clearlyBest([])).toBeNull();
  });
});
