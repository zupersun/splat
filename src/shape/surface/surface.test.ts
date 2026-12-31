import { describe, expect, it } from 'vitest';
import { carve } from '../grid';
import { placeOf } from '../place';
import { viewOf } from '../shot';
import { finishIf, inSteps, isInside, joinDepths, joinInSteps, pointsOn, prepareToJoin, strandsIn } from './surface';
import { ring, shoot, trueDepths, type Looks } from '../testBox';
import type { Vec3 } from '../vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];

it('fills the outlines, even where the depths say that something is missing', () => {
  const shots = [...ring(12, 0.6), ...ring(8, 2, 10)].map((camera, i) => shoot(HALF, camera, camera, i));
  const maps = trueDepths(HALF, shots.map((shot) => viewOf(shot, 96)));
  // As on a plain, shiny wall: every picture measures the middle of the object too far away, and they agree.
  for (const { depth, view: { size } } of maps) {
    for (let q = 0; q < depth.length; q++) if (depth[q] && Math.abs(Math.floor(q / size) - size / 2) < size * 0.12) depth[q] += 0.12;
  }
  const place = placeOf(shots, []);
  const solid = joinDepths(maps, place, carve(shots, place, 64));
  let [inside, all] = [0, 0];
  for (const x of [-0.44, 0.44]) {
    for (const y of [-0.05, 0, 0.05]) {
      for (const z of [-0.14, 0.14]) {
        all++;
        if (isInside(solid, x, y, z)) inside++;
      }
    }
  }
  expect(inside / all).toBeGreaterThan(0.8);
  // And not more than that.
  for (const p of [[0.56, 0, 0], [0, 0.36, 0], [0, 0, 0.26]]) expect(isInside(solid, p[0], p[1], p[2])).toBe(false);
});

it('puts nothing where the pictures end', () => {
  const level = ring(12, 0).map((camera, i) => shoot(HALF, camera, camera, i));
  const above = ring(8, 12).map((camera, i) => shoot(HALF, camera, camera, 12 + i));
  // The level ones end right above the box. From above, what is over it hides in front of it.
  for (const shot of level) {
    const { camera: { R, t, f, cy }, size, rgba, edge } = shot;
    const top = Math.floor(Math.min(...[-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => {
      const at = [a * HALF[0], b * HALF[1], c * HALF[2]];
      const [y, z] = [1, 2].map((k) => R[3 * k] * at[0] + R[3 * k + 1] * at[1] + R[3 * k + 2] * at[2] + t[k]);
      return (f * y) / z + cy;
    }))))) - 1;
    for (let q = 0; q < top * size; q++) rgba[4 * q + 3] = 128;
    edge.top = top;
  }
  const shots = [...level, ...above];
  const place = placeOf(shots, []);
  const solid = joinDepths(trueDepths(HALF, shots.map((shot) => viewOf(shot, 96))), place, carve(shots, place, 64));
  expect(isInside(solid, 0, 0.27, 0)).toBe(true);
  for (const y of [0.36, 0.42, 0.48]) for (const side of [-1, 1]) expect(isInside(solid, 0, side * y, 0)).toBe(false);
});

it('pushes out a shallow dent that many pictures see close to their outlines', () => {
  const shots = [...ring(12, 0.6), ...ring(8, 2, 10)].map((camera, i) => shoot(HALF, camera, camera, i));
  const place = placeOf(shots, []);
  const grid = carve(shots, place, 64);
  const dented = trueDepths(HALF, shots.map((shot) => viewOf(shot, 96))).map((map) => {
    const { size } = map.view;
    return { ...map, depth: map.depth.map((d, q) => (d && Math.abs(Math.floor(q / size) - size / 2) < size * 0.12 ? d + 0.03 : d)) };
  });
  /** How far the surface lies too deep, on average, in the middle of both ends. */
  const tooDeep = (solid: ReturnType<typeof joinDepths>) => {
    const { count, at } = pointsOn(solid, 1);
    let [sum, all] = [0, 0];
    for (let i = 0; i < count; i++) {
      const [x, y, z] = at.subarray(3 * i, 3 * i + 3);
      if (Math.abs(x) < 0.25 || Math.abs(y) > 0.05 || Math.abs(z) > 0.12) continue;
      sum += HALF[0] - Math.abs(x);
      all++;
    }
    return sum / all;
  };
  expect(tooDeep(joinDepths(dented, place, grid, false))).toBeGreaterThan(0.007);
  // Filling only what lies well inside an outline changed nothing here.
  expect(tooDeep(joinDepths(dented, place, grid))).toBeLessThan(0.006);
});

it('closes a narrow hole that a few wrong depths bore', () => {
  const shots = [...ring(12, 0.6), ...ring(8, 2, 10)].map((camera, i) => shoot(HALF, camera, camera, i));
  const place = placeOf(shots, []);
  const maps = trueDepths(HALF, shots.map((shot) => viewOf(shot, 96)));
  // What shows a spot in the middle of the front measures it far too deep, and is not sure of it. Nobody else measures it.
  for (const { depth, clear, view: { size, camera: { R, t, f, cx, cy } } } of maps) {
    for (let q = 0; q < depth.length; q++) {
      const [x, y] = [(((q % size) + 0.5 - cx) / f) * depth[q] - t[0], ((Math.floor(q / size) + 0.5 - cy) / f) * depth[q] - t[1]];
      const at = [0, 1, 2].map((k) => R[k] * x + R[3 + k] * y + R[6 + k] * (depth[q] - t[2]));
      if (!depth[q] || Math.hypot(at[0], at[1]) > 0.055 || at[2] < 0.19) continue;
      depth[q] += 0.2;
      clear[q] = 0.08;
    }
  }
  const front = (z: number) => isInside(joinDepths(maps, place, carve(shots, place, 64)), 0, 0, z);
  expect(front(0.17)).toBe(true);
});

/** Pictures of the box from around and above, most of them of its front, and how the depths came out. `farther` makes some larger, by where on the box they lie, and `clear` says how clear they are. */
const AROUND = [...ring(12, 0.6), ...ring(8, 2, 10), ...ring(8, 0.3, -40, 40)];
type AtPlace = (at: Vec3, picture: number) => number;
function filmed(looks: Looks, { farther = () => 0, clear: clearAt = () => 1, half = HALF, cameras = AROUND }: { farther?: AtPlace; clear?: AtPlace; half?: Vec3; cameras?: typeof AROUND } = {}) {
  const shots = cameras.map((camera, i) => shoot(half, camera, camera, i, looks));
  const place = placeOf(shots, []);
  const maps = trueDepths(half, shots.map((shot) => viewOf(shot, 128)), looks);
  maps.forEach(({ depth, clear, view: { size, camera: { R, t, f, cx, cy } } }, j) => {
    for (let q = 0; q < depth.length; q++) {
      if (!depth[q]) continue;
      const [x, y, z] = [(((q % size) + 0.5 - cx) / f) * depth[q] - t[0], ((Math.floor(q / size) + 0.5 - cy) / f) * depth[q] - t[1], depth[q] - t[2]];
      const at = [0, 1, 2].map((k) => R[k] * x + R[3 + k] * y + R[6 + k] * z) as Vec3;
      clear[q] = clearAt(at, j);
      depth[q] += farther(at, j);
    }
  });
  const solid = joinDepths(maps, place, carve(shots, place, 80));
  return (x: number, y: number, z: number) => isInside(solid, x, y, z);
}

it('closes a wide hole that a highlight bored into a plain side, though all pictures measured it alike', () => {
  const inside = filmed({ plain: true }, { farther: ([x, y, z]) => (z > 0.19 && Math.hypot(x, y) < 0.12 ? 0.12 : 0) });
  for (const [x, y] of [[0, 0], [0.06, 0], [0, -0.06]]) expect(inside(x, y, 0.16)).toBe(true);
  // A plain flat side may bulge by up to two of the cubes, which are 0.02 here.
  expect(inside(0, 0, 0.25)).toBe(false);
});

it('closes a hole that the depths bored into a mirror, where every picture sees something else at another depth', () => {
  const inside = filmed({ mirror: true }, { farther: ([x, y, z], picture) => (z > 0.19 && Math.hypot(x, y) < 0.15 ? 0.04 + 0.28 * ((picture * 0.618) % 1) : 0) });
  for (const [x, y] of [[0, 0], [0.08, 0], [0, -0.08]]) expect(inside(x, y, 0.15)).toBe(true);
  expect(inside(0, 0, 0.25)).toBe(false);
});

it.each<[string, Looks]>([['a plain side', { plain: true }], ['a printed side', {}], ['a mirror', { mirror: true }]])('leaves a real hollow open, as wide and as deep as that, in %s', (_, looks) => {
  const inside = filmed({ ...looks, pocket: { half: 0.12, deep: 0.15 } });
  for (const [x, y] of [[0, 0], [0.05, 0], [0, -0.05]]) expect(inside(x, y, 0.12)).toBe(false);
  expect(inside(0, 0, 0)).toBe(true);
});

it('believes the nearer depths of a plain side, because highlights only ever look farther away', () => {
  const inside = filmed({ plain: true }, { farther: ([, , z], picture) => (z > 0.19 && picture % 5 ? 0.08 : 0) });
  for (const [x, y] of [[0, 0], [0.25, 0.1], [-0.25, -0.1]]) expect(inside(x, y, 0.16)).toBe(true);
});

it('does not make a thin wall thicker', () => {
  // Beside this hollow the wall is 0.04 thick. Many pictures show its outside, few its inside, which is plain and in the shade.
  const inside = filmed({ pocket: { half: 0.26, deep: 0.3 } }, { clear: (at) => (Math.max(Math.abs(at[0]), Math.abs(at[1]), Math.abs(at[2]) + 0.1) < 0.295 ? 0.05 : 1), half: [0.3, 0.3, 0.2], cameras: ring(24, 0.6) });
  for (const z of [0.15, 0.1]) {
    expect(inside(0.29, 0, z)).toBe(true);
    expect(inside(0.25, 0, z)).toBe(false);
  }
});

it('tells strands from walls and edges', () => {
  const side = 40;
  /** A box with a wall three cubes thick and a wire two cubes thick sticking out of it. */
  const isIn = (x: number, y: number, z: number) =>
    (x >= 8 && x < 24 && y >= 8 && y < 24 && z >= 8 && z < 24) || (x >= 10 && x < 13 && y >= 24 && y < 34 && z >= 8 && z < 24) || (x >= 24 && x < 35 && y >= 14 && y < 16 && z >= 14 && z < 16);
  const distance = Float32Array.from({ length: side ** 3 }, (_, i) => (isIn(i % side, Math.floor(i / side) % side, Math.floor(i / side / side)) ? -1 : 1));
  const strands = strandsIn(distance, side);
  const at = (x: number, y: number, z: number) => strands[(z * side + y) * side + x];
  for (let x = 27; x < 35; x++) expect(at(x, 14, 14)).toBe(1);
  for (const [x, y, z] of [[8, 8, 8], [23, 23, 23], [8, 15, 8], [10, 33, 8], [11, 28, 15]]) expect(at(x, y, z)).toBe(0);
});

it('does not sink in where a plain side looks too deep to every picture', () => {
  const shots = [...ring(12, 0.6), ...ring(8, 2, 10)].map((camera, i) => shoot(HALF, camera, camera, i, { plain: true }));
  const place = placeOf(shots, []);
  const maps = trueDepths(HALF, shots.map((shot) => viewOf(shot, 96)), { plain: true });
  // A shiny front mirrors what is far away: most of it looks too deep, by another amount in every picture. They are sure of it.
  maps.forEach(({ depth, view: { size, camera: { R, t, f, cx, cy } } }, i) => {
    for (let q = 0; q < depth.length; q++) {
      if (!depth[q]) continue;
      const [x, y] = [(((q % size) + 0.5 - cx) / f) * depth[q] - t[0], ((Math.floor(q / size) + 0.5 - cy) / f) * depth[q] - t[1]];
      const at = [0, 1, 2].map((k) => R[k] * x + R[3 + k] * y + R[6 + k] * (depth[q] - t[2]));
      if (at[2] > 0.19) depth[q] += Math.max(0, 0.1 + 0.12 * Math.sin(7 * at[0] + i) * Math.cos(9 * at[1] + 2 * i));
    }
  });
  const { count, at } = pointsOn(joinDepths(maps, place, carve(shots, place, 64)), 1);
  const sunk: number[] = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = at.subarray(3 * i, 3 * i + 3);
    if (z > 0 && Math.abs(x) < 0.42 && Math.abs(y) < 0.22) sunk.push(HALF[2] - z);
  }
  sunk.sort((a, b) => a - b);
  // It was 0.05 at the worst tenth, on a box that is 0.4 thick, and lumpy.
  expect(sunk[Math.floor(sunk.length * 0.9)]).toBeLessThan(0.02);
  // And it does not bulge by more than a cube.
  expect(sunk[0]).toBeGreaterThan(-0.027);
});

describe('joinInSteps', () => {
  const shots = [...ring(12, 0.6), ...ring(8, 2, 10)].map((camera, i) => shoot(HALF, camera, camera, i));
  const place = placeOf(shots, []);
  const grid = carve(shots, place, 48);
  // With a dent, so that every step has something to do.
  const maps = trueDepths(HALF, shots.map((shot) => viewOf(shot, 96))).map((map) => ({ ...map, depth: map.depth.map((d, q) => (d && Math.abs(Math.floor(q / 96) - 48) < 12 ? d + 0.12 : d)) }));
  const prepared = () => inSteps(prepareToJoin(maps.map(({ view }) => view), place, grid));

  it('gives the same as all at once, however much of it was prepared', () => {
    const { distance } = joinDepths(maps, place, grid);
    for (const steps of [0, 5, 1000]) {
      const some = prepared();
      for (let k = 0; k < steps; k++) some.step();
      expect(inSteps(joinInSteps(maps, place, grid, some.finish())).finish().distance).toEqual(distance);
    }
  });

  it('stops soon after nobody wants it any more', async () => {
    let asked = 0;
    expect(await finishIf(() => ++asked < 3, joinInSteps(maps, place, grid, prepared().finish()))).toBeNull();
    expect(asked).toBe(3);
    expect((await finishIf(() => true, joinInSteps(maps, place, grid, prepared().finish())))!.distance).toEqual(joinDepths(maps, place, grid).distance);
  });
});

describe('pictures whose cameras may be a little off', () => {
  const shots = [...ring(12, 0.6), ...ring(8, 2, 10)].map((camera, i) => shoot(HALF, camera, camera, i));
  const place = placeOf(shots, []);
  const grid = carve(shots, place, 64);
  const right = trueDepths(HALF, shots.map((shot) => viewOf(shot, 96)));
  /** The same pictures once more, which measure everything too far away. */
  const off = right.map((map) => ({ ...map, depth: map.depth.map((d) => (d ? d + 0.05 : 0)) }));
  /** Where the surface is in the middle of the front. */
  const front = (maps: typeof right) => {
    const { count, at } = pointsOn(joinDepths(maps, place, grid, false), 1);
    const there = Array.from({ length: count }, (_, i) => at.subarray(3 * i, 3 * i + 3)).filter(([x, y, z]) => Math.abs(x) < 0.2 && Math.abs(y) < 0.1 && z > 0);
    return there.reduce((sum, [, , z]) => sum + z, 0) / there.length;
  };
  const loose = <T>(maps: T[]) => maps.map((map) => ({ ...map, loose: true }));

  it('do not move the surface where others measured it', () => {
    const alone = front(right);
    expect(alone - front([...right, ...off, ...off])).toBeGreaterThan(0.02);
    expect(Math.abs(alone - front([...right, ...loose([...off, ...off])]))).toBeLessThan(0.006);
  });

  it('still show what nobody else does', () => {
    expect(Math.abs(front(loose(right)) - front(right))).toBeLessThan(0.02);
  });

  it('put nothing back where the others saw nothing', () => {
    // Beside the box, what is hollow in the depths of all of them is filled again only for the outlines of the sure ones.
    const hollow = right.map((map) => ({ ...map, depth: map.depth.map((d, q) => (d && Math.abs(Math.floor(q / 96) - 48) < 12 ? d + 0.12 : d)) }));
    const filled = (maps: typeof right) => isInside(joinDepths(maps, place, grid), 0.44, 0, 0.14);
    expect(filled(hollow)).toBe(true);
    expect(filled(loose(hollow))).toBe(false);
  });
});
