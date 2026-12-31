import { expect, it } from 'vitest';
import { carve } from '../grid';
import { lidsOn } from './hollows';
import { placeOf } from '../place';
import { viewOf } from '../shot';
import { ring, shoot } from '../testBox';
import type { Vec3 } from '../vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
/** The dent is a dish in the front, this wide and deep. */
const [WIDE, DEEP] = [0.16, 0.055];

/**
 * Whether a shallow dent in the front of a box is closed. The front has the print of the test box, made `print` times as
 * strong, and every picture of it differs from the others by about `noise`, a share of the brightness.
 */
function closes({ print, noise }: { print: number; noise: number }): boolean {
  const cameras = [...ring(12, 0.6), ...ring(8, 2, 10), ...ring(8, 0.3, -40, 40)];
  const shots = cameras.map((camera, i) => shoot(HALF, camera, camera, i));
  const grid = carve(shots, placeOf(shots, []), 80);
  const views = shots.map((shot) => viewOf(shot, 128));
  let seed = 1;
  for (const { rgb } of views) {
    for (let q = 0; q < rgb.length; q += 3) {
      seed = (seed * 16807) % 2147483647;
      const by = 1 + noise * (seed / 2147483647 - 0.5) * 2;
      for (let k = 0; k < 3; k++) rgb[q + k] = (128 + print * (rgb[q + k] - 128)) * by;
    }
  }
  const { side, cell, origin } = grid;
  const at = (i: number) => [i % side, Math.floor(i / side) % side, Math.floor(i / side / side)].map((n, k) => origin[k] + (n + 0.5) * cell) as Vec3;
  const [cutOff, middle] = [5 * cell, side ** 2 * Math.round((HALF[2] - cell - origin[2]) / cell - 0.5) + side * Math.round(-origin[1] / cell - 0.5) + Math.round(-origin[0] / cell - 0.5)];
  const cut = (d: number) => Math.max(-1, Math.min(1, d / cutOff));
  const box = Float32Array.from({ length: side ** 3 }, (_, i) => cut(Math.max(...at(i).map((v, k) => Math.abs(v) - HALF[k]))));
  const dented = box.map((d, i) => {
    const [x, y, z] = at(i);
    return Math.max(d, cut(z - HALF[2] + DEEP * (1 - (x * x + y * y) / WIDE ** 2)));
  });
  expect(dented[middle]).toBeGreaterThan(0);
  return (lidsOn(dented, box, views, grid, cell / cutOff).get(middle) ?? 1) < 0;
}

it('closes a shallow dent when the pictures nearly agree about the faint print over it, as on a glossy lid', () => {
  expect(closes({ print: 0.29, noise: 0.05 })).toBe(true);
});

it('leaves it when they differ more, as over the recessed top of a can', () => {
  expect(closes({ print: 0.57, noise: 0.13 })).toBe(false);
});

it('leaves it when they have no print in common, however little they differ, as in a plain cup', () => {
  expect(closes({ print: 0, noise: 0.05 })).toBe(false);
});
