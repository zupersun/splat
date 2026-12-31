import { unzipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { spzBytes, type Splats } from '../shape/spz';
import type { Solid } from '../shape/surface/surface';
import { layTiles } from '../shape/paint/tiles';
import { turn, type Vec3 } from '../shape/vec';
import { bake } from './bake';
import { meshOf, type Mesh } from './mesh';
import { skinIn, type Skin } from './readTiles';
import { unfold } from './unfold';
import { usdzOf } from './usdz';

type Place = [number, number, number];
const STEP = 0.02;

/** Points on a shape, each with the way it faces. The colour tells where it is. */
function skinOf(points: { at: Place; facing: Place }[]): Skin {
  return {
    count: points.length,
    at: Float32Array.from(points.flatMap(({ at }) => at)),
    facing: Float32Array.from(points.flatMap(({ facing }) => facing)),
    colour: Float32Array.from(points.flatMap(({ at }) => at.map((v) => v + 0.5))),
    apart: new Float32Array(points.length).fill(STEP),
    step: STEP,
  };
}

function ball(radius: number, middle: Place = [0, 0, 0]) {
  const count = Math.round((4 * Math.PI * radius ** 2) / STEP ** 2);
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * i + 1) / count;
    const r = Math.sqrt(1 - y * y);
    const turn = i * Math.PI * (3 - Math.sqrt(5));
    const facing: Place = [r * Math.cos(turn), y, r * Math.sin(turn)];
    return { at: facing.map((v, k) => v * radius + middle[k]) as Place, facing };
  });
}

/** A box, `sides` long. */
function box(sides: Place) {
  const points: { at: Place; facing: Place }[] = [];
  for (let k = 0; k < 3; k++) {
    const [u, v] = [(k + 1) % 3, (k + 2) % 3];
    for (const sign of [-1, 1]) {
      for (let a = STEP / 2; a < sides[u]; a += STEP) {
        for (let b = STEP / 2; b < sides[v]; b += STEP) {
          const at: Place = [0, 0, 0];
          const facing: Place = [0, 0, 0];
          [at[k], at[u], at[v], facing[k]] = [(sign * sides[k]) / 2, a - sides[u] / 2, b - sides[v] / 2, sign];
          points.push({ at, facing });
        }
      }
    }
  }
  return points;
}

/** Edges that do not have a face on each side, and the space inside, which is negative when faces look inwards. */
function checked({ at, quads }: Mesh) {
  const edges = new Map<string, number>();
  let inside = 0;
  for (let q = 0; q < quads.length; q += 4) {
    const four = [...quads.subarray(q, q + 4)];
    four.forEach((a, n) => {
      const b = four[(n + 1) % 4];
      const key = `${Math.min(a, b)} ${Math.max(a, b)}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    });
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
      const [p, r, s] = [a, b, c].map((n) => at.subarray(four[n] * 3, four[n] * 3 + 3));
      inside += (p[0] * (r[1] * s[2] - r[2] * s[1]) + p[1] * (r[2] * s[0] - r[0] * s[2]) + p[2] * (r[0] * s[1] - r[1] * s[0])) / 6;
    }
  }
  return { open: [...edges.values()].filter((n) => n % 2).length, inside };
}

it('makes a closed mesh that faces outwards', () => {
  const { open, inside } = checked(meshOf(skinOf(ball(0.5))));
  expect(open).toBe(0);
  expect(inside / ((4 / 3) * Math.PI * 0.5 ** 3)).toBeCloseTo(1, 1);
});

// The shape is measured in cells of three steps, so nothing thinner than this comes out of a build.
it.each([2, 3, 4, 8])('keeps a plate that is %i steps thick whole', (thick) => {
  const { open, inside } = checked(meshOf(skinOf(box([0.8, thick * STEP, 0.6]))));
  expect(open).toBe(0);
  expect(inside / (0.8 * 0.6 * thick * STEP)).toBeGreaterThan(0.5);
});

it('keeps things that stand apart', () => {
  const mesh = meshOf(skinOf([...ball(0.2, [-0.25, 0, 0]), ...ball(0.2, [0.25, 0, 0])]));
  expect(checked(mesh).open).toBe(0);
  expect(checked(mesh).inside / (2 * (4 / 3) * Math.PI * 0.2 ** 3)).toBeCloseTo(1, 1);
});

it('gives every face its own place in the picture, with the right colours', () => {
  const skin = skinOf(ball(0.4));
  const size = 512;
  const flat = unfold(meshOf(skin), size);
  const taken = new Uint8Array(size * size);
  let wrong = 0;
  const picture = bake(skin, flat);
  for (let q = 0; q < flat.quads.length; q += 4) {
    const four = [...flat.quads.subarray(q, q + 4)];
    const middle = (of: Float32Array, wide: number, k: number) => four.reduce((sum, v) => sum + of[v * wide + k], 0) / 4;
    const j = Math.floor(middle(flat.spot, 2, 1)) * size + Math.floor(middle(flat.spot, 2, 0));
    expect(j).toBeGreaterThanOrEqual(0);
    taken[j]++;
    for (let k = 0; k < 3; k++) if (Math.abs(picture[j * 4 + k] / 255 - 0.5 - middle(flat.at, 3, k)) > 0.03) wrong++;
  }
  expect(taken.every((faces) => faces <= 1)).toBe(true);
  expect(wrong).toBe(0);
});

it('reads the surface back out of our own file, and no other splats', () => {
  const count = 2;
  const tiles: Splats = {
    count: count * 2,
    centre: Float32Array.from([0.1, -0.2, 0.3, 0, 0, 0, 0.1, -0.2, 0.25, 0, 0, 0]),
    size: Float32Array.from({ length: count * 6 }, (_, i) => (i % 3 === 2 ? 0.001 : 0.005)),
    turn: Float32Array.from([0, 0, 0, 1, -Math.SQRT1_2, 0, 0, Math.SQRT1_2, 0, 0, 0, 1, 0, 0, 0, 1]),
    colour: new Float32Array(count * 6).fill(0.25),
    opacity: Float32Array.from([0.99, 0.99, 1, 1]),
  };
  const skin = skinIn(spzBytes(tiles))!;
  expect(skin.count).toBe(count);
  const close = (got: Float32Array, wanted: number[]) => wanted.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 1));
  close(skin.at, [0.1, -0.2, 0.3]);
  close(skin.facing, [0, 0, 1, 0, 1, 0]);
  close(skin.colour, [0.25, 0.25, 0.25]);
  expect(skin.step).toBeCloseTo(0.01, 3);
  expect(skinIn(spzBytes({ ...tiles, opacity: new Float32Array(4).fill(0.5) }))).toBeNull();
});

it('makes the same shape of small and large points as of equal ones', () => {
  const skin = skinOf(box([0.5, 0.4, 0.3]));
  // One side has four points in the place of each.
  const at: number[] = [];
  const facing: number[] = [];
  const apart: number[] = [];
  for (let i = 0; i < skin.count; i++) {
    const own = [...skin.at.subarray(i * 3, i * 3 + 3)];
    const way = [...skin.facing.subarray(i * 3, i * 3 + 3)];
    const small = way[0] > 0;
    for (const [a, b] of small ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : [[0, 0]]) {
      at.push(own[0], own[1] + (a * STEP) / 4, own[2] + (b * STEP) / 4);
      facing.push(...way);
      apart.push(small ? STEP / 2 : STEP);
    }
  }
  const mixed: Skin = { count: apart.length, at: Float32Array.from(at), facing: Float32Array.from(facing), colour: new Float32Array(at.length), apart: Float32Array.from(apart), step: STEP };
  const [one, other] = [meshOf(skin), meshOf(mixed)].map((mesh) => checked(mesh));
  expect(other.open).toBe(0);
  expect(other.inside / one.inside).toBeCloseTo(1, 1);
});

it('reads tiles of different sizes, with fewer under them', () => {
  const tiles: Splats = {
    count: 5,
    centre: new Float32Array(15),
    size: Float32Array.from([0.005, 0.005, 0.001, 0.005, 0.005, 0.001, 0.01, 0.01, 0.001, 0.01, 0.01, 0.005, 0.01, 0.01, 0.005]),
    turn: Float32Array.from({ length: 20 }, (_, i) => (i % 4 === 3 ? 1 : 0)),
    colour: new Float32Array(15).fill(0.5),
    opacity: Float32Array.from([0.99, 0.99, 0.99, 1, 1]),
  };
  const skin = skinIn(spzBytes(tiles, 0.5))!;
  expect(skin.count).toBe(3);
  [0.01, 0.01, 0.02].forEach((v, i) => expect(skin.apart[i] / v).toBeCloseTo(1, 1));
});

it('writes a file as Apple wants it: not compressed, the model first, everything at multiples of 64 bytes', () => {
  const picture = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);
  const file = usdzOf(unfold(meshOf(skinOf(ball(0.3))), 256), picture);
  const view = new DataView(file.buffer);
  const names: string[] = [];
  for (let at = 0; view.getUint32(at, true) === 0x04034b50; ) {
    const [name, extra, size] = [view.getUint16(at + 26, true), view.getUint16(at + 28, true), view.getUint32(at + 18, true)];
    names.push(new TextDecoder().decode(file.subarray(at + 30, at + 30 + name)));
    expect(view.getUint16(at + 8, true)).toBe(0);
    expect((at + 30 + name + extra) % 64).toBe(0);
    at += 30 + name + extra + size;
  }
  expect(names).toEqual(['object.usda', 'colours.jpg']);
  const inside = unzipSync(file);
  expect(inside['colours.jpg']).toEqual(picture);
  expect(new TextDecoder().decode(inside['object.usda'])).not.toMatch(/NaN|Infinity|undefined/);
});

it('does not tell when it was made', () => {
  const mesh = unfold(meshOf(skinOf(ball(0.3))), 256);
  const madeAt = (time: string) => {
    vi.setSystemTime(new Date(time));
    return usdzOf(mesh, new Uint8Array([1, 2, 3]));
  };
  vi.useFakeTimers();
  try {
    expect(madeAt('2027-01-02T03:04:06')).toEqual(madeAt('2028-10-11T12:13:14'));
  } finally {
    vi.useRealTimers();
  }
});

it('reads which way the tiles face to a degree, whatever way that is', () => {
  const ways = Array.from({ length: 2000 }, (_, i) => {
    const z = 1 - (2 * (i + 0.5)) / 2000;
    return [Math.cos(i * 2.4) * Math.sqrt(1 - z * z), Math.sin(i * 2.4) * Math.sqrt(1 - z * z), z];
  });
  const facing = Float32Array.from(ways.flat());
  const layer = { points: { count: ways.length, at: facing.slice(), facing }, colour: new Float32Array(facing.length), size: new Float32Array(ways.length).fill(1) };
  const solid: Solid = { grid: { side: 2, cell: 2, origin: [-2, -2, -2], allowed: new Uint8Array(8) }, distance: new Float32Array(8).fill(-1) };
  const { splats, toFile } = layTiles(layer, layer, solid, 0.05, [0, 1, 0], 1);
  const skin = skinIn(spzBytes(splats, 0.5))!;
  let worst = 0;
  ways.forEach((way, i) => {
    const wanted = turn(toFile.turn, way as Vec3);
    worst = Math.max(worst, Math.hypot(...wanted.map((v, k) => v - skin.facing[i * 3 + k])));
  });
  expect((worst * 180) / Math.PI).toBeLessThan(1);
});
