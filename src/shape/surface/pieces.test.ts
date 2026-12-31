import { expect, it } from 'vitest';
import type { Grid } from '../grid';
import { keepPieces } from './pieces';
import type { View } from '../shot';
import { lookAt } from '../testBox';
import { length, subtract, turn, type Vec3 } from '../vec';

interface Ball {
  at: Vec3;
  radius: number;
}
const SIDE = 48;
const GRID: Grid = { side: SIDE, cell: 2 / SIDE, origin: [-1, -1, -1], allowed: new Uint8Array(0) };
const BIG: Ball = { at: [-0.4, 0, 0], radius: 0.35 };
const SMALL: Ball = { at: [0.5, -0.1, 0.1], radius: 0.18 };

/** How far every cube is from the balls, cut off as in a Solid. */
function solidOf(balls: Ball[]): Float32Array {
  return Float32Array.from({ length: SIDE ** 3 }, (_, i) => {
    const at = [i % SIDE, Math.floor(i / SIDE) % SIDE, Math.floor(i / SIDE ** 2)].map((v) => -1 + (v + 0.5) * GRID.cell) as Vec3;
    return Math.max(-1, Math.min(1, Math.min(...balls.map((ball) => length(subtract(at, ball.at)) - ball.radius)) * 10));
  });
}

/** Pictures from all around, with the outline of the balls that `seen` names for each. */
function views(seen: (picture: number) => Ball[], count = 12): View[] {
  return Array.from({ length: count }, (_, picture) => {
    const angle = (picture / count) * 2 * Math.PI;
    const size = 96;
    const camera = { ...lookAt([3 * Math.sin(angle), 1.5, 3 * Math.cos(angle)]), f: 120, cx: size / 2, cy: size / 2 };
    const outline = Uint8Array.from({ length: size * size }, (_, q) => {
      const way = [((q % size) + 0.5 - camera.cx) / camera.f, (Math.floor(q / size) + 0.5 - camera.cy) / camera.f, 1] as Vec3;
      return seen(picture).some(({ at, radius }) => {
        const middle = turn(camera.R, at).map((v, k) => v + camera.t[k]) as Vec3;
        const along = (middle[0] * way[0] + middle[1] * way[1] + middle[2]) / (way[0] ** 2 + way[1] ** 2 + 1);
        return length(subtract(middle, way.map((v) => v * along) as Vec3)) < radius;
      }) ? 255 : 0;
    });
    return { size, camera, outline, rgb: new Uint8ClampedArray(size * size * 3) };
  });
}
const cubeAt = ({ at }: Ball) => at.reduce((sum, v, k) => sum + Math.floor((v + 1) / GRID.cell) * SIDE ** k, 0);
function kept(balls: Ball[], pictures: View[]): boolean[] {
  const distance = solidOf(balls);
  keepPieces(distance, pictures, GRID);
  return balls.map((ball) => distance[cubeAt(ball)] < 0);
}

it('keeps every piece that fills the outlines, such as both shoes of a pair', () => {
  expect(kept([BIG, SMALL], views(() => [BIG, SMALL]))).toEqual([true, true]);
});

it('takes crumbs away that fill nothing', () => {
  expect(kept([BIG, SMALL], views(() => [BIG]))).toEqual([true, false]);
});

it('takes away what only a few outlines show', () => {
  expect(kept([BIG, SMALL], views((picture) => (picture < 4 ? [BIG, SMALL] : [BIG])))).toEqual([true, false]);
});

it('takes away what is only a speck in the outlines', () => {
  const speck = { at: SMALL.at, radius: 0.03 };
  expect(kept([BIG, speck], views(() => [BIG, speck]))).toEqual([true, false]);
});

it('takes away what only lies past the edge of the pictures', () => {
  const pictures = views(() => [BIG]);
  // The object is close to the right edge of most pictures, and nobody knows what is beyond that.
  for (const { outline, size, camera: { R, t, f, cx } } of pictures.slice(0, 9)) {
    const at = SMALL.at.map((_, k) => R[3 * k] * SMALL.at[0] + R[3 * k + 1] * SMALL.at[1] + R[3 * k + 2] * SMALL.at[2] + t[k]);
    const column = (f * at[0]) / at[2] + cx;
    for (let q = 0; q < outline.length; q++) if (Math.abs((q % size) + 0.5 - column) < 14 && !outline[q]) outline[q] = 128;
  }
  expect(kept([BIG, SMALL], pictures)).toEqual([true, false]);
});
