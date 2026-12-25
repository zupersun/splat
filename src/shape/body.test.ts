import { expect, it } from 'vitest';
import { bodyOf, withoutThin } from './body';

const [width, height] = [100, 160];
/** Boxes of left, top, right, bottom. */
const outline = (...boxes: number[][]) => ({
  mask: Uint8Array.from({ length: width * height }, (_, i) => (boxes.some(([l, t, r, b]) => i % width >= l && i % width < r && i / width >= t && i / width < b) ? 255 : 0)),
  width,
  height,
});
const carton = [30, 60, 75, 140];
const straw = [36, 0, 40, 60];
const rows = ({ mask }: { mask: Uint8Array }) => Array.from({ length: height }, (_, y) => mask.subarray(y * width, (y + 1) * width).some((v) => v >= 128)).indexOf(true);

it('takes a straw off a carton, down to its root', () => {
  const body = bodyOf(outline(carton, straw));
  expect(rows(body)).toBeGreaterThan(56);
  const left = body.mask.map((v, i) => (Math.floor(i / width) < 60 ? 0 : v));
  expect(left).toEqual(outline(carton).mask);
});

it('leaves the object alone when nothing thin sticks out', () => {
  const plain = outline(carton);
  expect(bodyOf(plain)).toBe(plain);
  const handle = outline(carton, [75, 80, 95, 90]);
  expect(bodyOf(handle)).toBe(handle);
});

it('leaves an object alone that is thin all over, but says so', () => {
  const glasses = outline([5, 50, 95, 54], [5, 54, 8, 120], [92, 54, 95, 120]);
  expect(bodyOf(glasses)).toBe(glasses);
  expect(withoutThin(glasses).share).toBeGreaterThan(0.9);
});

it('copes with an object that touches the edge of the picture, and with none', () => {
  expect(rows(bodyOf(outline([30, 60, 75, 160], straw)))).toBeGreaterThan(56);
  expect(withoutThin(outline()).share).toBe(0);
});
