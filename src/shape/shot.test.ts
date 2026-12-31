import { describe, expect, it } from 'vitest';
import { shotSize, straighten, touchesEdge, viewOf, windowAround, type Outline, type Shot } from './shot';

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
  return shotSize(of, window, 480).size / window.size;
};

it('shows a carton as finely with a straw in it as without', () => {
  // Without more pixels it would be three quarters of that.
  expect(fineness(outline(carton, [100, 145, 108, 200])) / fineness(outline(carton))).toBeGreaterThan(0.95);
});

it('changes nothing for an object without thin parts, or of nothing else', () => {
  for (const of of [outline(carton), outline([20, 200, 250, 206], [20, 206, 26, 300])]) expect(shotSize(of, windowAround(of, 1080)!, 480)).toEqual({ size: 480, stretch: 1 });
});

it('does not blow up small objects, and stays small enough to hold many', () => {
  const small = outline([100, 200, 130, 260], [110, 180, 113, 200]);
  expect(shotSize(small, windowAround(small, 1080)!, 480).size).toBe(Math.round(windowAround(small, 1080)!.size));
  expect(shotSize(outline(carton, [100, 5, 108, 200]), windowAround(outline(carton, [100, 5, 108, 200]), 1080)!, 480).size).toBeLessThanOrEqual(672);
});

it('knows when the picture cuts the object off', () => {
  expect(touchesEdge(outline(carton))).toBe(false);
  for (const box of [[0, 200, 90, 380], [80, 0, 170, 90], [200, 200, 270, 380], [80, 400, 170, 480]]) expect(touchesEdge(outline(box))).toBe(true);
});

describe('viewOf', () => {
  /** A picture that gets brighter to the right in red and downwards in green, and shows the object in its left half. */
  const shotOf = (size: number) => {
    const rgba = new Uint8ClampedArray(size * size * 4);
    for (let q = 0; q < size * size; q++) rgba.set([(((q % size) + 0.5) / size) * 250, ((Math.floor(q / size) + 0.5) / size) * 250, 40, q % size < size / 2 ? 255 : 0], q * 4);
    return { size, rgba, camera: { R: [], t: [0, 0, 0], f: size, cx: size / 2, cy: size / 3 } } as unknown as Shot;
  };

  it.each([[90, 60], [96, 24], [60, 60], [80, 77]])('shows the same from %i pixels at %i', (from, size) => {
    const view = viewOf(shotOf(from), size);
    expect(view.camera.f).toBeCloseTo(size);
    expect(view.camera.cy).toBeCloseTo(size / 3);
    for (const [x, y] of [[2, 3], [size >> 2, size >> 1], [size - 4, size - 3]]) {
      const q = y * size + x;
      expect(Math.abs(view.rgb[q * 3] - ((x + 0.5) / size) * 250)).toBeLessThan(2.5);
      expect(Math.abs(view.rgb[q * 3 + 1] - ((y + 0.5) / size) * 250)).toBeLessThan(2.5);
      expect(view.rgb[q * 3 + 2]).toBe(40);
      expect(view.outline[q]).toBe(x < size / 2 ? 255 : 0);
    }
  });
});

it('takes over every pixel as it is when the lens has no bend, whatever its focal length', () => {
  const [margin, size] = [2, 6];
  const full = size + 2 * margin;
  const source = Uint8ClampedArray.from({ length: full * full * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 37) % 251));
  const cut = (f: number) => straighten(source, margin, size, { f, cx: 2.7, cy: 3.3 }, { k1: 0, k2: 0 }, outline(carton), { x: 300, y: 800, size: 400, picture: 1080 });
  const inside = Array.from({ length: size * size }, (_, q) => (Math.floor(q / size) + margin) * full + (q % size) + margin);
  const colours = (of: Uint8ClampedArray, q: number) => Array.from(of.subarray(q * 4, q * 4 + 3));
  expect(inside.map((_, q) => colours(cut(7), q))).toEqual(inside.map((q) => colours(source, q)));
  expect(cut(761.3)).toEqual(cut(7));
});
