import { expect, it } from 'vitest';
import { paint } from './paint';
import type { View } from './shot';
import { lookAt } from './testBox';
import { turn, undo, type Vec3 } from './vec';

const HALF = 0.5;
const [SIZE, FOCAL] = [200, 480];

/** The front and the right side of a cube, both of one plain colour. In this picture they are lit as given, and the front is hidden from `until` on. */
function picture(from: Vec3, front: number, right: number, until = HALF): View {
  const camera = { ...lookAt(from), f: FOCAL, cx: SIZE / 2, cy: SIZE / 2 };
  const { R, t } = undo(camera);
  const rgb = new Uint8ClampedArray(SIZE * SIZE * 3);
  const outline = new Uint8Array(SIZE * SIZE);
  for (let q = 0; q < SIZE * SIZE; q++) {
    const way = turn(R, [((q % SIZE) + 0.5 - SIZE / 2) / FOCAL, (Math.floor(q / SIZE) + 0.5 - SIZE / 2) / FOCAL, 1]);
    const hit = (axis: number) => t.map((v, k) => v + (way[k] * (HALF - t[axis])) / way[axis]);
    const [onFront, onRight] = [hit(2), hit(0)];
    const isOn = (p: number[], a: number) => Math.abs(p[a]) <= HALF && Math.abs(p[1]) <= HALF;
    const light = t[2] > HALF && isOn(onFront, 0) ? (onFront[0] < until ? front : 0) : t[0] > HALF && isOn(onRight, 2) ? right : 0;
    rgb.fill(light * 200, q * 3, q * 3 + 3);
    outline[q] = light ? 255 : 0;
  }
  return { size: SIZE, camera, rgb, outline };
}

it('does not give a side the light of the one beside it', () => {
  const step = 0.02;
  const [at, facing]: number[][] = [[], []];
  for (let a = -HALF + step; a < HALF; a += step) {
    for (let y = -HALF + step; y < HALF; y += step) {
      at.push(a, y, HALF, HALF, y, a);
      facing.push(0, 0, 1, 1, 0, 0);
    }
  }
  const points = { count: at.length / 3, at: Float32Array.from(at), facing: Float32Array.from(facing) };
  // Once the object was turned, its front is in brighter light and its right side in darker. Only those pictures show the front near the edge.
  const views = [-0.3, 0, 0.3].flatMap((y) => [picture([-0.3, y, 3], 0.6, 0.6, 0.35), picture([3, y, 0], 0.6, 0.6), picture([2.1, y, 2.1], 0.9, 0.35)]);
  const { colour } = paint(points, views, step);
  const average = (from: number, to: number) => {
    let [sum, count] = [0, 0];
    for (let i = 0; i < points.count; i++) {
      if (!facing[i * 3 + 2] || Math.abs(at[i * 3 + 1]) > 0.3 || at[i * 3] < from || at[i * 3] > to) continue;
      sum += colour[i * 3];
      count++;
    }
    return sum / count;
  };
  // By place in the picture alone, it was 30% off.
  expect(Math.abs(average(0.4, 0.46) / average(-0.2, 0.2) - 1)).toBeLessThan(0.12);
});
