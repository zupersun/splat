import { expect, it } from 'vitest';
import { shotSize, touchesEdge, windowAround, type Outline } from './shot';

const [width, height] = [270, 480];
/** Boxes of left, top, right, bottom. */
const outline = (...boxes: number[][]): Outline => ({
  mask: Uint8Array.from({ length: width * height }, (_, i) => (boxes.some(([l, t, r, b]) => i % width >= l && i % width < r && i / width >= t && i / width < b) ? 255 : 0)),
  width,
  height,
});
const carton = [80, 200, 170, 380];
/** Pixels of the shot for every pixel of the picture. */
const fineness = (of: Outline) => {
  const window = windowAround(of, 1080)!;
  return shotSize(of, window).size / window.size;
};

it('shows a carton as finely with a straw in it as without', () => {
  // Without more pixels it would be three quarters of that.
  expect(fineness(outline(carton, [100, 145, 108, 200])) / fineness(outline(carton))).toBeGreaterThan(0.95);
});

it('changes nothing for an object without thin parts, or of nothing else', () => {
  for (const of of [outline(carton), outline([20, 200, 250, 206], [20, 206, 26, 300])]) expect(shotSize(of, windowAround(of, 1080)!)).toEqual({ size: 480, stretch: 1 });
});

it('does not blow up small objects, and stays small enough to hold many', () => {
  const small = outline([100, 200, 130, 260], [110, 180, 113, 200]);
  expect(shotSize(small, windowAround(small, 1080)!).size).toBe(Math.round(windowAround(small, 1080)!.size));
  expect(shotSize(outline(carton, [100, 5, 108, 200]), windowAround(outline(carton, [100, 5, 108, 200]), 1080)!).size).toBeLessThanOrEqual(672);
});

it('knows when the picture cuts the object off', () => {
  expect(touchesEdge(outline(carton))).toBe(false);
  for (const box of [[0, 200, 90, 380], [80, 0, 170, 90], [200, 200, 270, 380], [80, 400, 170, 480]]) expect(touchesEdge(outline(box))).toBe(true);
});
