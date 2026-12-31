import { expect, it } from 'vitest';
import { distanceToOutline } from '../grid';
import { iron } from './iron';
import type { View } from '../shot';
import { pointsOn } from './surface';
import { lookAt } from '../testBox';
import { dot, normalize, turn, undo, type Vec3 } from '../vec';

const SIDE = 48;
const grid = { side: SIDE, cell: 0.05, origin: [-1.2, -1.2, -1.2] as Vec3, allowed: new Uint8Array() };
const IN_CUBE = 0.2;

/** A solid from how far places are outside of it. */
function solid(outside: (x: number, y: number, z: number) => number): Float32Array {
  return Float32Array.from({ length: SIDE ** 3 }, (_, i) => {
    const [x, y, z] = [i % SIDE, Math.floor(i / SIDE) % SIDE, Math.floor(i / SIDE / SIDE)].map((v, k) => grid.origin[k] + (v + 0.5) * grid.cell);
    return Math.max(-1, Math.min(1, (outside(x, y, z) / grid.cell) * IN_CUBE));
  });
}
const placesOn = (distance: Float32Array) => {
  const { count, at } = pointsOn({ grid, distance }, 1);
  return Array.from({ length: count }, (_, i) => [...at.subarray(i * 3, i * 3 + 3)]);
};
const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const unsure = new Float32Array(SIDE ** 3);

it('takes the dents out of a tube without making it thinner', () => {
  const dented = solid((x, y, z) => Math.max(Math.hypot(x, z) - 0.7 + 0.04 * Math.sin(y * 12) * Math.cos(Math.atan2(x, z) * 7), Math.abs(y) - 1));
  const off = (distance: Float32Array) => placesOn(distance).filter(([, y]) => Math.abs(y) < 0.7).map(([x, , z]) => Math.hypot(x, z) - 0.7);
  const [before, after] = [off(dented), off(iron(dented, unsure, [], [], grid, IN_CUBE))];
  expect(average(after.map(Math.abs))).toBeLessThan(average(before.map(Math.abs)) * 0.4);
  expect(Math.abs(average(after))).toBeLessThan(0.003);
});

it('leaves the edges of a box where they are', () => {
  const box = solid((x, y, z) => Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) - 0.71);
  const reach = (distance: Float32Array) => Math.max(...placesOn(distance).filter(([, , z]) => Math.abs(z) < 0.3).map(([x, y]) => x + y));
  expect(Math.abs(reach(iron(box, unsure, [], [], grid, IN_CUBE)) - reach(box))).toBeLessThan(0.02);
});

it('moves what is measured too deep out to the outlines', () => {
  const [size, f] = [160, 220];
  const views = Array.from({ length: 24 }, (_, i): View => {
    const [turn, up] = [i * 2.4, Math.sin(i * 1.7)];
    const camera = { ...lookAt([3 * Math.cos(up) * Math.sin(turn), 3 * Math.sin(up), 3 * Math.cos(up) * Math.cos(turn)]), f, cx: size / 2, cy: size / 2 };
    // A ball with a radius of 0.75.
    const radius = f * Math.tan(Math.asin(0.75 / 3));
    return { size, camera, rgb: new Uint8ClampedArray(), outline: Uint8Array.from({ length: size * size }, (_, q) => (Math.hypot((q % size) + 0.5 - size / 2, Math.floor(q / size) + 0.5 - size / 2) < radius ? 255 : 0)) };
  });
  const small = solid((x, y, z) => Math.hypot(x, y, z) - 0.71);
  const radii = placesOn(iron(small, unsure, views, views.map(distanceToOutline), grid, IN_CUBE)).map(([x, y, z]) => Math.hypot(x, y, z));
  expect(Math.abs(average(radii) - 0.75)).toBeLessThan(0.01);
});

it('leaves printed things where the pictures agree, though the outlines are too wide', () => {
  const [size, f] = [160, 220];
  const RADIUS = 0.7;
  const views = Array.from({ length: 24 }, (_, i): View => {
    const [turned, up] = [i * 2.4, Math.sin(i * 1.7)];
    const from: Vec3 = [3 * Math.cos(up) * Math.sin(turned), 3 * Math.sin(up), 3 * Math.cos(up) * Math.cos(turned)];
    const camera = { ...lookAt(from), f, cx: size / 2, cy: size / 2 };
    const outline = new Uint8Array(size * size);
    const rgb = new Uint8ClampedArray(size * size * 3);
    for (let q = 0; q < size * size; q++) {
      const way = normalize(turn(undo(camera).R, [((q % size) + 0.5 - size / 2) / f, (Math.floor(q / size) + 0.5 - size / 2) / f, 1]));
      const along = -dot(way, from);
      const beside = Math.sqrt(9 - along * along);
      // The outline is too wide by 0.05, more than three pixels.
      if (beside < RADIUS + 0.05) outline[q] = 255;
      if (beside > RADIUS) continue;
      const [x, y, z] = from.map((v, k) => v + way[k] * (along - Math.sqrt(RADIUS * RADIUS - beside * beside)));
      rgb.fill(128 + 100 * Math.sin(x * 17) * Math.sin(y * 19) * Math.sin(z * 18), q * 3, q * 3 + 3);
    }
    return { size, camera, rgb, outline };
  });
  const ball = solid((x, y, z) => Math.hypot(x, y, z) - RADIUS);
  const radiusOf = (pictures: View[]) => average(placesOn(iron(ball, unsure, pictures, pictures.map(distanceToOutline), grid, IN_CUBE)).map(([x, y, z]) => Math.hypot(x, y, z)));
  expect(radiusOf(views) - RADIUS).toBeLessThan(0.012);
  // Without print, the outlines are all there is to go by.
  expect(radiusOf(views.map((view) => ({ ...view, rgb: view.rgb.map(() => 128) }))) - RADIUS).toBeGreaterThan(0.03);
});
